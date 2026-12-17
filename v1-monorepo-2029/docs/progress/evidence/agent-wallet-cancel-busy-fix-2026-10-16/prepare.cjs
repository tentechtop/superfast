const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');
const inputs = [
  ['packages/wallet-ui/src/AiChatPanel.tsx', 'AiChatPanel.tsx.before'],
  ['packages/wallet-ui/src/agentWork.ts', 'agentWork.ts.before'],
  ['docs/progress/current.json', 'current-before.json'],
  ['docs/progress/source-snapshot.json', 'source-snapshot-before.json'],
  ['docs/protocol-freeze/manifest.json', 'manifest-before.json'],
];
const records = inputs.map(([source, target]) => {
  const bytes = fs.readFileSync(path.join(root, source));
  fs.writeFileSync(path.join(__dirname, target), bytes, { flag: 'wx' });
  return { source, preimage: target, sha256: hash(bytes) };
});
if (records[0].sha256 !== '110a37ce853b28ef2b100f1efda3d0b681a4bac3ab49817a72357c5d3762fc1a')
  throw new Error('027 fixed source drift');
const priorClosure = 'docs/progress/evidence/agent-wallet-actions-2026-10-16/closure.json';
const closureHash = hash(fs.readFileSync(path.join(root, priorClosure)));
if (closureHash !== 'b5afcf3d91b5381ac26e3b3df3bed516bfe3c61c3d34957ff1cbe26166ea1f41')
  throw new Error('014 closure drift');
const reviewDir = 'docs/progress/collaboration/node-infra/reviews/agent-wallet-actions-quality-20261016/';
const review = ['findings.json', 'report.md', 'review-result.json', 'source-manifest.json'].map((name) => ({
  path: reviewDir + name,
  sha256: hash(fs.readFileSync(path.join(root, reviewDir, name))),
}));
const value = {
  at: new Date().toISOString(), dispatch: 'MANAGER-WALLET-016',
  batch: 'AGENT-WALLET-CANCEL-BUSY-FIX-20261016',
  priorClosure: { path: priorClosure, sha256: closureHash }, records, review,
  registration: 'pending independent fixed-source review; no manifest/source snapshot/sync',
  scope: 'UI busy ownership only; native CAS fence retained; no API/device/credentials/native/Go execution',
};
fs.writeFileSync(path.join(__dirname, 'preimages.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ records: records.length, review: review.length, matched027: true, matched014: true }));
