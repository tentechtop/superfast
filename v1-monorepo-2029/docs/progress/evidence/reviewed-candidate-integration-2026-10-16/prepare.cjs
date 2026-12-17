const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const rel = (p) => path.relative(root, p).replaceAll('\\', '/');
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const read = (p) => fs.readFileSync(path.join(root, p));
const json = (p) => JSON.parse(read(p));
const sha = (p) => hash(read(p));
const sourceHash = (bytes) => {
  const text = bytes.toString('utf8');
  return hash(!bytes.includes(0) && Buffer.from(text, 'utf8').equals(bytes) ? text.replaceAll('\r\n', '\n') : bytes);
};
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0 || result.error) throw new Error('Git inventory failed: ' + (result.error?.code ?? result.status));
  return result.stdout;
}
const inputs = [
  ['docs/progress/evidence/agent-wallet-actions-2026-10-16/closure.json', 'b5afcf3d91b5381ac26e3b3df3bed516bfe3c61c3d34957ff1cbe26166ea1f41'],
  ['docs/progress/evidence/recovery-parent-lifetime-integration-2026-10-16/closure.json', 'e12aab9001f5f05bff0490dcd74f5201fe1ca1c12308cc52720c6917234a3838'],
  ['docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16/closure.json', 'f7e4a096a141dda64a9727a701ac26358b3222824d14243d2159d41924e6093f'],
  ['docs/progress/collaboration/node-infra/reviews/agent-wallet-cancel-busy-fix-quality-20261016/source-manifest.json', 'd4ae02d23fe43854ce7887b739e5a76b5b2d3e4176360a6bab8b15845913ea71'],
  ['docs/progress/collaboration/node-infra/reviews/agent-wallet-cancel-busy-fix-quality-20261016/review-result.json', '79524fc62d51f2a1b5529a0a649d22f303b5096dbdce8679e831b388976c40c1'],
].map(([p, expected]) => {
  const actual = sha(p);
  if (actual !== expected) throw new Error('Fixed input drift: ' + p);
  return { path: p, sha256: actual };
});
const review = json(inputs[4].path);
if (review.disposition !== 'source_correction_addressed' || review.newActionableFindings !== 0)
  throw new Error('028 not ready');
const baselines = [
  ['docs/protocol-freeze/manifest.json', 'manifest-before.json'],
  ['docs/progress/source-snapshot.json', 'source-snapshot-before.json'],
  ['docs/progress/current.json', 'current-before.json'],
  ['docs/progress/SESSION_LOG.md', 'SESSION_LOG.before.snapshot'],
  ['docs/progress/MILESTONES.md', 'MILESTONES.before.snapshot'],
  ['docs/progress/NEXT_TASK.md', 'NEXT_TASK.before.snapshot'],
  ['package.json', 'package.before.json'],
];
const preimages = baselines.map(([p, name]) => {
  const bytes = read(p);
  const target = path.join(__dirname, name);
  if (fs.existsSync(target)) {
    if (!fs.readFileSync(target).equals(bytes)) throw new Error('Preserved baseline drift ' + p);
  } else fs.writeFileSync(target, bytes, { flag: 'wx' });
  return { path: p, preimage: rel(path.join(__dirname, name)), sha256: hash(bytes) };
});
const statusPath = path.join(__dirname, 'git-status-before.raw.txt');
if (!fs.existsSync(statusPath)) fs.writeFileSync(statusPath, git(['status', '--porcelain=v1']), { flag: 'wx' });
const pendingPath = 'docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16/pending-registration.json';
const pending = json(pendingPath).pending;
if (pending.length !== 13 || new Set(pending.map((p) => p.path)).size !== 13) throw new Error('Pending matrix changed');
for (const record of pending)
  if (sha(record.path) !== record.rawSha256 || sourceHash(read(record.path)) !== record.lfSha256)
    throw new Error('Pending source drift ' + record.path);
