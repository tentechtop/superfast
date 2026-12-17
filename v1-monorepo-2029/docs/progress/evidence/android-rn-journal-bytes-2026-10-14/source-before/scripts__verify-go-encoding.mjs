// Build only the draft primitive codec for Linux; never build a Windows node.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '0.1.0';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nodeRoot = resolve(root, 'superfas-node');
const args = process.argv.slice(2);
const options = new Map();
for (let index = 0; index < args.length; index += 2) {
  assert(index + 1 < args.length, 'all flags require a value');
  assert(
    ['--mode', '--go', '--distro', '--output', '--vectors', '--derived'].includes(args[index]),
    `unsupported flag ${args[index]}`,
  );
  assert(!options.has(args[index]), 'duplicate flags are not accepted');
  options.set(args[index], args[index + 1]);
}
const mode = options.get('--mode');
assert(['cross-wsl', 'native-linux'].includes(mode), 'explicit --mode is required');
assert.equal(process.arch, 'x64', 'the current native gate is Linux amd64 only');
assert.equal(process.platform, mode === 'cross-wsl' ? 'win32' : 'linux');
assert(options.has('--output'), '--output PATH is required');
assert(mode !== 'cross-wsl' || options.has('--go'), 'cross-wsl requires an existing Go path');
const go = options.get('--go') ?? 'go';
const distro = options.get('--distro') ?? 'Ubuntu-22.04';
assert(/^[A-Za-z0-9_.-]+$/.test(distro), 'invalid existing distro name');

function inside(path, mustExist = true) {
  assert.equal(typeof path, 'string');
  const absolute = resolve(root, path);
  const lexical = relative(root, absolute);
  assert(lexical && !lexical.startsWith('..') && !isAbsolute(lexical), 'path outside checkout');
  const existing = realpathSync(mustExist ? absolute : dirname(absolute));
  const actual = relative(realpathSync(root), existing);
  assert(!actual.startsWith('..') && !isAbsolute(actual), 'symlink outside checkout');
  return absolute;
}
function relativePath(path) {
  return relative(root, path).split(sep).join('/');
}
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function sourceHash(path) {
  return {
    path: relativePath(path),
    algorithm: 'sha256-utf8-LF',
    sha256: digest(readFileSync(path, 'utf8').replace(/\r\n?/g, '\n')),
  };
}
function decodeOutput(bytes) {
  if (!bytes.length) return '';
  const hasBom = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  let oddZeros = 0;
  const sample = Math.min(bytes.length, 160);
  for (let index = 1; index < sample; index += 2) if (bytes[index] === 0) oddZeros++;
  return hasBom || oddZeros > sample / 8
    ? bytes.toString('utf16le').replace(/^\uFEFF/, '')
    : bytes.toString('utf8');
}

const output = inside(options.get('--output'), false);
assert(!existsSync(output), 'use a fresh report path to preserve earlier failures');
assert(
  /^docs\/progress\/evidence\/f2-go-2026-10-12\/(?:final|wip)[a-z0-9-]*-native\.json$/.test(
    relativePath(output),
  ),
  'output must be a fresh named native report in this batch evidence directory',
);
const stamp = new Date().toISOString().replace(/[^0-9]/g, '');
const work = inside(`.build/f2-go-encoding-${stamp}-${process.pid}`, false);
mkdirSync(work, { recursive: true });
mkdirSync(resolve(work, 'go-cache'));
mkdirSync(resolve(work, 'go-tmp'));
const logRoot = resolve(dirname(output), `${relativePath(output).split('/').at(-1)}-commands`);
assert(!existsSync(logRoot), 'command evidence directory already exists');
mkdirSync(logRoot);
const environment = { ...process.env };
for (const key of Object.keys(environment)) if (/^GO[A-Z_]*$/.test(key)) delete environment[key];
Object.assign(environment, {
  GOOS: 'linux',
  GOARCH: 'amd64',
  CGO_ENABLED: '0',
  GOTOOLCHAIN: 'local',
  GOPROXY: 'off',
  GOSUMDB: 'off',
  GONOSUMDB: '*',
  GOWORK: 'off',
  GOENV: 'off',
  GOFLAGS: '',
  GOCACHE: resolve(work, 'go-cache'),
  GOTMPDIR: resolve(work, 'go-tmp'),
});
const report = {
  version: VERSION,
  result: 'failed',
  actualExitCode: 1,
  recordedAt: new Date().toISOString(),
  command: [process.execPath, ...process.argv.slice(1)],
  host: { platform: process.platform, arch: process.arch, node: process.version },
  mode,
  scope:
    'Draft bounded Borsh primitives only. Explicit Linux amd64 ELF builds and Linux runtime execution; compiler host and runtime are recorded separately. No Windows binary, production node, communication, signing, ledger, race acceptance, mobile acceptance or full F2 freeze.',
  targetEnvironment: Object.fromEntries(
    Object.entries(environment).filter(([key]) => /^GO[A-Z_]*$/.test(key) || key === 'CGO_ENABLED'),
  ),
  workDirectory: relativePath(work),
  sourceHashes: [],
  commands: [],
  binaries: [],
  fixtureReports: [],
};

