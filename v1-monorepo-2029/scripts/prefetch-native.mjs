import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { open, rename } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = process.argv[2];
if (!manifestPath) throw new Error('Pass a JSON array with official URL, name, size and SHA512.');
const sources = JSON.parse(readFileSync(resolve(manifestPath), 'utf8'));
const allowedHosts = new Set([
  'api.nuget.org',
  'repo.maven.apache.org',
  'repo.reactnative.dev',
  'builds.dotnet.microsoft.com',
  'dotnetcli.blob.core.windows.net',
]);
const outputDirectory = resolve(root, '.build/native-downloads');
mkdirSync(outputDirectory, { recursive: true });
const curlExecutable =
  process.platform === 'win32'
    ? resolve(process.env.SystemRoot ?? 'C:/Windows', 'System32/curl.exe')
    : 'curl';

async function sha512(path) {
  const hash = createHash('sha512');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}

async function curl(args) {
  return new Promise((resolveExit, reject) => {
    const child = spawn(curlExecutable, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    child.on('error', reject);
    child.on('exit', resolveExit);
  });
}

for (const source of sources) {
  const url = new URL(source.url);
  if (url.protocol !== 'https:' || url.username || url.password || !allowedHosts.has(url.hostname))
    throw new Error('Unsupported artifact source.');
  if (
    !/^[\w.-]+$/.test(source.name) ||
    source.name.includes('..') ||
    !/^[a-f0-9]{128}$/.test(source.sha512) ||
    !Number.isSafeInteger(source.size) ||
    source.size < 1 ||
    source.size > 1024 ** 3
  )
    throw new Error('Invalid artifact metadata.');
  const output = resolve(outputDirectory, source.name);
  if (
    existsSync(output) &&
    statSync(output).size === source.size &&
    (await sha512(output)) === source.sha512
  ) {
    console.log(`Verified cached artifact: ${source.name}`);
    continue;
  }
  const parts = `${output}.parts`;
  mkdirSync(parts, { recursive: true });
  const chunkSize = 2 * 1024 ** 2;
  const count = Math.ceil(source.size / chunkSize);
  let next = 0;
  let complete = 0;
  const paths = [];
  function validPart(path, header, start, end) {
    return (
      existsSync(path) &&
      statSync(path).size === end - start + 1 &&
      existsSync(header) &&
      readFileSync(header, 'utf8')
        .toLowerCase()
        .includes(`content-range: bytes ${start}-${end}/${source.size}`)
    );
  }
  async function downloadPart(path, header, start, end) {
    const expectedRange = `content-range: bytes ${start}-${end}/${source.size}`;
    if (
      !existsSync(header) ||
      !readFileSync(header, 'utf8').toLowerCase().includes(expectedRange) ||
      (existsSync(path) && statSync(path).size > end - start + 1)
    )
      writeFileSync(path, Buffer.alloc(0));
    for (let attempt = 0; attempt < 3; attempt++) {
      const offset = existsSync(path) ? statSync(path).size : 0;
      if (offset === end - start + 1) return;
      const requestStart = start + offset;
      const incoming = `${path}.incoming`;
      const incomingHeader = `${incoming}.headers`;
      writeFileSync(incoming, Buffer.alloc(0));
      writeFileSync(incomingHeader, '');
      const code = await curl([
        '--silent',
        '--show-error',
        '--fail',
        '--location',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--connect-timeout',
        '15',
        '--max-time',
        '90',
        '--range',
        `${requestStart}-${end}`,
        '--output',
        incoming,
        '--dump-header',
        incomingHeader,
        source.url,
      ]);
      const length = existsSync(incoming) ? statSync(incoming).size : 0;
      if (
        length > 0 &&
        length <= end - requestStart + 1 &&
        existsSync(incomingHeader) &&
        readFileSync(incomingHeader, 'utf8')
          .toLowerCase()
          .includes(`content-range: bytes ${requestStart}-${end}/${source.size}`)
      ) {
        writeFileSync(path, readFileSync(incoming), { flag: 'a' });
        writeFileSync(header, expectedRange + '\n');
        if (validPart(path, header, start, end)) return;
      }
      if (attempt === 2)
        throw new Error(`Incomplete range: ${source.name} (${code}); partial data retained.`);
      await new Promise((resume) => setTimeout(resume, 2000 * (attempt + 1)));
    }
  }
  async function worker() {
    while (next < count) {
      const index = next++;
      const start = index * chunkSize;
      const end = Math.min(source.size - 1, start + chunkSize - 1);
      const path = resolve(parts, String(index));
      const header = `${path}.headers`;
      paths[index] = path;
      if (!validPart(path, header, start, end)) {
        await downloadPart(path, header, start, end);
        if (!validPart(path, header, start, end))
          throw new Error(`Invalid range response: ${source.name} part ${index}`);
      }
      complete++;
      if (complete % 10 === 0 || complete === count)
        console.log(`${source.name}: ${complete}/${count} verified ranges`);
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 4 }, worker));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
  const temporary = `${output}.assembling`;
  const destination = await open(temporary, 'w');
  try {
    for (const path of paths)
      for await (const bytes of createReadStream(path)) await destination.write(bytes);
  } finally {
    await destination.close();
  }
  if (statSync(temporary).size !== source.size || (await sha512(temporary)) !== source.sha512) {
    for (const path of paths) unlinkSync(`${path}.headers`);
    throw new Error(`Artifact SHA512 mismatch: ${source.name}`);
  }
  await rename(temporary, output);
  writeFileSync(`${output}.source.json`, JSON.stringify(source, null, 2) + '\n');
  console.log(`Verified complete artifact: ${source.name}`);
}
