const fs = require('node:fs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dir = 'docs/progress/evidence/signed-account-execution-2026-10-13';
const lf = (p) => crypto.createHash('sha256').update(fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n')).digest('hex');
const read = (p) => JSON.parse(fs.readFileSync(p));
const save = (p, j, flag = 'w') => fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n', { flag });
const old = read('.build/sae-old-manifest.json');
const manifest = read('docs/protocol-freeze/manifest.json');
assert.deepEqual(manifest, old, 'Global registry must still equal the batch start snapshot');
assert.equal(old.candidateVersion, '0.35.0');
const previous = old.domains.flatMap((d) => d.artifacts);
assert.equal(previous.length, 266);
for (const a of previous) assert.equal(lf(a.path), a.sha256, a.path);
for (const name of ['source-review', 'engineering-review']) {
  const j = read(`${dir}/${name}.json`);
  assert.equal(j.status, 'passed', name);
  assert.equal(j.professionalApproval, false, name);
  for (const b of j.bindings) assert.equal(lf(b.path), b.sha256LF, b.path);
}
const linux = read(`${dir}/linux-validation.json`);
assert.equal(linux.result, 'passed');
assert.equal(linux.commands.length, 8);
assert.equal(linux.actualTests.topLevelPasses, 7);
assert.equal(linux.actualTests.totalPassLines, 46);
for (const s of linux.sourceBindings) assert.equal(lf(s.path), s.sha256LF, s.path);
const client = read(`${dir}/client-validation.json`);
assert.equal(client.result, 'passed');
const files = {
  F3: [
    'docs/protocol-freeze/signed-account-execution-candidate.md',
    ...['execution.go', 'execution_test.go', 'go.mod', 'go.sum', 'README.md'].map((p) => 'tests/protocol/account-execution-candidate/' + p),
    'tests/vectors/transactions/signed-account-execution-v0.1.json',
    'tests/vectors/transactions/signed_account_execution_reference.py',
  ],
  F8: ['tests/protocol/account-execution-client/run.cjs'],
};
for (const [id, paths] of Object.entries(files)) {
  const d = manifest.domains.find((d) => d.id === id);
  for (const p of paths) {
    assert(!previous.some((a) => a.path === p), p);
    d.artifacts.push({ path: p, version: '0.1.0', status: 'draft', sha256: lf(p) });
  }
}
const checks = [
  { result: 'passed', report: `${dir}/reference-generate.json`, scope: 'New independent PUBLIC_TEST-only signed-to-development-state composition:6 lawful envelopes/3 givens/31 scenarios/70 operations/10 complete local receipts/12 literal assertions. No trusted history, production suite, secret signing, funds or old suite replay.' },
  { result: 'passed', report: `${dir}/linux-validation.json`, scope: 'Actual shared TS six encodings supplied via env to new isolated Linux consumer:8 commands0,7top46PASS/0fail/skip. Complete bytes/proof/plan/owned store recheck/atomic memory publication and developer receipts only. Race/native/RPC/durable/finality/funds incomplete.' },
  { result: 'passed', report: `${dir}/engineering-review.json`, scope: 'Separate source and actual client/independent facts/provider/licenses/ELF/raw/full-result association. Professional approval false; all receipts unverified development state, non-durable/non-finalized/non-production/non-funds.' },
];
for (const d of manifest.domains.filter((d) => ['F2', 'F3', 'F8'].includes(d.id))) d.modelCheck.boundedChecks.push(...checks);
manifest.checks.signedAccountDevelopmentExecution = { ...checks[2] };
manifest.candidateVersion = '0.36.0';
manifest.updatedAt = new Date().toISOString();
assert.equal(manifest.domains.flatMap((d) => d.artifacts).length, 275);
for (const d of old.domains) assert.deepEqual(manifest.domains.find((n) => n.id === d.id).artifacts.slice(0, d.artifacts.length), d.artifacts);
const current = read('docs/progress/current.json');
const ids = [
  ['REFERENCE', 'reference-generate.json', checks[0].scope],
  ['CLIENT', 'client-validation.json', 'Actual unchanged shared TS codec6 encodings/12decodes,exact six fixed signed fixture bytes. Reused previously compiled JS with same source/raw hashes; no new compilation or old122 replay.'],
  ['LINUX', 'linux-validation.json', checks[1].scope],
  ['SOURCE-REVIEW', 'source-review.json', 'Separate static source review,26 stable bindings and full signed/plan/store ownership checks;professionalfalse. Actual Linux proof recorded separately.'],
  ['REVIEW', 'engineering-review.json', checks[2].scope],
];
const pack = current.workPackages.find((p) => p.id === 'M0.04');
for (const [suffix, file, scope] of ids) {
  const id = `E-F3-SAE-${suffix}`;
  assert(!current.evidence.some((e) => e.id === id));
  current.evidence.push({ id, result: 'passed', path: `${dir}/${file}`, scope });
  pack.evidence.push(id);
}
pack.note = 'candidate0.36/275draft：9新完整签名→给定计算→owned store原子内存提交→完整开发回执连接器；旧266对象/LF哈希保持。独立6合法公开签名/31场景70操作10回执，实际TS6编码由Linuxenv消费，8cmd0/7top46PASS与独立审查。状态不可信，Durable/Finalized/ProductionAccepted/FundsAuthorizedfalse；产品设备签名/真实链回执未完成，41pending/readyfalse/M0.04in_progress。软件0.0.1不发完成tag，A已定/Windows取消。';
assert.equal(pack.status, 'in_progress');
current.summary.implemented.push('F3隔离完整签名到账户提交组合前置：实际共享TS6编码→Linux密码学Match/完整计算→owned accountledger重算/一次内存发布及10完整开发回执；8cmd0/7top46PASS、独立公开31场景70操作与工程审查。未接产品/RPC，给定状态无权威，非耐久/最终确认/资金。');
current.session.activeWorkPackage = null;
current.session.lastLogEntry = 'F3-SIGNED-ACCOUNT-EXECUTION-20261013';
current.session.runtimeResources = '本批仅现有工具离线Linux候选/公开资料，未安装依赖、未ADB/新APK/API配置操作，原钱包前台只为历史观察不重复核验。现有签名proof/plan/store和TS编译物复用，节点owner专属文件只读；Windows产品交付继续取消。新的Linux测试ELF在.build/sae-1791883681544，不是软件发行包。';
current.collaboration.coordinatorBatch = { id: 'F3-SIGNED-ACCOUNT-EXECUTION-20261013', status: 'completed_bounded_execution_prerequisite', evidence: 'docs/progress/evidence/signed-account-execution-2026-10-13.md', milestoneCompleted: false, productFundingEnabled: false };
current.resume.firstActions.unshift('完整签名与账户store的接线缺口已由signed-account-execution v0.1.0公开给定-state候选闭合，读本批契约/证据并复用。继续生产profile/provider、设备创建导入/安全认证/逐笔签入与可信账户模拟/持久提交最终回执必要前置；不重跑旧codec/proof/plan/store或新31场景，不新增诊断APK。');
current.resume.requiredReads.unshift({ path: 'docs/progress/evidence/signed-account-execution-2026-10-13.md', focus: '真实shared6packet到Linux owned store组合与完整开发回执/独立31场景、全封装逐字节绑定、并发界限；没有可信状态/设备签名/RPC/finality资金' });
const manifestRead = current.resume.requiredReads.find((r) => r.path === 'docs/protocol-freeze/manifest.json');
manifestRead.focus = 'candidate0.36/275draft/旧266保持/41pending/readyfalse。完整签名→开发内存回执候选不等于产品资金、完整协议或专业批准；Native/可信历史/持久提交/最终性仍未完成。';
current.updatedAt = manifest.updatedAt;
save('docs/protocol-freeze/manifest.json', manifest);
save('docs/progress/current.json', current);
save(`${dir}/registration.json`, { at: manifest.updatedAt, oldCandidate: '0.35.0', newCandidate: '0.36.0', oldArtifacts: 266, newArtifacts: 275, additions: files, previousArtifactObjectsAndLFHashesPreserved: true, oldBusinessSuitesRepeated: false, milestoneCompleted: false, professionalApproval: false, productFundingEnabled: false, softwareVersion: '0.0.1' }, 'wx');
console.log(JSON.stringify({ result: 'passed', previous: 266, total: 275, candidate: manifest.candidateVersion, milestoneCompleted: false }));
