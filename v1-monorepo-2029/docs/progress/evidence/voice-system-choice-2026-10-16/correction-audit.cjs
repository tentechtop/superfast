const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sourceHash = (b) => {
  const s = b.toString('utf8');
  return sha(!b.includes(0) && Buffer.from(s, 'utf8').equals(b) ? s.replaceAll('\r\n', '\n') : b);
};
const snapshot = read('docs/progress/source-snapshot.json');
const restoration = read(`${dir}/provenance-correction-restoration.json`);
const expected = [...restoration.restored, ...restoration.currentInstructions, restoration.contract];
for (const s of expected) if (sha(fs.readFileSync(s.path)) !== s.sha256) throw Error(`restored source drift ${s.path}`);
const own = new Set([...expected.map((s) => s.path), 'docs/protocol-freeze/manifest.json']);
const git = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', windowsHide: true });
if (git.status !== 0) throw Error('git inventory failed');
const contexts = new Set(['AI_HANDOFF.md','docs/development-plan.md','docs/milestone-versioning.md','docs/module-map.md',
  'docs/protocol-v1.md','docs/engineering-standards.md','docs/consensus-baseline.md','docs/execution-baseline.md',
  'docs/p2p-baseline.md','docs/sol-reuse-review.md','docs/wallet-agent-design.md','docs/node-panel-design.md',
  'docs/studio-design-direction.md','docs/button-material-design.md','superfast-wallet/DESIGN.md','superfast-admin/DESIGN.md']);
const paths = [...new Set(git.stdout.split('\0').filter(Boolean))].filter((p) => {
  if (contexts.has(p) || p.startsWith('docs/protocol-freeze/')) return true;
  if (/^(docs|node_modules|\.build|\.runtime|work)\//.test(p)) return false;
  if (/(^|\/)(design|\.gradle|Pods|DerivedData|build|Generated Files)\//.test(p)) return false;
  return !/\.md$/i.test(p) || /(^|\/)AGENTS\.md$/.test(p);
}).sort();
const previous = new Map(snapshot.entries.map((s) => [s.path, s.sha256]));
const current = new Map(paths.map((p) => [p, fs.existsSync(p) ? sourceHash(fs.readFileSync(p)) : 'deleted']));
const changes = [...new Set([...previous.keys(), ...current.keys()])].filter((p) => previous.get(p) !== current.get(p)).map((p) => ({
  path: p, before: previous.get(p) ?? null, after: current.get(p) ?? null,
  owner: own.has(p) ? 'wallet_provenance_correction' : p.startsWith('native/node-runtime/') ? 'node_owner_preserved_not_approved' : 'UNCLASSIFIED',
}));
if (changes.some((s) => s.owner === 'UNCLASSIFIED' || s.after === 'deleted')) throw Error('unclassified source drift');
fs.writeFileSync(`${dir}/provenance-correction-snapshot-before.json`, JSON.stringify(snapshot, null, 2) + '\n');
fs.writeFileSync(`${dir}/provenance-correction-ownership-audit.json`, JSON.stringify({
  timestamp: new Date().toISOString(), previousDigest: snapshot.sourceDigest, changes,
  currentSources: current.size, explicitOwnershipAudit: true, nodeApproval: false,
  packageBuildOrBusinessTestsRepeated: false, noOtherOwnerEdits: true,
}, null, 2) + '\n');
console.log(JSON.stringify({ changes: changes.length, wallet: changes.filter((s) => own.has(s.path)).length,
  nodePreserved: changes.filter((s) => !own.has(s.path)).length, sources: current.size }));
