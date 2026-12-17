const fs = require('node:fs');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const file = 'docs/protocol-freeze/manifest.json';
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const before = JSON.parse(fs.readFileSync(`${dir}/manifest-before.json`, 'utf8'));
if (m.candidateVersion !== '0.60.0' || JSON.stringify(m) !== JSON.stringify(before)) throw Error('manifest drift');
const lf = (p) => crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n')).digest('hex');
const preimages = JSON.parse(fs.readFileSync(`${dir}/before.json`, 'utf8'));
const artifacts = m.domains.flatMap((d) => d.artifacts);
const revisions = [];
for (const p of preimages) {
  const entry = artifacts.find((a) => a.path === p.path);
  if (!entry) continue; // AGENTS are source-snapshot instructions, not protocol artifacts.
  if (lf(p.snapshot) !== entry.sha256) throw Error(`preimage mismatch ${p.path}`);
  revisions.push({ before: { ...entry }, preimage: p.snapshot, afterVersion: '0.2.0' });
  entry.version = '0.2.0';
  entry.sha256 = lf(p.path);
}
if (revisions.length !== 4) throw Error('unexpected revision count');
const changed = new Set(revisions.map((r) => r.before.path));
let preserved = 0;
for (const a of before.domains.flatMap((d) => d.artifacts)) {
  if (changed.has(a.path)) continue;
  if (JSON.stringify(a) !== JSON.stringify(artifacts.find((x) => x.path === a.path))) throw Error('unrelated artifact drift');
  preserved++;
}
m.candidateVersion = '0.61.0';
m.updatedAt = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
const result = { before: '0.60.0', after: '0.61.0', revisions, newEntries: 0,
  preserved, total: artifacts.length, status: 'draft', softwareVersion: '0.0.1', milestoneCompleted: false };
fs.writeFileSync(`${dir}/manifest-revisions.json`, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ revisions: revisions.length, preserved, total: artifacts.length, candidate: m.candidateVersion }));