const allowed = new Set(pending.map((p) => p.path));
const handoffPath = 'scripts/handoff.mjs';
const handoffSource = read(handoffPath).toString('utf8');
const start = handoffSource.indexOf('function sourceEntries() {');
const end = handoffSource.indexOf('function sourceDigest(', start);
if (start < 0 || end < 0) throw new Error('Source inventory function unavailable');
const inventorySource = handoffSource.slice(start, end);
const inventoryPath = path.join(__dirname, 'sourceEntries.read.snapshot');
if (fs.existsSync(inventoryPath)) {
  if (fs.readFileSync(inventoryPath, 'utf8') !== inventorySource) throw new Error('Inventory implementation drift');
} else fs.writeFileSync(inventoryPath, inventorySource, { flag: 'wx' });
const entries = vm.runInNewContext(inventorySource + '\nsourceEntries();', {
  git, sourceHash, Set, existsSync: fs.existsSync, readFileSync: fs.readFileSync,
  file: (p) => path.join(root, p),
}, { filename: 'handoff-source-inventory-only', timeout: 30000 });
const snapshot = json('docs/progress/source-snapshot.json');
const oldMap = new Map(snapshot.entries.map((p) => [p.path, p.sha256]));
const newMap = new Map(entries.map((p) => [p.path, p.sha256]));
const changes = [...new Set([...oldMap.keys(), ...newMap.keys()])].sort()
  .filter((p) => oldMap.get(p) !== newMap.get(p))
  .map((p) => ({ path: p, before: oldMap.get(p) ?? null, after: newMap.get(p) ?? null }));
const unexpected = changes.filter((p) => !allowed.has(p.path));
const missing = pending.filter((p) => !changes.some((d) => d.path === p.path));
const manifest = json('docs/protocol-freeze/manifest.json');
if (manifest.candidateVersion !== '0.68.0') throw new Error('Candidate baseline drift');
const artifacts = manifest.domains.flatMap((d) => d.artifacts.map((a) => ({ domain: d.id, ...a })));
if (artifacts.length !== 549) throw new Error('Artifact baseline drift');
const registryChanges = artifacts.filter((a) => sourceHash(read(a.path)) !== a.sha256);
const unexpectedRegistry = registryChanges.filter((a) => !allowed.has(a.path));
const registryAdditions = pending.filter((p) => !artifacts.some((a) => a.path === p.path));
const result = {
  at: new Date().toISOString(), dispatch: 'MANAGER-WALLET-017',
  fixedInputs: inputs, preimages, pendingReference: { path: pendingPath, sha256: sha(pendingPath) }, pending,
  sourceInventory: { implementation: { path: handoffPath, sha256: sha(handoffPath) }, beforeCount: snapshot.entries.length,
    currentCount: entries.length, baselineDigest: snapshot.sourceDigest, changes, unexpected, pendingWithoutDrift: missing,
    currentEntries: entries },
  registry: { before: manifest.candidateVersion, entries: artifacts.length, revisions: registryChanges,
    additions: registryAdditions, preserved: artifacts.length - registryChanges.length, unexpected: unexpectedRegistry },
  softwareVersion: json('package.json').version, gitHead: git(['rev-parse', '--verify', 'HEAD']).trim(),
  gate: unexpected.length === 0 && missing.length === 0 && unexpectedRegistry.length === 0 && changes.length === 13,
};
write('preparation.json', result);
console.log(JSON.stringify({ gate: result.gate, changed: changes.length, addedSources: changes.filter((p) => p.before === null).length,
  sourceBefore: snapshot.entries.length, sourceCurrent: entries.length, registryRevisions: registryChanges.length,
  registryAdditions: registryAdditions.length, unexpected: unexpected.map((p) => p.path), unexpectedRegistry: unexpectedRegistry.map((p) => p.path) }));
if (!result.gate) process.exitCode = 1;
