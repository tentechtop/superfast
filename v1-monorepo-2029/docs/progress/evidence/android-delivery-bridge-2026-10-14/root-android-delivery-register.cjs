const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-delivery-bridge-2026-10-14';
const json = p => JSON.parse(fs.readFileSync(p));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const lf = p => sha(Buffer.from(fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n')));
const save = (p, v, flag = 'w') => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n', { flag });
const m = json('docs/protocol-freeze/manifest.json'), old = json(dir + '/manifest-before.json'), start = json(dir + '/start.json');
assert.deepEqual(m, old); assert.equal(m.candidateVersion, '0.50.0');
const oldArtifacts = old.domains.flatMap(d => d.artifacts); assert.equal(oldArtifacts.length, 388);
for (const b of start.protectedArtifacts) { assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path); assert.equal(lf(b.path), b.sha256LF, b.path); }
const first = json(dir + '/validation-first.json'), correction = json(dir + '/consumer-association-correction.json');
const actual = json(dir + '/build-continuation-first.json'), apk = json(dir + '/apk-association.json');
const source = json(dir + '/source-review.json'), review = json(dir + '/engineering-review.json');
assert.equal(first.result, 'failed'); assert.equal(first.commands.length, 4); assert(first.commands.every(c => c.actualExitCode === 0));
assert.equal(correction.counts.passed, 45); assert.equal(correction.counts.failed, 0); assert.equal(correction.newRuntimeCalls, 0);
assert.equal(actual.result, 'passed_scoped_transport_and_affected_product_builds'); assert.equal(actual.commands.length, 4); assert(actual.commands.every(c => c.actualExitCode === 0));
assert.equal(actual.apks.length, 2); assert.equal(apk.result, 'passed_saved_apk_source_association_only');
assert.equal(json(dir + '/apk-association-command.json').actualExitCode, 0);
assert.equal(source.status, 'passed_scoped_static_review'); assert.equal(review.status, 'passed_scoped_evidence_association');
assert.deepEqual(review.unresolvedFindings, []); assert.equal(review.professionalApproval, false);
for (const bs of [first.sourceBindingsBefore, actual.sourceBindingsBefore, actual.sourceBindingsAfter, source.sourceBindings, review.sourceBindings]) {
  assert.equal(bs.length, 18); for (const b of bs) assert.equal(sha(fs.readFileSync(b.path)), b.rawSha256, b.path);
}
const paths = actual.sourceBindingsBefore.map(b => b.path), f8 = m.domains.find(d => d.id === 'F8');
for (const path of paths) { assert(!oldArtifacts.some(a => a.path === path), path); f8.artifacts.push({ path, version: '0.1.0', status: 'draft', sha256: lf(path) }); }
for (const d of old.domains) { const now = m.domains.find(x => x.id === d.id); for (let i = 0; i < d.artifacts.length; i++) assert.deepEqual(now.artifacts[i], d.artifacts[i]); }
assert.equal(m.domains.flatMap(d => d.artifacts).length, 406);
const rows = [
  ['SOURCE', 'source-review.json', 'passed', 'Independent finite static review of 18 current files, unchanged388 artifacts, worker queue/lifecycle/unknown-write boundary, five-to-four transport and both Android package wiring. Native financial validation/runtime/funds and professional approval are not passed.'],
  ['FIRST', 'validation-first.json', 'failed', 'Original root overall audit failed after all four actual new format/lint/typecheck/consumer commands exited0, because a TAP regex was used against actual Node24 spec footer. No product build ran in this original phase; no actual case failure.'],
  ['CONSUMER', 'consumer-association-correction.json', 'passed', 'Saved spec footer and45 named passed cases independently associated without re-running the consumer or changing source/expectations. Scripted RN packet boundary and old strict shared code as dependencies, not actual Java/JNI/product UID.'],
  ['BUILD', 'build-continuation-first.json', 'passed', 'Only four still-unrun existing SDK offline wallet/admin Gradle builds and package verification commands, all0. Current-source Hermes98 maps/APKs and old core stable; no installation or RN method/runtime execution.'],
  ['APK', 'apk-association.json', 'passed', 'Both saved APKs contain the same JNI18200byte stripped ELF, module/package/old-host DEX descriptors and new factory in paired Hermes maps. This is byte/source presence association only, not loading, UID or runtime/funds acceptance.'],
  ['FORMAT', 'shared-wiring-format-association.json', 'passed', 'Preserve recorded1003byte pre-format tsconfig after tuple; no independent raw snapshot exists for it. Current/first-executed995byte source is stable and differs from before JSON only by the required include; metadata association only.'],
  ['REVIEW', 'engineering-review.json', 'passed', 'Independent source/provider/actual-stream/APK/ELF/Hermes association, actual8 checks/builds plus1 APK metadata0, original root and reviewer metadata failures retained. Scoped engineering only; native runtime, same-module recovery, complete F8 and professional gates remain open.']
];
f8.modelCheck.boundedChecks.push(...rows.map(r => ({ result: r[2], report: dir + '/' + r[1], scope: r[3] })));
m.checks.androidDeliveryJournalBridge = { result: 'passed', report: dir + '/engineering-review.json', scope: 'New bounded async RN module references unchanged Java/JNI/C and both Android apps register it; exact five-to-four transport with existing strict shared financial record validation, scripted45 cases and actual two x86_64 product builds/source-presence checks only. Actual wallet/admin RN/Hermes calls and UID, native financial revalidation, worker lifecycle/failure injection, same-module recovery, hardlink guards, secret/auth/signing/chain/finality/funds and professional approval remain unaccepted.' };
m.candidateVersion = '0.51.0'; m.updatedAt = new Date().toISOString();
m.scope = 'All F1-F8 remain draft. 18 newly registered Android delivery bridge artifacts (10 new files plus8 changed product/shared wiring sources),406 total/all388 old objects/raw/LF protected. Shared exact five-to-four transport, bounded async RN package, two existing offline x86_64 product builds and saved source/APK association. New Node45 is scripted, not actual RN/APPUID; root reporter and pre-format metadata histories retained. No native financial/secret/auth/signature/chain/funds, same-module stopped recovery, complete freeze or professional approval. Windows canceled, device lock deferred.';
const c = json('docs/progress/current.json'), pack = c.workPackages.find(p => p.id === 'M0.04'); assert.equal(pack.status, 'in_progress');
for (const [suffix, file, result, scope] of rows) { const id = 'E-F8-RNJ-' + suffix; assert(!c.evidence.some(e => e.id === id)); c.evidence.push({ id, path: dir + '/' + file, result, scope }); pack.evidence.push(id); }
c.summary.implemented.push('F8新增共用有界异步RN日志module和精确five→four传输，复用旧strict DeliveryRecord/Java/JNI/C，钱包/admin Android两端登记同一包并实际offline x86_64构建、APK/DEX/同源Hermes factory关联。新Node45/45仅scripted；真实RN/product UID、原生金融再验/未知写恢复、资金业务未验收。旧388候选raw/objects/LF保护，原metadata审计失败/格式时序不覆盖。');
pack.note = 'candidate0.51/406draft，18新登记（10新文件+8接线改动），旧388 objects/raw/LF保护。新RN worker/package/factory和两端x86构建/sourcepresence通过，Node45仅scripted；实际产品UID/真实RN/native金融/恢复/hardlink/签名/链和专业仍open。M0.04in_progress/software0.0.1，无完成milestone/tag，Windows取消/锁暂缓保持。';
c.session.activeWorkPackage = null; c.session.lastLogEntry = start.id;
c.session.runtimeResources = '本批newconsumer/两端offline Gradle/metadata已结束；没有安装或ADB/模拟器/API/用户数据/PIN动作，既有wallet preview前台保持。两新APK保存于独立.build/android-delivery-bridge目录，非发行/资金批准；同module STOPPED无reopen，后续真实恢复需新module/runtime。';
c.collaboration.coordinatorBatch = { id: start.id, status: 'saved_scoped_reviewed_android_rn_journal_transport', evidence: 'docs/progress/evidence/android-delivery-bridge-2026-10-14.md', milestoneCompleted: false, productFundingEnabled: false };
c.resume.step = '复用新共用RN journal module/factory与旧strict记录，继续实际Android产品UID的RNHermes/完整记录CAS/重开恢复与native金融再验必要前置；全冻结、安全锁、资金签名和可信链依赖保持。';
c.resume.reason = 'Java/JNI primitive及RN传输已实现，两端APK实际包含同一库与新factory，但仅编译/源关联及scripted45，不是产品UID真实调用或资金业务。需要一次真实产品端口验证和完整未知写恢复边界；同module已STOPPED要新runtime，不重跑旧已过套件或新增无关诊断。';
c.resume.firstActions.unshift('读android-delivery-bridge新证据/契约：复用同一RN worker/package、captured factory和旧strict记录，下一接真实wallet/admin各自UID/RNHermes的完整record/CAS/重开恢复，验证真实模块版本及原生错误；新JSfactory不解除nativeglobalSTOPPED，恢复要新module/runtime后load。旧Node45/JavaJNI16/67/126同版不重跑，不把build/脚本当产品资金通过。');
c.resume.requiredReads.unshift({ path: 'docs/progress/evidence/android-delivery-bridge-2026-10-14.md', focus: '18源/两端actual offline build/APK/新factory map与scripted45，原reporter失败和format桥、actualRN/UID/native金融恢复未验收。' }, { path: 'docs/protocol-freeze/android-delivery-journal-bridge-candidate.md', focus: 'bounded worker/生命周期未知写、five→four与旧strict shared记录，same-module STOPPED无reset；真实钱包资金门槛保持。' });
c.resume.requiredReads.find(r => r.path === 'docs/protocol-freeze/manifest.json').focus = 'candidate0.51/406draft；10new+8wiring source新登记，388old raw/LF/objects保持；scripted45和实际两端build/source关联不等于actualRN/productUID/原生金融或全F8/专业通过。';
const blocker = c.blockers.find(b => b.id === 'B-F8-JOURNAL-NATIVE-INTEGRATION');
blocker.detail = '旧strict shared/C和JavaJNI独立APPUID16保持；新共用有界RN模块/five→four factory已接两Android工程、两x86 APK/同源Hermes map/DEX与同JNI实际build，scripted新45范围通过。真实wallet/admin UID/RNHermes调用、native金融JSON/身份修订再验、未知写新runtime恢复及hardlink guard仍未验收；singleJSfactory不解除nativeglobalSTOPPED，原失败历史保持。';
blocker.unblock = '在真实两产品UID一次验证现有RN端口的完整strict record/修订/原子CAS/强杀重开与实际module生命周期错误，完成native金融再验及未知写新module/runtime核对，不复制旧core。三个真实hardlink、安全锁正路径、可信链及专业资金门槛保持，复用旧同版证据。';
blocker.evidence.push('E-F8-RNJ-SOURCE', 'E-F8-RNJ-CONSUMER', 'E-F8-RNJ-BUILD', 'E-F8-RNJ-APK', 'E-F8-RNJ-REVIEW');
c.updatedAt = m.updatedAt; save('docs/protocol-freeze/manifest.json', m); save('docs/progress/current.json', c);
save(dir + '/registration.json', { at: m.updatedAt, previousCandidate: '0.50.0', candidate: '0.51.0', previousArtifacts: 388, artifacts: 406, preservedOldObjectsRawAndLF: 388, newlyRegisteredPaths: paths, newFiles: 10, revisedUnregisteredWiringFiles: 8, actualPassedCommands: 9, newScriptedCases: correction.counts, actualProductBuilds: 2, installation: 'not_run', actualRnProductUIDRuntime: 'not_run', scopedEngineeringReview: 'passed', professionalApproval: false, sameNativeModuleRecoveryPassed: false, nativeFinancialRevalidationImplemented: false, completeWallet: false, fundsAuthorized: false, milestoneCompleted: false, softwareVersion: json('package.json').version }, 'wx');
fs.appendFileSync('docs/module-map.md', '\n\n## 2026-10-14 Android RN 已签任务日志传输\n\n`native/wallet-delivery/android/` 的共用有界异步module直接引用旧Java/JNI/C；两Android工程登记同一包。`packages/wallet-ui/src/deliveryJournalAndroid.ts` 捕获版本/方法/this并精确five→four，复用旧strict记录与未知CAS停止。新Node45仅scripted，两实际offline x86_64 APK/Hermes source map/DEX/同JNI关联见 `docs/progress/evidence/android-delivery-bridge-2026-10-14.md`。实际RNHermes/两产品UID/native金融、hardlink及创建导入/认证/签名/可信链资金未验收；nativeglobalSTOPPED恢复需要新module/runtime而非单纯新JSfactory。旧388候选与旧core保持。\n');
fs.appendFileSync('docs/progress/SESSION_LOG.md', '\n- 新独立工程关联已通过（engineering-review.json/unresolved=[]/professionalfalse），原root count-parser failed与reviewer metadata failures保持。仅新登记18artifact→candidate0.51/406，其中10新文件/8旧未登记接线源，各before快照保留；所有388old artifact objects/raw/LF不改。B-F8保持open并更新真实build/RN传输实现范围，actual产品UID/runtime/native金融恢复/签名可信链仍未完成；M0.04in_progress/software0.0.1，无完成tag/Git远程操作。\n');
console.log(JSON.stringify({ candidate: m.candidateVersion, artifacts: 406, preserved: 388, newScriptedCases: correction.counts, actualRnProductUIDRuntime: 'not_run' }));