function run(label, command, argv, cwd = root, env = process.env, timeout = 120000) {
  const prefix = `${String(report.commands.length + 1).padStart(2, '0')}-${label}`;
  const result = spawnSync(command, argv, {
    cwd,
    env,
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  const stdout = result.stdout ?? Buffer.alloc(0);
  const stderr = result.stderr ?? Buffer.alloc(0);
  const stdoutName = resolve(logRoot, `${prefix}.stdout.bin`);
  const stderrName = resolve(logRoot, `${prefix}.stderr.bin`);
  writeFileSync(stdoutName, stdout);
  writeFileSync(stderrName, stderr);
  writeFileSync(resolve(logRoot, `${prefix}.stdout.txt`), decodeOutput(stdout));
  writeFileSync(resolve(logRoot, `${prefix}.stderr.txt`), decodeOutput(stderr));
  const row = {
    label,
    command,
    arguments: argv,
    cwd,
    status: result.status,
    signal: result.signal,
    error: result.error
      ? { name: result.error.name, code: result.error.code, message: result.error.message }
      : null,
    stdout: { path: relativePath(stdoutName), sha256: digest(stdout), bytes: stdout.length },
    stderr: { path: relativePath(stderrName), sha256: digest(stderr), bytes: stderr.length },
    result:
      !result.error && result.status === 0
        ? 'passed'
        : result.error?.code === 'ETIMEDOUT'
          ? 'interrupted'
          : 'failed',
  };
  report.commands.push(row);
  assert.equal(row.result, 'passed', `${label} command did not finish successfully`);
  return decodeOutput(stdout);
}
function wsl(argv, label) {
  return run(label, 'wsl.exe', ['-d', distro, '--exec', ...argv]);
}
function runtimePath(path) {
  if (mode === 'native-linux') return path;
  const converted = wsl(
    ['wslpath', '-a', path.replaceAll('\\', '/')],
    `wslpath-${report.commands.length + 1}`,
  ).trim();
  assert(
    converted.startsWith(`${report.runtime.workspace}/`),
    'runtime path outside verified mounted checkout',
  );
  return converted;
}
function runtime(argv, label) {
  return mode === 'cross-wsl' ? wsl(argv, label) : run(label, argv[0], argv.slice(1));
}
function elf(path) {
  const bytes = readFileSync(path);
  assert(bytes.length > 64, 'truncated ELF');
  assert.equal(bytes.subarray(0, 4).toString('hex'), '7f454c46', 'target must be ELF');
  assert.equal(bytes[4], 2, 'target must be 64-bit ELF');
  assert.equal(bytes[5], 1, 'target must be little-endian ELF');
  assert.equal(bytes.readUInt16LE(18), 62, 'target must be x86_64 ELF');
  const entry = {
    path: relativePath(path),
    format: 'ELF64-LE-x86_64',
    bytes: bytes.length,
    sha256: digest(bytes),
  };
  report.binaries.push(entry);
  return entry;
}

try {
  const vectors = inside(options.get('--vectors') ?? 'tests/protocol/encoding/vectors.json');
  const derived = inside(
    options.get('--derived') ??
      'docs/progress/evidence/f2-codec-2026-10-12/python-derived-vectors.json',
  );
  assert(statSync(vectors).isFile() && statSync(derived).isFile(), 'fixture files required');
  assert(
    statSync(vectors).size <= 1024 * 1024 && statSync(derived).size <= 1024 * 1024,
    'fixture byte budget must pass before reading or hashing',
  );
  const fixed = [
    'scripts/verify-go-encoding.mjs',
    'superfas-node/go.mod',
    'docs/protocol-freeze/encoding-primitives.md',
    'tests/protocol/encoding/reference.py',
    'superfas-node/internal/protocol/borsh/README.md',
  ].map((path) => inside(path));
  const goPaths = [
    'superfas-node/internal/protocol/borsh/codec.go',
    'superfas-node/internal/protocol/borsh/codec_test.go',
    'superfas-node/internal/protocol/borsh/fixture/fixture.go',
    'superfas-node/internal/protocol/borsh/fixture/fixture_test.go',
    'superfas-node/internal/protocol/borsh/cmd/check/main.go',
  ].map((path) => inside(path));
  report.sourceHashes = [...new Set([...fixed, ...goPaths, vectors, derived])].map(sourceHash);
  const literal = JSON.parse(readFileSync(vectors, 'utf8'));
  const python = JSON.parse(readFileSync(derived, 'utf8'));
  assert.equal(literal.format, 'superfast.f2.literal-vectors.v1');
  assert.equal(python.format, 'superfast.f2.python-derived.v1');
  assert(Array.isArray(literal.valid) && literal.valid.length > 0);
  assert(Array.isArray(literal.invalid) && literal.invalid.length > 0);
  assert(Array.isArray(python.cases) && python.cases.length > 0);
  assert.equal(literal.valid.length, 42, 'current literal valid corpus must remain complete');
  assert.equal(literal.invalid.length, 85, 'current literal invalid corpus must remain complete');
  assert.equal(python.cases.length, 235, 'current independent Python corpus must remain complete');
  assert.equal(python.seed, 20261012);

  report.goVersion = run('go-version', go, ['version'], nodeRoot, environment).trim();
  report.goEnvironment = JSON.parse(
    run(
      'go-env',
      go,
      [
        'env',
        '-json',
        'GOOS',
        'GOARCH',
        'CGO_ENABLED',
        'GOTOOLCHAIN',
        'GOPROXY',
        'GOSUMDB',
        'GOWORK',
        'GOENV',
        'GOFLAGS',
        'GOVERSION',
        'GOROOT',
        'GOHOSTOS',
        'GOHOSTARCH',
        'GOCACHE',
      ],
      nodeRoot,
      environment,
    ),
  );
  for (const [key, value] of Object.entries({
    GOOS: 'linux',
    GOARCH: 'amd64',
    CGO_ENABLED: '0',
    GOTOOLCHAIN: 'local',
    GOPROXY: 'off',
    GOSUMDB: 'off',
    GOWORK: 'off',
    // Go reports an empty path when GOENV=off disables the per-user env file.
    GOENV: '',
    GOFLAGS: '',
  })) {
    assert.equal(report.goEnvironment[key], value, `${key} target mismatch`);
  }
  const gofmt =
    go === 'go'
      ? 'gofmt'
      : resolve(dirname(go), process.platform === 'win32' ? 'gofmt.exe' : 'gofmt');
  assert.equal(
    run('gofmt', gofmt, ['-l', ...goPaths], nodeRoot, environment).trim(),
    '',
    'Go formatting drift',
  );
  report.runtime = { distro: mode === 'cross-wsl' ? distro : null };
  report.runtime.uname = runtime(['uname', '-a'], 'runtime-uname').trim();
  report.runtime.osRelease = runtime(['cat', '/etc/os-release'], 'runtime-os-release').trim();
  assert(report.runtime.uname.startsWith('Linux ') && report.runtime.uname.includes('x86_64'));
  report.runtime.workspace =
    mode === 'cross-wsl'
      ? wsl(['wslpath', '-a', root.replaceAll('\\', '/')], 'runtime-workspace').trim()
      : realpathSync(root);
  assert(report.runtime.workspace.startsWith('/'), 'Linux absolute workspace required');

  run('go-vet', go, ['vet', './internal/protocol/borsh/...'], nodeRoot, environment);
  const testBinary = resolve(work, 'borsh.test');
  const fixtureTestBinary = resolve(work, 'fixture.test');
  const runnerBinary = resolve(work, 'protocol-encoding-check');
  run(
    'go-test-build',
    go,
    ['test', '-c', '-vet=off', '-trimpath', '-o', testBinary, './internal/protocol/borsh'],
    nodeRoot,
    environment,
  );
  run(
    'go-fixture-test-build',
    go,
    [
      'test',
      '-c',
      '-vet=off',
      '-trimpath',
      '-o',
      fixtureTestBinary,
      './internal/protocol/borsh/fixture',
    ],
    nodeRoot,
    environment,
  );
  run(
    'go-runner-build',
    go,
    ['build', '-trimpath', '-o', runnerBinary, './internal/protocol/borsh/cmd/check'],
    nodeRoot,
    environment,
  );
  elf(testBinary);
  elf(fixtureTestBinary);
  elf(runnerBinary);
  const runtimeTest = runtimePath(testBinary);
  const runtimeFixtureTest = runtimePath(fixtureTestBinary);
  const runtimeRunner = runtimePath(runnerBinary);
  runtime([runtimeTest, '-test.v', '-test.count=1', '-test.timeout=60s'], 'linux-unit-tests');
  runtime(
    [runtimeFixtureTest, '-test.v', '-test.count=1', '-test.timeout=60s'],
    'linux-fixture-unit-tests',
  );
  for (const [kind, fixture, expected] of [
    ['literal', vectors, literal.valid.length + literal.invalid.length],
    ['python-derived', derived, python.cases.length],
  ]) {
    const stem = relativePath(output)
      .split('/')
      .at(-1)
      .replace(/\.json$/, '')
      .replace(/-native$/, '');
    const fixtureOutput = resolve(
      dirname(output),
      `${stem}-go-${kind === 'literal' ? 'literal' : 'derived'}.json`,
    );
    assert(!existsSync(fixtureOutput), 'fixture report already exists');
    runtime(
      [runtimeRunner, '--vectors', runtimePath(fixture), '--output', runtimePath(fixtureOutput)],
      `linux-${kind}-vectors`,
    );
    assert(statSync(fixtureOutput).size <= 16 * 1024 * 1024);
    const fixtureReport = JSON.parse(readFileSync(fixtureOutput, 'utf8'));
    assert.equal(fixtureReport.result, 'passed');
    assert.equal(fixtureReport.actualExitCode, 0);
    assert.equal(fixtureReport.os, 'linux');
    assert.equal(fixtureReport.arch, 'amd64');
    assert.equal(fixtureReport.runtime, report.goEnvironment.GOVERSION);
    assert.equal(fixtureReport.inputSHA256, digest(readFileSync(fixture)));
    assert.equal(fixtureReport.rows.length, expected);
    const corpus = kind === 'literal' ? [...literal.valid, ...literal.invalid] : python.cases;
    assert.deepEqual(
      fixtureReport.rows.map((entry) => entry.id).sort(),
      corpus.map((entry) => entry.id).sort(),
      'runner rows must cover every input ID exactly once',
    );
    const notApplicable = fixtureReport.rows.filter((entry) => entry.result === 'not_applicable');
    assert.deepEqual(
      notApplicable.map((entry) => entry.id).sort(),
      kind === 'literal'
        ? ['high-followed-by-ascii', 'lone-high-surrogate', 'lone-low-surrogate']
        : [],
      'only JS lone surrogate encode values are outside the Go value domain',
    );
    assert(
      fixtureReport.rows.every((entry) => ['passed', 'not_applicable'].includes(entry.result)),
    );
    assert.equal(fixtureReport.counts.failed, 0);
    assert.equal(
      fixtureReport.counts.valid,
      kind === 'literal' ? literal.valid.length : python.cases.length,
    );
    assert.equal(fixtureReport.counts.invalid, kind === 'literal' ? literal.invalid.length : 0);
    assert.equal(fixtureReport.counts.passed, expected - notApplicable.length);
    assert.equal(fixtureReport.counts.notApplicable, notApplicable.length);
    assert.equal(
      fixtureReport.counts.codecRejected,
      fixtureReport.rows.filter((entry) => entry.rejectionClass === 'native_codec').length,
    );
    assert.equal(
      fixtureReport.counts.adaptationRejected,
      fixtureReport.rows.filter((entry) => entry.rejectionClass === 'fixture_adaptation').length,
    );
    report.fixtureReports.push({
      kind,
      path: relativePath(fixtureOutput),
      count: expected,
      counts: fixtureReport.counts,
      sha256: digest(readFileSync(fixtureOutput)),
      result: 'passed',
    });
  }
  report.sourceStable = report.sourceHashes.every(
    (entry) => sourceHash(inside(entry.path)).sha256 === entry.sha256,
  );
  assert(report.sourceStable, 'source changed during native gate');
  for (const binary of report.binaries)
    assert.equal(
      digest(readFileSync(inside(binary.path))),
      binary.sha256,
      'binary changed during runtime gate',
    );
  report.result = 'passed';
  report.actualExitCode = 0;
} catch (error) {
  report.result = report.commands.some((entry) => entry.result === 'interrupted')
    ? 'interrupted'
    : 'failed';
  report.error = { name: error.name, message: error.message, code: error.code ?? null };
}
report.finishedAt = new Date().toISOString();
writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify({
    result: report.result,
    actualExitCode: report.actualExitCode,
    commands: report.commands.length,
    output: relativePath(output),
    error: report.error ?? null,
  }),
);
process.exitCode = report.actualExitCode;
