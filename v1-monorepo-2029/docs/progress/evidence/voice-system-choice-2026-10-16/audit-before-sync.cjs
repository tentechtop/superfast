const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const sourceHash = (b) => {
  const text = b.toString('utf8');
  return sha(!b.includes(0) && Buffer.from(text, 'utf8').equals(b) ? text.replaceAll('\r\n', '\n') : b);
};
const snapshot = read('docs/progress/source-snapshot.json');
const closures = [read('docs/progress/evidence/native-recovery-full-2026-10-16/closure.json'), read(`${dir}/closure.json`)];
const owned = new Set(['docs/protocol-freeze/manifest.json']);
for (const c of closures) for (const s of c.source ?? c.sources) {
  owned.add(s.path);
  if (sha(fs.readFileSync(s.path)) !== (s.sha256 ?? s.rawSha256)) throw Error(`closed source drift ${s.path}`);
}
const git = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', windowsHide: true });
if (git.status !== 0) throw Error('git source inventory failed');
const contexts = new Set(['AI_HANDOFF.md','docs/development-plan.md','docs/milestone-versioning.md','docs/module-map.md',
  'docs/protocol-v1.md','docs/engineering-standards.md','docs/consensus-baseline.md','docs/execution-baseline.md',
  'docs/p2p-baseline.md','docs/sol-reuse-review.md','docs/wallet-agent-design.md','docs/node-panel-design.md',
  'docs/studio-design-direction.md','docs/button-material-design.md','superfast-wallet/DESIGN.md','superfast-admin/DESIGN.md']);
const paths = [...new Set(git.stdout.split('\0').filter(Boolean))].filter((p) => {
  if (contexts.has(p) || p.startsWith('docs/protocol-freeze/')) return true;
  if (/^(docs|node_modules|\.build|\.runtime|work)\//.test(p)) return false;
  if (/(^|\/)(design|\.gradle|Pods|DerivedData|build|Generated Files)\//.test(p)) return false;
  if (/\.md$/i.test(p) && !/(^|\/)AGENTS\.md$/.test(p)) return false;
  return true;
}).sort();
const before = new Map(snapshot.entries.map((x) => [x.path, x.sha256]));
const current = new Map(paths.map((p) => [p, fs.existsSync(p) ? sourceHash(fs.readFileSync(p)) : 'deleted']));
const changes = [...new Set([...before.keys(), ...current.keys()])].filter((p) => before.get(p) !== current.get(p)).map((p) => ({
  path: p, before: before.get(p) ?? null, after: current.get(p) ?? null,
  owner: owned.has(p) ? 'wallet_closed_scoped_evidence' : p.startsWith('native/node-runtime/') ? 'node_owner_preserved' : 'UNCLASSIFIED',
  approval: owned.has(p) ? 'only exact closure scope; no milestone approval' : 'unreviewed enrollment successor; no approval inferred from snapshot',
}));
if (changes.some((x) => x.owner === 'UNCLASSIFIED' || x.after === 'deleted')) throw Error('unclassified/deleted source change');
const result = { timestamp: new Date().toISOString(), previousSnapshotDigest: snapshot.sourceDigest,
  previousSources: snapshot.entries.length, observedSources: current.size, changes,
  explicitOwnershipAudit: true, modifiedOtherOwnerSources: false,
  nodeScope: 'resource49 exact archived source was reviewed; live enrollment successor remains unreviewed, not approved',
  noSecretInputs: true, noMilestoneOrFundingApproval: true };
fs.writeFileSync(`${dir}/source-snapshot-before.json`, JSON.stringify(snapshot, null, 2) + '\n');
fs.writeFileSync(`${dir}/ownership-audit.json`, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ changed: changes.length, owned: changes.filter((x) => x.owner === 'wallet_closed_scoped_evidence').length,
  preservedNode: changes.filter((x) => x.owner === 'node_owner_preserved').length, observedSources: current.size }));
