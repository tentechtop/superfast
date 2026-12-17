// Final metadata association only; no tests or shared-file mutations.
const fs = require('fs'), crypto = require('crypto');
const base = 'docs/progress/collaboration/node-infra/recovery-session-lifetime-20261016';
const own = 'docs/progress/collaboration/node-infra';
const read = p => JSON.parse(fs.readFileSync(p));
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const save = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2) + '\n');
const validation = read(base + '/validation.json');
const reason = fs.readFileSync(base + '/final-handoff-check.stdout.raw', 'utf8').trim();
const paths = reason.split(/\r?\n/).slice(1).map(s => s.trim()).filter(Boolean);
Object.assign(validation.globalHandoffCheck, { reason, changedPathsReportedBySharedSnapshot: paths, interpretation: 'Generated global source snapshot is stale after this new test and concurrent wallet changes. Node batch records the failure and does not sync or write global files; integrator must reconcile.' });
save(base + '/validation.json', validation);
for (const p of [base + '/report.md', base + '/handoff.md', own + '/handoff.md']) {
  fs.appendFileSync(p, '\n共享 handoff:check 的 exit1 原因是交接快照记录的源码已变化，列表包含本批新测试及钱包／冻结候选文件。完整原始列表见本批 final-handoff-check.stdout.raw；本批只读记录，不认领列表中的其他文件，不执行 sync。由集成者核对并更新全局快照。\n');
}
const status = read(own + '/status.json');
status.globalHandoffCheck = { exitCode: 1, reason: 'shared_source_snapshot_stale', reconciliationOwner: 'wallet/global integrator', raw: base + '/final-handoff-check.stdout.raw' };
status.updatedAt = new Date().toISOString();
save(own + '/status.json', status);
const manifest = read(base + '/source-manifest.json');
for (const r of manifest.current) if (sha(r.path) !== r.rawSha256) throw Error('runtime drift ' + r.path);
for (const r of read(base + '/baseline.json').node61) if (sha(r.path) !== r.rawSha256) throw Error('old runtime drift ' + r.path);
const delivery = [];
function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = dir + '/' + e.name;
    if (e.isDirectory()) collect(p);
    else if (p !== base + '/source-manifest.json') delivery.push({ path: p, bytes: fs.statSync(p).size, rawSha256: sha(p) });
  }
}
collect(base);
for (const p of [own + '/status.json', own + '/handoff.md']) delivery.push({ path: p, bytes: fs.statSync(p).size, rawSha256: sha(p) });
Object.assign(manifest, { at: new Date().toISOString(), delivery });
save(base + '/source-manifest.json', manifest);
for (const r of [...manifest.current, ...manifest.delivery]) if (sha(r.path) !== r.rawSha256) throw Error('manifest drift ' + r.path);
console.log(JSON.stringify({ result: 'sealed_ready_for_review', runtime: manifest.current.length, delivery: delivery.length, exactHashesVerified: manifest.current.length + delivery.length, newBusinessTestsExecutedBySeal: 0, manifestRawSha256: sha(base + '/source-manifest.json') }));
