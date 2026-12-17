const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const read = (p) => fs.readFileSync(path.join(root, p));
const inputs = [
  ['scripts/handoff.mjs', 'handoff.mjs.before'],
  ['docs/progress/current.json', 'current-before.json'],
  ['docs/progress/source-snapshot.json', 'source-snapshot-before.json'],
  ['docs/progress/SESSION_LOG.md', 'SESSION_LOG.before.snapshot'],
  ['docs/progress/MILESTONES.md', 'MILESTONES.before.snapshot'],
  ['docs/progress/NEXT_TASK.md', 'NEXT_TASK.before.snapshot'],
  ['docs/protocol-freeze/manifest.json', 'manifest-before.json'],
  ['package.json', 'package-before.json'],
].map(([p, name]) => {
  const bytes = read(p);
  fs.writeFileSync(path.join(__dirname, name), bytes, { flag: 'wx' });
  return { path: p, preimage: name, sha256: sha(bytes) };
});
if (inputs[0].sha256 !== '906f22f89bc92011ac7490bfc2dc3228d98b27a20265a41a9ce415817dedd45f') throw new Error('Source drift');
const snapshot = JSON.parse(read('docs/progress/source-snapshot.json'));
if (snapshot.entries.length !== 845 || snapshot.sourceDigest !== 'a520cc4681b3859cda1ad88cf3840b00fff07bb75579c93ae3e8c315dea7e894') throw new Error('Baseline changed');
for (const record of snapshot.entries) {
  const bytes = read(record.path), text = bytes.toString('utf8');
  const actual = sha(!bytes.includes(0) && Buffer.from(text, 'utf8').equals(bytes) ? text.replaceAll('\r\n', '\n') : bytes);
  if (actual !== record.sha256) throw new Error('Unreviewed source change ' + record.path);
}
const prior = 'docs/progress/evidence/reviewed-candidate-integration-2026-10-16/closure.json';
const priorSha = sha(read(prior));
if (priorSha !== '8ccd75ff823b283ce383f051b080b9ff6626c178f4178fa14fc903d06a75e9f6') throw new Error('017 changed');
const value = { at: new Date().toISOString(), batch: 'HANDOFF-GIT-INVENTORY-FIX-20261016', dispatch: 'MANAGER-WALLET-018',
  inputs, baselineSourceCount: snapshot.entries.length, baselineSourceDigest: snapshot.sourceDigest,
  prior017Closure: { path: prior, sha256: priorSha }, existingBaselineSourcesUnchanged: 845,
  manifestRegistration: 'No existing handoff.mjs artifact;no protocol change. Retain0.69.0/556;register exact new tool source in normal source snapshot,not invent F-domain artifact or software release',
  managerFailure: { provenance: 'Direct MANAGER-WALLET-018 delegation;not independently rerun old source',
    defaultCheck: { at: '2026-10-16T07:09:04Z', command: 'node scripts/handoff.mjs check', exitCode: 1, error: 'Git 状态读取失败，不能生成可信源码清单' },
    directedGit: { at: '2026-10-16T07:10:37Z', program: 'git', args: ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], status: null, signal: 'SIGTERM', errorCode: 'ENOBUFS', stdoutBytes: 1052672, stderrBytes: 0 },
    old017: 'Temporary metadata adapter passed only that adapted module invocation;not standard default node/npm acceptance' },
};
fs.writeFileSync(path.join(__dirname, 'preparation.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
console.log('Baseline845/017closure/source906f22 matched;no global mutations');
