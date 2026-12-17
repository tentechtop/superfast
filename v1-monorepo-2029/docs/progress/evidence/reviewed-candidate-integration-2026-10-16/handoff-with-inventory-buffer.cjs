// Metadata-only adapter for Git inventory > spawnSync's default 1 MiB.
// The actual repository handoff module/filter/hash/validation is unmodified.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { syncBuiltinESMExports } = require('node:module');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../../../..');
const mode = process.argv[2];
const phase = process.argv[3] ?? 'initial';
if (!/^[a-z][a-z0-9-]*$/.test(phase)) throw new Error('Invalid metadata phase');
const suffix = phase === 'initial' ? '' : '-' + phase;
if (!['status', 'sync', 'check'].includes(mode)) throw new Error('Expected metadata mode');
const prep = JSON.parse(fs.readFileSync(path.join(__dirname, 'preparation.json'), 'utf8'));
const target = path.join(root, 'scripts/handoff.mjs');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
if (sha(target) !== prep.sourceInventory.implementation.sha256) throw new Error('Handoff implementation drift');
const original = cp.spawnSync;
const calls = [];
cp.spawnSync = function (program, args, options) {
  const inventory = program === 'git' && args?.join('\0') === 'ls-files\0--cached\0--others\0--exclude-standard\0-z';
  const selected = inventory && options?.maxBuffer === undefined ? { ...options, maxBuffer: 64 * 1024 * 1024 } : options;
  const result = original(program, args, selected);
  if (inventory) calls.push({ program, args: Array.from(args), maxBuffer: selected.maxBuffer,
    exitCode: result.status, error: result.error?.code ?? null,
    stdoutBytes: Buffer.byteLength(result.stdout ?? ''), stderrBytes: Buffer.byteLength(result.stderr ?? '') });
  return result;
};
syncBuiltinESMExports();
const wrapperArgv = process.argv;
// The evidence phase is wrapper metadata, not an argument to the actual CLI.
process.argv = [wrapperArgv[0], target, mode];
import(pathToFileURL(target).href).finally(() => {
  process.argv = wrapperArgv;
  cp.spawnSync = original;
  syncBuiltinESMExports();
  if (sha(target) !== prep.sourceInventory.implementation.sha256) throw new Error('Handoff source changed');
  fs.writeFileSync(path.join(__dirname, 'handoff-' + mode + suffix + '.adapter.json'), JSON.stringify({
    mode, phase, actualModule: 'scripts/handoff.mjs', sourceSha256: sha(target),
    onlyDifference: 'Git ls-files stdout capture maxBuffer64MiB;no filtering/result/schema/rule change', calls,
  }, null, 2) + '\n', { flag: 'wx' });
});
