const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const sources = ['AiChatPanel.tsx', 'agentWork.ts'].map((n) => 'packages/wallet-ui/src/' + n);
const phase = process.argv[3] || 'initial';
if (!/^[a-z][a-z0-9-]*$/.test(phase)) throw new Error('Invalid phase');
const suffix = phase === 'initial' ? '' : '.' + phase;
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');
function sourceHashes() {
  return sources.map((p) => ({ path: p, sha256: hash(fs.readFileSync(path.join(root, p))) }));
}
async function run(name, program, args, cwd = root) {
  const output = path.join(__dirname, name + suffix + '.raw.txt');
  const metadata = path.join(__dirname, name + suffix + '.metadata.json');
  if (fs.existsSync(output) || fs.existsSync(metadata)) throw new Error('Refusing overwrite: ' + name);
  const started = new Date().toISOString();
  const before = sourceHashes();
  const stream = fs.createWriteStream(output, { flags: 'wx' });
  const child = spawn(program, args, { cwd, windowsHide: true });
  child.stdout.pipe(stream, { end: false });
  child.stderr.pipe(stream, { end: false });
  const result = await new Promise((resolve) => {
    child.on('error', (error) => resolve({ exitCode: null, error: error.message }));
    child.on('close', (exitCode, signal) => resolve({ exitCode, signal }));
  });
  await new Promise((resolve) => stream.end(resolve));
  const after = sourceHashes();
  const value = { name, phase, program, args, cwd, started, finished: new Date().toISOString(), ...result,
    sourcesBefore: before, sourcesAfter: after, sourceUnchanged: JSON.stringify(before) === JSON.stringify(after),
    raw: path.relative(root, output).replaceAll('\\', '/'), rawSha256: hash(fs.readFileSync(output)) };
  fs.writeFileSync(metadata, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
  console.log(name + ': ' + result.exitCode);
  return result.exitCode === 0 && value.sourceUnchanged;
}
async function main() {
  if (process.argv[2] === 'source') {
    const checks = await Promise.all([
      run('typecheck', process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']),
      run('changed-lint', process.execPath, ['node_modules/eslint/bin/eslint.js', ...sources]),
    ]);
    if (checks.some((passed) => !passed)) process.exitCode = 1;
  } else if (process.argv[2] === 'bundles') {
    for (const product of ['wallet', 'admin']) {
      const output = path.join(root, '.build/agent-wallet-cancel-busy-fix-2026-10-16' + suffix, product);
      fs.mkdirSync(output, { recursive: true });
      if (!await run(product + '-Metro', process.execPath, [path.join(root, 'node_modules/react-native/cli.js'),
        'bundle', '--platform', 'android', '--dev', 'false', '--entry-file', 'index.js',
        '--bundle-output', output + '/index.android.bundle', '--sourcemap-output', output + '/index.android.bundle.map',
        '--assets-dest', output + '/assets', '--max-workers', '2'], path.join(root, 'superfast-' + product))) {
        process.exitCode = 1; return;
      }
      if (!await run(product + '-Hermes', path.join(root, 'node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe'),
        ['-O', '-emit-binary', '-out', output + '/index.android.hbc', output + '/index.android.bundle'])) {
        process.exitCode = 1; return;
      }
    }
  } else throw new Error('Expected source or bundles');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
