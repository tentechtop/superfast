const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const phase = process.argv[2];
const commands = { 'after-source-check': 'check', sync: 'sync', check: 'check' };
if (!Object.hasOwn(commands, phase)) throw new Error('Unknown phase');
const prefix = path.join(__dirname, phase);
if (fs.existsSync(prefix + '.metadata.json')) throw new Error('Preserve original execution');
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const source = 'scripts/handoff.mjs';
const sourceBefore = hash(fs.readFileSync(path.join(root, source)));
const args = [source, commands[phase]];
const started = new Date().toISOString();
// Only captures the outer standard Node CLI output. No env,preload,imports or monkeypatch.
const result = spawnSync(process.execPath, args, { cwd: root, windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const raw = ['stdout', 'stderr'].map((part) => {
  const file = prefix + '.' + part + '.raw.txt';
  fs.writeFileSync(file, result[part] ?? '', { flag: 'wx' });
  return { path: path.relative(root, file).replaceAll('\\', '/'), sha256: hash(fs.readFileSync(file)) };
});
fs.writeFileSync(prefix + '.metadata.json', JSON.stringify({ phase, program: process.execPath, args, cwd: root, started,
  finished: new Date().toISOString(), exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
  source, sourceBefore, sourceAfter: hash(fs.readFileSync(path.join(root, source))),
  childEnvironment: 'inherited unchanged;no env option,wrapper adapter/preload/import interception', raw,
  scope: 'Standard node scripts/handoff.mjs metadata CLI only;no business tests' }, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exitCode = result.status ?? 1;
