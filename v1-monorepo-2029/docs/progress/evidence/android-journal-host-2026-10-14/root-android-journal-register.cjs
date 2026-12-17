const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-journal-host-2026-10-14';
const json = p => JSON.parse(fs.readFileSync(p));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const lf = p => sha(Buffer.from(fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n')));
const save = (p, v, flag = 'w') => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n', { flag });
const m = json('docs/protocol-freeze/manifest.json');
const old = json(dir + '/manifest-before.json');
const start = json(dir + '/start.json');
assert.deepEqual(m, old);
assert.equal(m.candidateVersion, '0.49.0');
const oldArtifacts = old.domains.flatMap(d => d.artifacts);
assert.equal(oldArtifacts.length, 377);
for (const b of start.protectedArtifacts) {
  assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path);
  assert.equal(lf(b.path), b.sha256LF, b.path);
}
const buildAssociation = json(dir + '/build-association-first.json');
const build = json(dir + '/build-first.json');
const originalRuntime = json(dir + '/device-first.json');
const actual = json(dir + '/device-associated.json');
const sourceReview = json(dir + '/source-review-completion.json');
const review = json(dir + '/engineering-review.json');
assert.equal(buildAssociation.result, 'passed_build_association_only');
assert.equal(build.result, 'passed_build_only');
assert.equal(build.commands.length, 20);
assert(build.commands.every(c => c.actualExitCode === 0 && c.error === null));
assert.equal(originalRuntime.result, 'failed');
assert.equal(originalRuntime.commands.length, 24);
assert(originalRuntime.commands.every(c => c.actualExitCode === c.expectedExit));
assert.equal(actual.result, 'passed_scoped_saved_app_uid_jni_host_association');
assert.deepEqual(actual.cases, { suite: 14, childPrepare: 1, childReopen: 1, passed: 16, failed: 0 });
assert.equal(actual.actualSIGKILL, true);
assert.equal(actual.completeRecordBytesMatched, true);
assert.equal(actual.foregroundUnchanged, true);
assert.equal(actual.strictFinancialDeliveryRecordIntegrated, false);
assert.equal(actual.rnProductIntegrated, false);
assert.equal(sourceReview.status, 'passed_scoped_static_review');
assert.equal(review.status, 'passed_scoped_evidence_association');
assert.deepEqual(review.unresolvedFindings, []);
assert.equal(review.professionalApproval, false);
assert.equal(review.rnProductIntegrated, false);
assert.equal(review.financialDeliveryRecordValidated, false);
for (const bindings of [buildAssociation.sourceBindingsBefore, actual.sourceBindings, sourceReview.sourceBindings, review.sourceBindings]) {
  assert.equal(bindings.length, 11);
  for (const b of bindings) assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path);
}
const paths = buildAssociation.newPaths;
assert.equal(paths.length, 11);
assert.deepEqual(paths, actual.sourceBindings.map(b => b.path));
const f8 = m.domains.find(d => d.id === 'F8');
for (const path of paths) {
  assert(!oldArtifacts.some(a => a.path === path));
  f8.artifacts.push({ path, version: '0.1.0', status: 'draft', sha256: lf(path) });
}
for (const d of old.domains) {
  const now = m.domains.find(x => x.id === d.id);
  for (let i = 0; i < d.artifacts.length; i++) assert.deepEqual(now.artifacts[i], d.artifacts[i]);
}
assert.equal(m.domains.flatMap(d => d.artifacts).length, 388);
const rows = [
  ['SOURCE', 'source-review-completion.json', 'passed', 'Independent finite static review of 11 new host/probe/build/CI sources. Trusted credential Context, framework0771/search-only/user0alias correction, fixed0700 child, owned bounded JNI inputs and old C only; no native financial validation or RN product integration.'],
  ['BUILD', 'build-association-first.json', 'passed', 'One actual existing-SDK Android API24 x86_64/arm64 build, 20 commands exit0, raw before/after source/tool/core bindings, ELF/APK. ARM runtime and remote CI not_run; 117 reported compiler headers observed after build only.'],
  ['APP', 'device-associated.json', 'passed', 'Saved actual independent APPUID10224 Java/JNI host: 14 new suite groups plus ACK SIGKILL prepare/reopen, all16 passed; full68byte image preserved, load is not ACK, race1ACK+1BUSY. Uses original actual24 commands, not wallet/admin UID or strict DeliveryRecord.'],
  ['AUDIT-FIRST', 'device-first.json', 'failed', 'Original root runtime audit exit1 preserved: all24 commands matched expected and native16 groups passed; final full dumpsys dynamic-field comparison failed. No native case failure or behavior re-run.'],
  ['AUDIT-CORRECTION', 'foreground-association-correction.json', 'passed', 'Metadata-only association correction from existing filtered foreground raw, original full dump and unchanged wallet PID3975; no new device call, source/acceptance change or behavior replay.'],
  ['REVIEW', 'engineering-review.json', 'passed', 'Independent source/provider/actual-stream/ELF/APK association, protected377 old raw and all11 new sources. Scoped engineering only, professional false; original root and reviewer metadata parser failures preserved.']
];
f8.modelCheck.boundedChecks.push(...rows.map(r => ({ result: r[2], report: dir + '/' + r[1], scope: r[3] })));
m.checks.androidTaskJournalHost = {
  result: 'passed', report: dir + '/engineering-review.json',
  scope: 'Actual isolated Android APPUID Java/JNI opaque journal load/CAS on credential noBackup fixed0700 child, full image ACK/kill/reopen and input bounds only. Original foreground audit failure retained and corrected by saved-stream association. Strict native financial DeliveryRecord/revision binding, 5-to-4 RN port, wallet/admin UID/product integration, hardlink guards, secrets/auth/signing, trusted chain/finality/funds, rollback/fencing, all IO cuts/power loss/backup restore, ARM runtime and professional approval remain unaccepted.'
};
m.candidateVersion = '0.50.0';
m.updatedAt = new Date().toISOString();
m.scope = 'All F1-F8 remain draft. 11 new Android Java/JNI trusted credential noBackup opaque task-journal host/probe/build/CI sources;388 total/all377 old objects/raw/LF protected. Existing SDK20 build commands and new independent APPUID16 groups associated, original foreground metadata audit failure retained; no old suite replay. No strict financial/RN/product integration, wallet secret/auth/signing, trusted chain/finality/funds, complete freeze or professional approval. Windows delivery canceled; user-deferred device lock unchanged.';
const c = json('docs/progress/current.json');
const pack = c.workPackages.find(p => p.id === 'M0.04');
assert.equal(pack.status, 'in_progress');
for (const [suffix, file, result, scope] of rows) {
  const id = 'E-F8-AJH-' + suffix;
  assert(!c.evidence.some(e => e.id === id));
  c.evidence.push({ id, path: dir + '/' + file, result, scope });
  pack.evidence.push(id);
}
c.summary.implemented.push('F8新增真实Android Java/JNI任务日志宿主，trusted credential noBackup固定0700 child/父目录sync，真实旧C load/CAS与完整raw ACK/未知写停用。既有SDK双ABI编译及独立APPUID10224新16组/真实ACK强杀重开范围内通过，原foreground审计失败与已有流关联纠正保留；旧377源/旧同版suite保持。严格金融记录/RN产品/密钥逐笔签名/可信链资金未接。');
pack.note = 'candidate0.50/388draft，11new/all377oldraw/LF/objects保护；真实Java/JNI opaque host与独立APPUID/noBackup/旧C CAS/ACK强杀重开通过，metadata原失败保留。严格金融5→4/RN/wallet-admin UID产品接线、hardlink guard、设备认证与可信链/完整冻结/专业仍open。M0.04in_progress/software0.0.1，无完成milestone/tag，Windows取消/锁暂缓保持。';
c.session.activeWorkPackage = null;
c.session.lastLogEntry = start.id;
c.session.runtimeResources = '本批build/native测试已结束，proper task-owned superfast-m0-preview emulator-5554继续运行，wallet preview测试前恢复到前台并在新测试期间保持同PID3975/top；仅独立public probe被SIGKILL。未改API/数据/安全锁，实体手机、sol旧AVD及Windows交付未操作。';
c.collaboration.coordinatorBatch = {
  id: start.id, status: 'saved_scoped_reviewed_android_jni_journal_host',
  evidence: 'docs/progress/evidence/android-journal-host-2026-10-14.md',
  milestoneCompleted: false, productFundingEnabled: false
};
c.resume.step = '复用已通过Android Java/JNI private opaque journal与strict shared adapter，继续实际5→4金融记录/RN端口、身份修订和未知CAS恢复的必要接线；钱包创建导入/逐笔签名及可信链前置仍按完整冻结与阶段推进。';
c.resume.reason = 'APPUID验证现在是独立probe真实host，不是钱包/admin产品UID或严格DeliveryRecord。需将已有严格记录与旧C ACK契约接到真实宿主后验证，保持资金签名、安全锁、可信链/最终回执和专业门槛；复用旧同版证据，停止重复codec/C日志/AI和无关诊断。';
c.resume.firstActions.unshift('读android-journal-host新证据/契约，复用credential Context/noBackup fixed700 child/父目录sync及真实旧C load/CAS，不重复新16或旧126/67同版套件。集中严格金融记录/本地与payload修订完整绑定、5→4 NativeTaskJournalPort/RN适配、真实钱包/admin UID和unknownCAS stop/reopen核对；native hardlink guards和全安全/资金/专业门槛仍开。');
const oldAction = c.resume.firstActions.findIndex(a => a.startsWith('共享adapter/C日志已取得独立工程审查'));
assert(oldAction >= 0);
c.resume.firstActions[oldAction] = '共享adapter/C日志及新Android Java/JNI独立APPUID opaque host已有范围内工程证据；继续严格金融/RN端口与实际wallet/admin UID集成。真实hardlink guards、安全锁正路径、资金签名和专业门槛仍未完成；用户锁暂缓，不催PIN，不重跑旧61/67/126。';
c.resume.requiredReads.unshift(
  { path: 'docs/progress/evidence/android-journal-host-2026-10-14.md', focus: '实际Java/JNI/noBackup/独立APPUID16组、双ABI build、ACK强杀重开与原metadata失败关联纠正；完整产品/金融/专业未完成。' },
  { path: 'docs/protocol-freeze/android-task-journal-host-candidate.md', focus: 'trusted credential Context/固定700子目录/父sync/有界ownedJNI、immutable5字段与未知CAS停用；严格金融5→4/RN与wallet/admin UID未接。' }
);
c.resume.requiredReads.find(r => r.path === 'docs/protocol-freeze/manifest.json').focus = 'candidate0.50/388draft；11new Android内部host/all377old objects/raw/LF保持；独立APPUID16范围验收不等于资金产品/完整F8或全冻结/专业通过。';
const nativeRead = c.resume.requiredReads.find(r => r.path === 'docs/progress/evidence/native-task-journal-2026-10-13.md');
nativeRead.focus = '历史原126/120passed/6failed与3hardlink guardnot_run保持；本批2026-10-14独立APPUID/JNI opaque host已通过新16，但真实hardlink/严格金融RN/wallet产品UID及专业仍未完成。';
const integrationRead = c.resume.requiredReads.find(r => r.path === 'docs/progress/evidence/journal-integration-review-2026-10-14/review.md');
integrationRead.focus = '历史shared adapter/C证据独立审查；新Android内部opaque JNI宿主证据另见android-journal-host，严格金融RN/实际产品及hardlink guard仍未完成。';
const b = c.blockers.find(b => b.id === 'B-F8-JOURNAL-NATIVE-INTEGRATION');
b.detail = '严格shared adapter及旧C证据范围审查保持；新真实Java/JNI opaque宿主/独立APPUID10224/credential noBackup/原C CAS和ACK強杀重开16组范围通过。strict金融DeliveryRecord/5→4 RN端口、真实wallet/admin UID产品接线和hardlink guard仍未完成；不把独立probe当资金钱包，原review-not_run/foreground failed历史保持。';
b.unblock = '复用已审shared strict记录与新private JNI宿主，完成真实5→4/RN端口、完整身份/修订绑定、unknownCAS stop/重开核对及两产品对应验证；真实hardlink、设备认证、可信链及专业批准门槛保持。';
b.evidence.push('E-F8-AJH-SOURCE', 'E-F8-AJH-BUILD', 'E-F8-AJH-APP', 'E-F8-AJH-REVIEW');
const hardlink = c.blockers.find(b => b.id === 'B-NATIVE-TASK-JOURNAL-HARDLINK');
hardlink.detail = '原native suite126/120passed/6failed与三linkat EACCES/目标不存在保持，三个真实hardlink guard仍not_run。新Java/JNI独立APPUID opaque host16组范围通过，未执行hardlink cases，不回填旧errno或批准严格金融/RN/产品/完整原生验收。';
hardlink.evidence.push('E-F8-AJH-APP', 'E-F8-AJH-REVIEW');
c.updatedAt = m.updatedAt;
save('docs/protocol-freeze/manifest.json', m);
save('docs/progress/current.json', c);
save(dir + '/registration.json', {
  at: m.updatedAt, previousCandidate: '0.49.0', candidate: '0.50.0',
  previousArtifacts: 377, artifacts: 388, allOldObjectsAndLFAndRawPreserved: 377,
  newPaths: paths, actualBuildCommands: 20, actualDeviceCommands: 24,
  actualNewNativeGroups: actual.cases, originalAuditFailedPreserved: true,
  runtimeReplayedForCorrection: false, scopedIndependentReview: 'passed',
  professionalApproval: false, strictFinancialDeliveryRecordIntegrated: false,
  rnProductIntegrated: false, completeWallet: false, consensusImplemented: false,
  fundsAuthorized: false, softwareVersion: json('package.json').version,
  milestoneCompleted: false
}, 'wx');
fs.appendFileSync('docs/module-map.md', '\n\n## 2026-10-14 Android Java/JNI 任务日志宿主\n\n`native/wallet-task-journal/android/` 将旧 C load/CAS 接入 trusted credential Context 的 noBackup 固定0700子目录；canonical框架路径、O_PATH/NOFOLLOW、父目录sync、immutable五字段与未知写停用。`tests/native/task-journal-jni/` 提供公开无Activity probe及现有SDK构建。实际双ABI编译、独立APPUID10224新16组/真实ACK强杀重开与原审计失败关联纠正见 `docs/progress/evidence/android-journal-host-2026-10-14.md`。严格financial DeliveryRecord/5→4 RN端口、钱包/admin实际UID与产品集成、hardlink guards、秘密/认证/签名/可信链资金和专业/全冻结仍未完成；旧C/shared adapter及旧377候选源保持。\n');
fs.appendFileSync('docs/progress/SESSION_LOG.md', '\n- 独立最终工程关联report engineering-review.json passed_scoped_evidence_association、unresolved=[]/professionalfalse；11源/377旧raw/20build/24expected设备cmd/16新组、APK内两lib与16KB ELF属性/实际4096page独立核对。reviewer metadata writer 初误用 sdkVersion 而退出1已WX保存原writer/输出，仅纠正实际minSdkVersion字段后metadata0；没有build/ADB/用例重跑。\n- candidate0.49→0.50/377→388，仅登记11新draft；所有377old objects/raw/LF保持。B-F8-JOURNAL-NATIVE-INTEGRATION保持open但修正实际JNI/独立APPUID已实现范围；严格金融/RN及wallet/admin UID、hardlink guards仍未接。M0.04in_progress/software0.0.1/全freezeprofessional资金门槛保持，无完成标签或远程操作。\n');
console.log(JSON.stringify({ candidate: m.candidateVersion, artifacts: 388, preserved: 377, nativeGroups: actual.cases, originalAuditFailurePreserved: true }));
