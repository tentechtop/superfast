// Independent read-only evidence association, never a runtime test or device driver.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const dir = 'docs/progress/evidence/android-rn-journal-runtime-2026-10-14';
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const binding = p => { const b = fs.readFileSync(p); return { path: p, bytes: b.length, rawSha256: sha(b) }; };
const sourceBinding = p => ({ ...binding(p), sha256LF: sha(Buffer.from(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'))) });
const verifyBinding = b => {
  const actual = binding(b.path);
  assert.equal(actual.rawSha256, b.rawSha256, b.path);
  if (b.bytes !== undefined) assert.equal(actual.bytes, b.bytes, b.path);
  return actual;
};
const start = read(dir + '/start.json');
const beforeManifest = read(dir + '/manifest-before.json');
const currentManifest = read('docs/protocol-freeze/manifest.json');
const priorArtifacts = beforeManifest.domains.flatMap(d => d.artifacts);
assert.equal(priorArtifacts.length, 406);
assert.equal(start.protectedArtifacts.length, 406);
const currentArtifacts = currentManifest.domains.flatMap(d => d.artifacts);
for (const old of priorArtifacts) {
  const now = currentArtifacts.find(x => x.path === old.path);
  assert.deepEqual(now, old, 'old artifact object: ' + old.path);
}
for (const b of start.protectedArtifacts) {
  verifyBinding(b);
  assert.equal(sourceBinding(b.path).sha256LF, b.sha256LF, b.path);
}
const versions = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const historicalBuilds = versions.map(version => {
  const reportPath = dir + '/product-build-' + version + '.json';
  const report = read(reportPath);
  const snapshotDir = version === 'first' ? 'source-before' : 'source-' + version + '-before';
  const snapshots = report.sourcesBefore.map(b => {
    const p = dir + '/' + snapshotDir + '/' + b.path.replaceAll('/', '__');
    const snapshot = binding(p);
    assert.equal(snapshot.rawSha256, b.rawSha256, p);
    assert.equal(snapshot.bytes, b.bytes, p);
    return snapshot;
  });
  const streams = report.commands.flatMap(c => [verifyBinding(c.stdout), verifyBinding(c.stderr)]);
  return {
    version, report: binding(reportPath), result: report.result,
    actualCommandExits: report.commands.map(c => ({ id: c.id, actualExitCode: c.actualExitCode })),
    sourceSnapshots: snapshots, streams,
  };
});
const fifth = read(dir + '/product-build-fifth.json');
const finalBuild = read(dir + '/product-build-sixth.json');
assert.equal(fifth.result, 'passed_scoped_test_entry_build');
assert.equal(fifth.commands.length, 8);
assert(fifth.commands.every(c => c.actualExitCode === 0));
assert.equal(finalBuild.result, 'passed_scoped_test_entry_build');
assert.equal(finalBuild.commands.length, 10);
assert(finalBuild.commands.every(c => c.actualExitCode === 0));
assert.equal(finalBuild.sourcesBefore.length, 9);
assert.deepEqual(finalBuild.sourcesAfter, finalBuild.sourcesBefore);
for (const b of finalBuild.sourcesBefore) verifyBinding(b);
const apkAssociations = [];
for (const build of [fifth, finalBuild]) for (const apk of build.apks) {
  verifyBinding(apk.apk);
  verifyBinding(apk.composedMap);
  assert.equal(apk.verification.result, 'passed');
  assert.equal(apk.verification.sha256, apk.apk.rawSha256);
  assert.equal(apk.verification.applicationId, 'com.superfast' + apk.product + '.preview');
  assert.equal(apk.verification.signerCertificateSha256, 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c');
  assert.equal(apk.verification.bytecodeVersion, 98);
  assert.deepEqual(apk.verification.nativeArchitectures, ['x86_64']);
  assert.equal(apk.debuggable, true);
  assert.equal(apk.jni.rawSha256, '7296229059f1cf3de16d7d6d965e8ba5ee72960ab855bd816f71fd7b3726005e');
  const map = read(apk.composedMap.path);
  const mapped = apk.testEntrySourceBindings.map(b => {
    const matches = map.sources.map((s, i) => ({ s: s.replaceAll('\\', '/'), i }))
      .filter(x => x.s === b.path || x.s.endsWith('/' + b.path));
    assert.equal(matches.length, 1, b.path);
    const content = map.sourcesContent[matches[0].i];
    assert.equal(typeof content, 'string');
    assert.equal(sha(Buffer.from(content)), b.rawSha256, b.path);
    return { ...b, mapSource: matches[0].s, sourceContentMatched: true };
  });
  apkAssociations.push({ product: apk.product, apk: apk.apk, composedMap: apk.composedMap, mapped,
    signerCertificateSha256: apk.verification.signerCertificateSha256,
    bytecodeVersion: 98, nativeArchitectures: ['x86_64'], temporaryDebuggable: true, jni: apk.jni,
    actualRuntime: 'not_inferred_from_build' });
}
const deviceNames = ['first', 'second', 'trace'];
const deviceAssociations = deviceNames.map(name => {
  const p = dir + '/device-' + name + '.json', report = read(p);
  const streams = report.commands.flatMap(c => [verifyBinding(c.stdout), verifyBinding(c.stderr)]);
  for (const b of report.sourcesBefore) {
    const snapshotDir = name === 'trace' ? 'source-sixth-before' : 'source-fifth-before';
    const actual = binding(dir + '/' + snapshotDir + '/' + b.path.replaceAll('/', '__'));
    assert.equal(actual.rawSha256, b.rawSha256);
  }
  assert.equal(report.old406RawPreservedAfter, true);
  assert.equal(report.completeWallet, false);
  assert.equal(report.fundsAuthorized, false);
  assert.equal(report.professionalApproval, false);
  return { name, report: binding(p), result: report.result, commands: report.commands.length,
    actualCommandExits: report.commands.map(c => ({ id: c.id, actualExitCode: c.actualExitCode })), streams,
    restores: report.restore, walletForeground: report.walletForeground === true };
});
const first = read(dir + '/device-first.json');
assert.equal(first.result, 'failed');
assert.equal(first.commands.length, 2);
assert.equal(first.products.length, 0);
assert.equal(first.restore.length, 0);
const avdRaw = fs.readFileSync(first.commands[1].stdout.path, 'utf8');
assert.equal(avdRaw.replace(/\r{1,2}\n/g, '\n'), 'superfast-m0-preview\nOK\n');
const second = read(dir + '/device-second.json');
assert.equal(second.result, 'failed');
assert.equal(second.commands.length, 99);
assert.equal(second.products.length, 1);
const initialLine = second.commands.find(c => c.id.includes('create-failure-prefix'));
const initialSummaryLines = fs.readFileSync(initialLine.stdout.path, 'utf8').split(/\r?\n/)
  .filter(l => l.startsWith('SUPERFAST_PUBLIC_RN_JOURNAL:'));
assert.equal(initialSummaryLines.length, 1);
const initialSummary = JSON.parse(initialSummaryLines[0].slice('SUPERFAST_PUBLIC_RN_JOURNAL:'.length));
assert.deepEqual(initialSummary.counts, { actualCases: 10, passed: 9, failed: 1 });
assert.equal(initialSummary.result, 'failed');
assert.equal(initialSummary.reportPersistence.result, 'not_attempted');
assert(second.restore.length === 2 && second.restore.every(r => r.result === 'normal_original_apk_installed_same_uid'));
const trace = read(dir + '/device-trace.json');
assert.equal(trace.result, 'captured_actual_failed_native_input_boundary');
assert.equal(trace.commands.length, 28);
assert(trace.commands.every(c => c.actualExitCode === 0));
assert.equal(trace.products.length, 1);
const wallet = trace.products[0];
assert.equal(wallet.package, 'com.superfastwallet.preview');
assert.equal(wallet.beforeUID, 10222);
assert.equal(wallet.testUID, 10222);
assert.equal(wallet.processID, 6104);
assert.equal(trace.platform.sdk, 36);
assert.equal(trace.platform.pageBytes, 4096);
assert(trace.platform.abiList.split(',').includes('x86_64'));
assert.equal(wallet.actualConsumerResult, 'failed');
assert.deepEqual(wallet.summary.counts, { actualCases: 2, passed: 1, failed: 1 });
assert.equal(wallet.summary.engine.hermesInternalPresent, true);
assert.equal(wallet.summary.engine.platform, 'android');
assert.equal(wallet.summary.engine.runtimeProperties['Bytecode Version'], 98);
assert.equal(wallet.summary.reportPersistence.result, 'not_attempted');
assert.equal(wallet.summary.invalidInputDiagnostics.position, 'payload_nul');
assert.equal(wallet.summary.invalidInputDiagnostics.failureCode, 'WRITE_UNKNOWN');
const observations = wallet.summary.invalidInputDiagnostics.observations;
assert.deepEqual(observations.map(x => x.position), ['invalid_id', 'expected_fraction', 'expected_negative_zero', 'payload_nul']);
assert.equal(observations[0].packet.errorCode, 'JOURNAL_ID');
assert.equal(observations[1].packet.errorCode, 'EXPECTED');
assert.equal(observations[2].packet.errorCode, 'EXPECTED');
assert.equal(observations[3].originalCASFailureCode, 'NATIVE_COMPLETE_RECORD_MISMATCH');
assert.deepEqual(observations[3].packet, {
  present: true, revision: 0, durable: true, errorCode: null, payloadIsNull: false, payloadBytes: 1,
});
assert.equal(wallet.unknownWriteRetried, false);
assert.equal(wallet.sigkillReopen, 'not_run');
assert(!trace.commands.some(c => c.args.includes('kill') || c.args.includes('kill-server') || c.args.includes('uninstall')));
assert.deepEqual(wallet.configAfter, wallet.configBefore);
assert.equal(trace.adminUIDAfter, 10223);
assert.equal(trace.walletForeground, true);
assert.equal(trace.restore[0].result, 'normal_original_apk_installed_same_uid');
for (const restore of [...second.restore, ...trace.restore]) verifyBinding(restore.apk);
function inspectRecord(record, expectedID) {
  verifyBinding(record.rawFile);
  const b = fs.readFileSync(record.rawFile.path);
  assert.equal(b.subarray(0, 8).toString('ascii'), 'SFTASK01');
  assert.equal(b.readUInt16LE(8), 1);
  assert.equal(b.readUInt16LE(10), 0);
  assert.equal(b.subarray(12, 28).toString('hex'), expectedID);
  assert.equal(Number(b.readBigUInt64LE(28)), record.revision);
  assert.equal(b.readUInt32LE(36), b.length - 44);
  assert.equal(zlib.crc32(Buffer.concat([b.subarray(0, 40), b.subarray(44)])) >>> 0, b.readUInt32LE(40));
  assert.equal(b.subarray(44).toString('ascii'), record.payload);
  return { ...record.rawFile, journalID: expectedID, revision: record.revision,
    payloadBytes: b.length - 44, exactPayloadMatched: true, crcIndependentlyCheckedFromSavedBytes: true };
}
const invalidID = wallet.runID.slice(0, 30) + (parseInt(wallet.runID.slice(30), 16) ^ 3).toString(16).padStart(2, '0');
const invalidRecord = inspectRecord(wallet.invalidPublicRecord, invalidID);
assert.equal(invalidRecord.bytes, 45);
assert.equal(wallet.invalidPublicRecord.payload, 'A');
assert.equal(wallet.fileMetadata, '10222:10222:600:1:45');
const formerRecords = wallet.formerPublicNamespace.records.map(r => inspectRecord(r, r.journalID));
assert.equal(formerRecords.length, 3);
assert.deepEqual(formerRecords.map(r => r.revision), [2, 1, 0]);
const helperNames = ['device-driver-before.snapshot', 'device-second-driver-before.snapshot', 'device-trace-driver-before.snapshot'];
const helperBindings = helperNames.map(n => binding(dir + '/' + n));
const nativeConversionSources = [
  'node_modules/react-native/ReactCommon/react/nativemodule/core/platform/android/ReactCommon/JavaTurboModule.cpp',
  'node_modules/react-native/ReactCommon/react/nativemodule/core/platform/android/ReactCommon/JavaInteropTurboModule.cpp',
].map(sourceBinding);
const report = {
  id: start.id, workPackage: 'M0.04', reviewedAtUtc: new Date().toISOString(),
  status: 'passed_scoped_evidence_association',
  reviewer: '/root/account_proof_reviewer',
  method: 'Independent source reading and standard-library saved-byte/hash/JSON/CRC/source-map association only. No build, functional suite, new vector, ADB or device operation by reviewer.',
  sourceBindings: finalBuild.sourcesBefore.map(b => sourceBinding(b.path)),
  protectedBaseline: { artifacts: 406, originalObjectsPreserved: true, rawBytesPreserved: true,
    lfHashesPreserved: true, manifestBefore: binding(dir + '/manifest-before.json'),
    start: binding(dir + '/start.json'), aggregateProtectedBindingSha256: sha(Buffer.from(JSON.stringify(start.protectedArtifacts))) },
  historicalBuilds, apkAssociations, deviceAssociations, helperBindings, nativeConversionSources,
  actualRuntime: { result: 'failed', product: 'wallet', phase: 'inputs', sdk: 36, abi: 'x86_64',
    pageBytes: 4096, uid: 10222, pid: 6104, actualCases: 2, passed: 1, failed: 1,
    initialCreate: { actualCases: 10, passed: 9, failed: 1 },
    rejectionObservations: observations, invalidRecord, formerRecords,
    formerRecordScope: 'Later public raw-file observation after prior normal restore and later test update; not captured original ACK, current new-runtime load, or SIGKILL/reopen proof.',
    reportPersistence: 'not_attempted', unknownWriteRetried: false },
  unresolvedFindings: [{ id: 'RN-JOURNAL-NUL-STRING-BOUNDARY', priority: 1,
    scope: 'Unchanged RN String/native bridge dependency; remains outside completion of this evidence batch.',
    status: 'open', trigger: 'Direct actual RN compareAndSwap public input A\\u0000B',
    observed: 'Actual native ACK says present=true revision=0 durable=true payloadBytes=1; original ACK association fails, runtime stops with WRITE_UNKNOWN; saved full CRC-valid app-UID file stores A.',
    sourceInference: 'Local RN JavaTurboModule String conversion uses NewStringUTF(utf8.c_str()); this is consistent with observed NUL truncation. Saved actual packet/file establish the truncation outcome, not an instrumentation trace inside the AAR.',
    requiredNext: 'Fix/review a safe complete cross-bridge representation and reject invalid inputs before possible IO, then re-run changed real RN boundary and deferred restart/admin paths; do not restore the old failed write as a retry permission.' }],
  checkedBoundaries: [
    'Temporary explicit main-build-only preview test entry preserves normal component, package, certificate and UID; Release native ABI and outside-root bundle inputs are explicit.',
    'Strict primary CAS fulfills void only after unchanged complete ACK validation; subsequent durable=false native loads are not original ACKs.',
    'Opaque bad-record and report namespace raw ACKs remain distinct from primary CAS; genuine unknown IO/ACK stops further writes and report publication.',
    'Initial AVD output parser failure and four build failures retain original raw streams and source snapshots; corrected source is bound separately.',
    'Final capture process exit zero means successful collection of a failed runtime result, not runtime acceptance.',
    'Encrypted-config hash metadata only compares after temporary install/pre-launch with after test/pre-normal-restore; contents and other user data were not independently inspected.',
  ],
  notCompleted: { actualRNConsumerAcceptance: 'failed', walletRestart: 'not_run', adminActualRuntime: 'not_run',
    globalStoppedRecovery: 'not_run', nativeFinancialRevalidation: 'not_run', physicalPowerLoss: 'not_run',
    professionalReview: 'not_run', otherPlatforms: 'not_run', completeWallet: false,
    fundsAuthorized: false, signingAuthorized: false, fullFreezeApproved: false, milestoneCompleted: false },
  restoreEvidence: { priorBothNormalRestore: second.restore, finalWalletNormalRestore: trace.restore,
    walletForeground: true, walletUID: 10222, adminUID: 10223,
    adminScope: 'Kept prior normal restored app, not reinstalled or runtime-tested by inputs trace.' },
  writer: binding(__filename),
};
fs.writeFileSync(dir + '/engineering-review.json', JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
const markdown = `# Android RN journal 独立工程证据关联审查\n\n审查结论为 \`passed_scoped_evidence_association\`；实际 RN 消费者验收为 \`failed\`。审查员仅阅读源码并核对已保存的原始字节、摘要、CRC、source map 和实际命令记录，没有运行构建、功能套件或 ADB。完整绑定见 [engineering-review.json](engineering-review.json)。\n\n两端第六版测试 APK 的10条构建/检查命令均退出0，原第5版8条结果及所有前期失败保留。9份最终新源码与 source-sixth-before 对应，406份旧产物的对象、原字节及LF摘要保持。测试入口保留原产品组件、包名、公开预览签名及UID，临时debuggable和Release native ABI不作为生产安全批准。\n\n钱包原create实际10组9通过1失败；最后inputs只定位原失败边界，2组1通过1失败。SDK36/x86_64/Hermes98、UID10222/PID6104的实际数据表明：非法ID、fraction及负零返回固定拒绝；原公开输入 A\\u0000B 得到payloadBytes=1的native成功ACK，而完整关联失败。45字节原文件独立核对完整header/ID/修订/长度/CRC，实际payload是A，owner/mode/nlink为10222:10222:600:1。RN String转NewStringUTF(utf8.c_str())与此结果一致，但不将源码推断冒充AAR内部执行追踪。\n\n这是未闭合的RN跨桥字符串边界问题。消费者正确保持WRITE_UNKNOWN停用，没有重试、reset或发布成功报告；metadata捕获退出0不等于验收通过。后来读取的原public主r2/坏native修订1/invalid A文件仅是原字节观察，不是原ACK、新runtime load或SIGKILL/reopen证明。\n\n两端正常APK在原失败后恢复；最后trace又恢复钱包原正常APK/同UID并打开钱包前台，admin保留正常恢复版本/UID10223。配置只核对临时安装后→测试后、正常恢复前的加密文件散列元数据，未读取内容，不扩大为更新前/正常恢复后全部用户数据验收。\n\n钱包kill/reopen、admin实际runtime、全局STOPPED恢复、原生金融再验、掉电、其他平台和具名专业审查均为not_run。完整钱包、签名/资金权限、完整冻结和里程碑完成均未批准；Windows交付取消继续适用。\n`;
fs.writeFileSync(dir + '/engineering-review.md', markdown, { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, actualRuntime: report.actualRuntime.result,
  sourceBindings: report.sourceBindings.length, protectedArtifacts: 406,
  openFindings: report.unresolvedFindings.length, outputs: ['engineering-review.json', 'engineering-review.md'] }));
