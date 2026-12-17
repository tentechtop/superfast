// Only saved-source/evidence association. No test suite, build or device invocation.
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const dir = 'docs/progress/evidence/android-rn-journal-bytes-2026-10-14';
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const binding = p => { const b = fs.readFileSync(p); return { path: p, bytes: b.length, rawSha256: sha(b) }; };
const textBinding = p => ({ ...binding(p), sha256LF: sha(Buffer.from(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'))) });
const verify = b => { const a = binding(b.path); assert.equal(a.rawSha256, b.rawSha256, b.path); if (b.bytes !== undefined) assert.equal(a.bytes, b.bytes); return a; };
const start = read(dir + '/start.json');
const first = read(dir + '/build-first.json');
const second = read(dir + '/build-second.json');
const device = read(dir + '/device-first.json');
assert.equal(start.artifacts.length, 415);
const oldManifest = read(dir + '/manifest-before.json');
const oldObjects = oldManifest.domains.flatMap(d => d.artifacts);
assert.equal(oldObjects.length, 415);
const revised = new Set(second.sourcesBefore.map(b => b.path));
assert.equal(revised.size, 9);
const changedOld = [], unchangedOld = [];
for (const old of start.artifacts) {
  assert.deepEqual(old.artifact, oldObjects.find(x => x.path === old.path));
  const saved = binding(dir + '/source-before/' + old.path.replaceAll('/', '__'));
  assert.equal(saved.rawSha256, old.rawSha256, saved.path);
  assert.equal(textBinding(saved.path).sha256LF, old.sha256LF);
  if (revised.has(old.path)) changedOld.push({ before: old, saved, after: textBinding(old.path) });
  else { verify(old); assert.equal(textBinding(old.path).sha256LF, old.sha256LF); unchangedOld.push(old); }
}
assert.equal(changedOld.length, 8);
assert.equal(unchangedOld.length, 407);
for (const build of [first, second]) {
  assert.equal(build.result, 'passed_affected_consumer_and_paired_test_normal_builds');
  assert(build.commands.every(c => c.actualExitCode === 0));
  assert.deepEqual(build.sourcesBefore, build.sourcesAfter);
}
assert.equal(first.commands.length, 19);
assert.equal(second.commands.length, 10);
assert.equal(second.commands.filter(c => c.id.includes('consumer')).length, 0);
const buildAssociations = [first, second].map((build, i) => {
  const snapshots = build.sourcesBefore.map(b => {
    const p = dir + '/' + (i === 0 ? 'source-after-implementation-before-run' : 'source-second-before-run') + '/' + b.path.replaceAll('/', '__');
    const saved = binding(p); assert.equal(saved.rawSha256, b.rawSha256); assert.equal(saved.bytes, b.bytes); return saved;
  });
  return { report: binding(dir + '/build-' + (i === 0 ? 'first' : 'second') + '.json'),
    commands: build.commands.map(c => ({ id: c.id, actualExitCode: c.actualExitCode,
      stdout: verify(c.stdout), stderr: verify(c.stderr) })), sourceSnapshots: snapshots };
});
for (const b of second.sourcesBefore) verify(b);
const runtimePaths = new Set(['tests/native/task-journal-rn/runtime.ts', 'tests/native/task-journal-rn/runtime.README.md']);
for (const b of first.sourcesBefore) if (!runtimePaths.has(b.path)) verify(b);
const consumer = fs.readFileSync(dir + '/build-affected-consumer.stdout.raw', 'utf8');
assert(consumer.includes('# tests 50\n') && consumer.includes('# pass 50\n') && consumer.includes('# fail 0\n'));
assert(consumer.includes('# skipped 0\n') && consumer.includes('# todo 0\n'));
const apkAssociations = [];
for (const [buildIndex, build] of [first, second].entries()) for (const apk of build.apks) {
  verify(apk.apk); verify(apk.composedMap);
  assert.equal(apk.verification.result, 'passed');
  assert.equal(apk.verification.sha256, apk.apk.rawSha256);
  assert.equal(apk.verification.applicationId, 'com.superfast' + apk.product + '.preview');
  assert.equal(apk.verification.signerCertificateSha256, 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c');
  assert.equal(apk.verification.bytecodeVersion, 98);
  assert.deepEqual(apk.verification.nativeArchitectures, ['x86_64']);
  assert.equal(apk.debuggable, apk.mode === 'test');
  assert.equal(apk.jni.rawSha256, '7296229059f1cf3de16d7d6d965e8ba5ee72960ab855bd816f71fd7b3726005e');
  const map = read(apk.composedMap.path);
  const normalized = map.sources.map(s => s.replaceAll('\\', '/'));
  const locate = p => normalized.map((s, i) => ({ s, i })).filter(x => x.s === p || x.s.endsWith('/' + p));
  const factoryPath = 'packages/wallet-ui/src/deliveryJournalAndroid.ts';
  const factories = locate(factoryPath); assert.equal(factories.length, 1);
  assert.equal(sha(Buffer.from(map.sourcesContent[factories[0].i])), binding(factoryPath).rawSha256);
  if (apk.mode === 'normal') {
    assert.equal(apk.normalEntryNoPublicTests, true);
    assert(!normalized.some(s => s.includes('tests/native/task-journal-rn/')));
  } else for (const p of ['tests/native/task-journal-rn/runtime.ts', 'tests/native/task-journal-rn/product-' + apk.product + '-entry.js']) {
    const matches = locate(p); assert.equal(matches.length, 1, p);
    const bound = build.sourcesBefore.find(b => b.path === p) || binding(p);
    assert.equal(sha(Buffer.from(map.sourcesContent[matches[0].i])), bound.rawSha256, p);
  }
  apkAssociations.push({ buildIndex, product: apk.product, mode: apk.mode, apk: apk.apk,
    composedMap: apk.composedMap, sourceAssociationChecked: true,
    debuggable: apk.debuggable, normalEntryNoPublicTests: apk.normalEntryNoPublicTests,
    signerCertificateSha256: apk.verification.signerCertificateSha256,
    bytecodeVersion: 98, nativeArchitectures: ['x86_64'], jni: apk.jni });
}
assert.deepEqual(second.inheritedNormalAPKs, first.apks.filter(a => a.mode === 'normal'));
const modulePath = 'native/wallet-delivery/android/src/main/java/com/superfast/delivery/SuperfastTaskJournalModule.java';
const moduleBefore = fs.readFileSync(dir + '/source-before/' + modulePath.replaceAll('/', '__'), 'utf8');
const moduleAfter = fs.readFileSync(modulePath, 'utf8');
const between = (s, begin, end) => s.slice(s.indexOf(begin), s.indexOf(end, s.indexOf(begin)));
assert.equal(between(moduleBefore, '  private void submit(', '  private static boolean validID('),
  between(moduleAfter, '  private void submit(', '  @Nullable\n  private static String decodeID('));
assert.equal(moduleBefore.slice(moduleBefore.indexOf('  private static boolean validExpected(')),
  moduleAfter.slice(moduleAfter.indexOf('  private static boolean validExpected(')));
assert(moduleAfter.includes('"protocolVersion", 2'));
assert.equal((moduleAfter.match(/@ReactMethod/g) || []).length, 2);
assert(!/public void (?:load|compareAndSwap)\(/.test(moduleAfter));
assert(/public void loadBytes\(@Nullable ReadableArray/.test(moduleAfter));
assert(/public void compareAndSwapBytes\(@Nullable ReadableArray/.test(moduleAfter));
assert.equal(device.result, 'passed_scoped_v2_real_rn_inputs_full_cas_ack_kill_reopen');
assert.equal(device.commands.length, 95);
const deviceCommands = device.commands.map(c => ({ id: c.id, actualExitCode: c.actualExitCode,
  args: c.args, stdout: verify(c.stdout), stderr: verify(c.stderr) }));
assert.equal(device.target, 'emulator-5554');
assert.equal(device.targetVerified, true);
assert.equal(device.platform.sdk, 36);
assert.equal(device.platform.pageBytes, 4096);
assert(device.platform.abiList.split(',').includes('x86_64'));
assert.deepEqual(device.sourcesBefore, second.sourcesBefore);
assert.deepEqual(device.sourcesAfter, device.sourcesBefore);
assert.equal(device.unmodifiedOldArtifactsRawPreserved, true);
function inspectRecord(bound, expectedID) {
  verify(bound);
  const b = fs.readFileSync(bound.path);
  assert(b.length >= 44);
  assert.equal(b.subarray(0, 8).toString('ascii'), 'SFTASK01');
  assert.equal(b.readUInt16LE(8), 1); assert.equal(b.readUInt16LE(10), 0);
  assert.equal(b.subarray(12, 28).toString('hex'), expectedID);
  assert.equal(b.length, 44 + b.readUInt32LE(36));
  assert.equal(zlib.crc32(Buffer.concat([b.subarray(0, 40), b.subarray(44)])) >>> 0, b.readUInt32LE(40));
  assert(b.subarray(44).every(n => n >= 32 && n <= 126));
  return { binding: bound, revision: Number(b.readBigUInt64LE(28)), payload: b.subarray(44).toString('ascii'), crcChecked: true };
}
const fixture = read('tests/vectors/transactions/account-proof-v0.1.json').fixtures.find(f => f.id === 'wide-transfer');
const expectedRecord = (runID, revision) => ({ version: 1, revision, taskID: 'PUBLIC_RN_' + runID,
  stepID: 'signed-step', envelopeHex: fixture.envelopeHex, txID: fixture.candidateTxIDHex,
  status: revision === 0 ? 'signed_durable' : 'broadcast_unknown', attempts: revision,
  stopSending: false, receiptProofHex: null, receipt: null });
const productAssociations = [];
const expectedPIDGroups = [[6521, 6603, 6682], [6770, 6857, 6936]];
for (const [i, p] of device.products.entries()) {
  assert.equal(p.product, i === 0 ? 'wallet' : 'admin');
  assert.equal(p.package, 'com.superfast' + p.product + '.preview');
  assert.equal(p.beforeUID, i === 0 ? 10222 : 10223); assert.equal(p.testUID, p.beforeUID);
  assert.equal(p.result, 'passed_scoped_v2_real_rn_inputs_full_cas_ack_kill_reopen');
  const actualPIDs = [p.inputs.processID, p.create.processID, p.reopen.processID];
  assert.deepEqual(actualPIDs, expectedPIDGroups[i]);
  assert.equal(new Set(actualPIDs).size, 3);
  assert.equal(p.inputsColdStartKill.signal, 'SIGKILL'); assert.equal(p.inputsColdStartKill.pid, p.inputs.processID);
  assert.equal(p.kill.signal, 'SIGKILL'); assert.equal(p.kill.verifiedPID, p.create.processID);
  assert.equal(p.kill.oldProcessAbsent, true);
  assert.equal(p.kill.afterCompleteR2ACKAndReportACK, true);
  assert.deepEqual(p.configBefore, p.configAfter);
  const phases = [];
  for (const name of ['inputs', 'create', 'reopen']) {
    const v = p[name], count = name === 'inputs' ? 2 : name === 'create' ? 10 : 4;
    assert.equal(v.report.result, 'passed'); assert.equal(v.summary.result, 'passed');
    assert.deepEqual(v.report.counts, { actualCases: count, passed: count, failed: 0 });
    assert.equal(v.report.engine.hermesInternalPresent, true); assert.equal(v.report.engine.platform, 'android');
    assert.equal(v.report.scope.fundsAuthorized, false); assert.equal(v.report.scope.signingAuthorized, false);
    assert.equal(v.summary.reportPersistence.result, 'acknowledged');
    assert.equal(v.summary.reportPersistence.durable, true); assert.equal(v.summary.reportPersistence.completePayloadMatched, true);
    const savedReport = inspectRecord(v.reportFile, v.summary.journalIDs.report);
    assert.equal(savedReport.revision, 0); assert.deepEqual(JSON.parse(savedReport.payload), v.report);
    assert.equal(savedReport.payload.length, v.summary.reportPayloadBytes);
    const module = v.report.cases.find(c => c.id === 'actual_hermes_and_registered_module');
    assert.equal(module.actual.protocolVersion, 2); assert.equal(module.actual.stringInputMethodsAbsent, true);
    if (name === 'inputs') {
      assert.equal(v.invalidRecordAbsent, true);
      assert.equal(v.report.invalidInputDiagnostics.observations.length, 26);
      const obs = v.report.invalidInputDiagnostics.observations;
      assert.equal(new Set(obs.map(x => x.position)).size, 26);
      for (const o of obs) {
        const expectedError = o.position === 'invalid_namespace_read' ? null :
          o.position.startsWith('expected_') ? 'EXPECTED' :
          o.position.startsWith('id_') || o.position === 'invalid_id' ? 'JOURNAL_ID' :
          ['payload_null', 'payload_empty', 'payload_over_budget'].includes(o.position) ? 'PAYLOAD_LENGTH' : 'PAYLOAD_ASCII';
        assert.deepEqual(o.packet, { present: false, revision: null, payload: null, durable: false, errorCode: expectedError });
      }
      for (const name of ['payload_nul', 'id_256_byte', 'id_boolean_byte']) assert(obs.some(x => x.position === name));
    } else {
      assert.equal(v.nativeReadsDurable, false);
      assert.equal(v.actualStrictPrimaryCAS, 'fulfilled_void_after_frozen_adapter_complete_native_ack_checks');
      const main = inspectRecord(v.primary.rawFile, v.summary.journalIDs.primary);
      const bad = inspectRecord(v.bad.rawFile, v.summary.journalIDs.bad);
      assert.equal(main.revision, 2); assert.equal(main.payload, JSON.stringify(expectedRecord(p.runID, 2)));
      assert.equal(bad.revision, 1); assert.equal(bad.payload, JSON.stringify({ ...expectedRecord(p.runID, 0), revision: 9 }));
      assert.equal(v.fileMetadata, p.testUID + ':' + p.testUID + ':600:1:' + v.primary.bytes);
    }
    phases.push({ phase: name, processID: v.processID, counts: v.report.counts,
      reportFile: v.reportFile, reportCRCChecked: true,
      reportPublicationACK: v.summary.reportPersistence, invalidRecordAbsent: v.invalidRecordAbsent,
      primary: v.primary ? v.primary.rawFile : null, bad: v.bad ? v.bad.rawFile : null,
      actualStrictPrimaryCAS: v.actualStrictPrimaryCAS || null });
  }
  assert.equal(p.create.primary.rawSha256, p.reopen.primary.rawSha256);
  assert.equal(p.create.bad.rawSha256, p.reopen.bad.rawSha256);
  productAssociations.push({ product: p.product, package: p.package, uid: p.testUID,
    processIDs: actualPIDs, phases, inputsColdStartKill: p.inputsColdStartKill, r2AfterACKKill: p.kill,
    configHashScope: p.configHashScope, encryptedConfigHashMetadataUnchanged: true });
}
assert.equal(productAssociations.length, 2); assert.equal(device.walletForeground, true);
const normalRestores = device.restore.map(r => {
  assert.equal(r.result, 'normal_v2_same_uid_installed');
  assert.equal(r.mode, 'current_v2_normal_default_entry'); verify(r.apk);
  const a = first.apks.find(a => a.mode === 'normal' && a.product === r.product);
  assert.deepEqual(r.apk, a.apk); assert.equal(a.debuggable, false); assert.equal(a.normalEntryNoPublicTests, true);
  assert.equal(r.actualUID, r.product === 'wallet' ? 10222 : 10223); return r;
});
assert.equal(normalRestores.length, 2);
const originalNUL = 'docs/progress/evidence/android-rn-journal-runtime-2026-10-14';
const originalFailure = read(originalNUL + '/engineering-review.json');
assert.equal(originalFailure.actualRuntime.result, 'failed');
assert.equal(originalFailure.unresolvedFindings[0].id, 'RN-JOURNAL-NUL-STRING-BOUNDARY');
const oldTrace = read(originalNUL + '/device-trace.json');
verify(oldTrace.products[0].invalidPublicRecord.rawFile);
assert.equal(oldTrace.products[0].invalidPublicRecord.payload, 'A');
const report = {
  id: start.id, reviewedAtUtc: new Date().toISOString(), status: 'passed_scoped_evidence_association',
  reviewer: '/root/account_proof_reviewer', professionalApproval: false, completeWallet: false,
  fundsAuthorized: false, signingAuthorized: false, fullFreezeApproved: false,
  method: 'Independent source/diff reading and standard-library saved-byte/hash/JSON/CRC/source-map association only. No compiler, functional suite, ADB or device execution by reviewer.',
  sourceBindings: second.sourcesBefore.map(b => textBinding(b.path)),
  protectedBaseline: { beforeArtifacts: 415, originalArtifactObjectsAndSourceSnapshotsRetained: true,
    changedOldArtifacts: changedOld, unchangedOldArtifacts: 407,
    unchangedOldRawAndLFChecked: true, newContractArtifacts: 1,
    manifestBefore: binding(dir + '/manifest-before.json'), start: binding(dir + '/start.json'),
    beforeArtifactAggregateSHA256: sha(Buffer.from(JSON.stringify(start.artifacts))) },
  implementationBoundaries: [
    'Only protocol2 loadBytes / compareAndSwapBytes export ReadableArray IDs/payloads; no raw String or hex-frame input API and no v1 fallback.',
    'Native ID exact16 numeric finite integral 0..255/non-negative-zero/nonzero and payload1..140000 numeric finite integral20..7e/non-negative-zero are checked and fully owned before queue/IO.',
    'Queue16, worker/lazy Context, invalidation/global STOPPED, result packet and complete ACK tail are byte-identical to the original Java segments; host/JNI/C unchanged.',
    'TS generates fresh frozen dense ID/payload arrays; captures v2 module receiver/methods once; original five-to-four strict output/full ACK/unknown-stop rules remain.',
    'A native load durable=false is a separate read, not a captured primary ACK. Primary CAS fulfillment relies on the bound unchanged complete ACK checks; bad/report native ACKs remain separate.',
  ],
  buildAssociations, scriptedConsumer: { actualTests: 50, passed: 50, failed: 0, skipped: 0, todo: 0,
    nativeRuntimeInferred: false, replayedAfterRuntimeOnlyChange: false },
  apkAssociations, device: { report: binding(dir + '/device-first.json'), platform: device.platform,
    commands: deviceCommands, products: productAssociations, normalRestores, walletForeground: true,
    actualEventGroups: 32, actualInvalidInputObservationsPerProduct: 26,
    scope: 'SDK36 x86_64 emulator, actual Hermes/registered module/app UIDs and ACK then SIGKILL/new-process load. Not physical power loss or all unknown-write recovery.' },
  originalFailureRetained: { report: binding(originalNUL + '/engineering-review.json'),
    trace: binding(originalNUL + '/device-trace.json'), rawInvalidRecord: oldTrace.products[0].invalidPublicRecord.rawFile,
    resultRemains: 'failed', originalStoredPayloadRemains: 'A',
    scopedClosure: 'Repository v2 representation and actual two x86_64 product UIDs reject numeric NUL with no invalid record; this does not turn any v1 result into a pass.' },
  unresolvedImplementationFindings: [], unresolvedFindings: [],
  boundedOpenCoverage: ['Native independent financial JSON/identity validation', 'Hardlink guards',
    'All queue/lifecycle/unknown-write fault injection', 'Power loss/rollback/fencing/backup recovery',
    'Secret creation/import/custody/authentication/signing', 'Trusted chain/account/simulation/finality/receipts',
    'Other ABIs/platforms and complete F1-F8 freeze', 'Named professional review'],
  normalEntryScope: 'Current same-source v2 normal APKs use the default entry, contain no public test sources, are not Android debuggable, and were installed with replacement/same UID. Test runtime was exercised only by the explicit temporary test entry.',
  configurationScope: 'Only encrypted configuration digest metadata after temporary test installation/pre-launch versus after reopen/pre-normal-restore; no secret contents or pre-install/post-normal configuration proof.',
  milestoneCompleted: false, writer: binding(__filename),
};
fs.writeFileSync(dir + '/engineering-review.json', JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
const markdown = `# RN 数字字节修复独立工程审查\n\n结论：\`passed_scoped_evidence_association\`，无未决实现finding；仅关闭仓库v2传输和两端x86_64实际UID的NUL拒绝边界。完整绑定见 [engineering-review.json](engineering-review.json)。审查员只读源码并核对已有摘要、JSON、CRC及source map，没有运行构建、功能套件或ADB。\n\nprotocol2仅导出loadBytes/compareAndSwapBytes，ID和payload都用数值数组，原String入口及v1 fallback删除。Native先核全部长度/type/finite整数/range/负零，复制为owned tuple后才进worker/IO；TS每次传新冻结完整数组。原queue/invalidate/globalSTOPPED/完整ACK逻辑及Java host/JNI/C不变。\n\n首轮19命令退出0、受影响消费者50/50；最后只为runtime两个补充边界重跑10条受影响检查/测试APK构建，未重复50消费者或正常包。415旧产物对象及原源码快照保留，8份明确来源修订、407份未改原字节/LF摘要核对，新增1份候选说明。两正常APK保留首轮同源v2默认入口，没有test源码且debuggable=false。\n\n真实Android36/x86_64/Hermes98：wallet UID10222、admin UID10223各inputs2/create10/reopen4组全通过；每端26项实际输入观察覆盖NUL、ID256、Boolean/type、预算、分数、NaN/Infinity/负零，完整固定拒绝包且invalid文件不存在。实际PID分别6521→6603→6682和6770→6857→6936；inputs冷启动强杀与主r2完整校验/报告ACK后强杀分开。完整header/ID/修订/长度/CRC/原payload及owner/mode/nlink核对，新进程读回同字节，durable=false读不冒充原ACK。95条原始设备命令关联保留，随后安装当前v2正常两APK、同UID并恢复钱包前台。\n\n旧v1的A\\0B→A失败报告和45字节原文件仍为失败，没有回填通过。配置只核临时安装后→重开后、正常恢复前的加密文件散列元数据；不读内容或扩大为全部用户数据验证。\n\nNative金融独立再验、hardlink、全部unknown/fault/lifecycle、掉电/回滚、创建导入/秘密/认证/签名、可信链/账户/模拟/最终回执、其他平台、专业及完整F1–F8冻结仍未完成。完整钱包、资金授权和里程碑完成均为false；未生成完成标签，Windows取消继续适用。\n`;
fs.writeFileSync(dir + '/engineering-review.md', markdown, { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, sourceBindings: report.sourceBindings.length,
  retainedBefore: 415, revisedOld: 8, unchangedOld: 407, scriptedConsumer: 50,
  actualGroups: 32, products: 2, actualCommands: 95, unresolvedFindings: 0,
  professionalApproval: false, completeWallet: false }));
