const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const name = process.argv[2];
const phase = process.argv[3] ?? 'initial';
if (!/^[a-z][a-z0-9-]*$/.test(phase)) throw new Error('Invalid metadata phase');
const choices = {
  status: ['docs/progress/evidence/reviewed-candidate-integration-2026-10-16/handoff-with-inventory-buffer.cjs', 'status'],
  sync: ['docs/progress/evidence/reviewed-candidate-integration-2026-10-16/handoff-with-inventory-buffer.cjs', 'sync'],
  check: ['docs/progress/evidence/reviewed-candidate-integration-2026-10-16/handoff-with-inventory-buffer.cjs', 'check'],
  freeze: ['scripts/check-protocol-freeze.mjs'],
};
if (!Object.hasOwn(choices, name)) throw new Error('Unknown metadata command');
const prefix = path.join(__dirname, name + (phase === 'initial' ? '' : '-' + phase));
if (fs.existsSync(prefix + '.metadata.json')) throw new Error('Preserve original metadata command');
const started = new Date().toISOString();
const args = phase === 'initial' || name === 'freeze' ? choices[name] : [...choices[name], phase];
const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const raw = ['stdout', 'stderr'].map((part) => {
  const file = prefix + '.' + part + '.raw.txt';
  fs.writeFileSync(file, result[part] ?? '', { flag: 'wx' });
  return { path: path.relative(root, file).replaceAll('\\', '/'), sha256: hash(fs.readFileSync(file)) };
});
fs.writeFileSync(prefix + '.metadata.json', JSON.stringify({ name, phase, program: process.execPath, args, cwd: root,
  started, finished: new Date().toISOString(), exitCode: result.status, signal: result.signal, error: result.error?.message ?? null,
  raw, scope: 'registry/handoff metadata only;no business tests,compile,model,device,network or funds' }, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exitCode = result.status ?? 1;
