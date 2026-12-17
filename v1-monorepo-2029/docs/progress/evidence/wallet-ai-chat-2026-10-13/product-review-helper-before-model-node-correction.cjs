// Read-only saved artifacts/data association, never builds/tests/ADB or package-check commands.
const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/wallet-ai-chat-2026-10-13';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const bind = (path) => {
  const bytes = fs.readFileSync(path);
  return { path, bytes: bytes.length, rawSha256: sha(bytes) };
};
const json = (name) => JSON.parse(fs.readFileSync(`${dir}/${name}`));
const packet = json('product-runtime-packet.json');
assert.equal(packet.result, 'passed_for_listed_flows');
assert.equal(packet.serial, 'emulator-5554');
assert.equal(packet.credentialsInEvidence, false);
const sourceReview = json('source-review-ui-revision.json');
for (const source of sourceReview.bindings) assert.equal(bind(source.path).rawSha256, source.rawSha256);
const checkedRaw = [];
function streams(record) {
  for (const command of record.commands) {
    assert.equal(command.actualExitCode, 0);
    for (const name of ['stdout', 'stderr']) {
      const value = bind(command[name].path);
      assert.equal(value.rawSha256, command[name].rawSha256);
      assert.equal(value.bytes, command[name].bytes);
      checkedRaw.push(value);
    }
  }
}
function zipAsset(bytes, name) {
  let end = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
    if (bytes.readUInt32LE(p) === 0x06054b50) { end = p; break; }
  }
  assert.ok(end >= 0);
  let cursor = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    assert.equal(bytes.readUInt32LE(cursor), 0x02014b50);
    const method = bytes.readUInt16LE(cursor + 10);
    const length = bytes.readUInt32LE(cursor + 20);
    const nameBytes = bytes.readUInt16LE(cursor + 28);
    const extraBytes = bytes.readUInt16LE(cursor + 30);
    const commentBytes = bytes.readUInt16LE(cursor + 32);
    const entryName = bytes.subarray(cursor + 46, cursor + 46 + nameBytes).toString('utf8');
    if (entryName === name) {
      const local = bytes.readUInt32LE(cursor + 42);
      assert.equal(bytes.readUInt32LE(local), 0x04034b50);
      const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      const compressed = bytes.subarray(start, start + length);
      assert.ok(method === 0 || method === 8);
      return method === 0 ? compressed : zlib.inflateRawSync(compressed);
    }
    cursor += 46 + nameBytes + extraBytes + commentBytes;
  }
  throw Error('expected saved APK asset not found');
}
const newAiSources = ['packages/wallet-ui/src/aiClient.ts', 'packages/wallet-ui/src/aiNative.ts', 'packages/wallet-ui/src/AiChatPanel.tsx', 'packages/wallet-ui/src/WalletHome.tsx'];
const products = [['wallet', 'wallet-d'], ['admin', 'admin-b']].map(([product, attempt]) => {
  const build = json(`${attempt}-build.json`), install = json(`${attempt}-install.json`);
  assert.equal(build.result, 'passed'); assert.equal(build.actualExitCode, 0); assert.equal(build.sourceStable, true);
  assert.equal(install.result, 'passed'); assert.equal(install.actualExitCode, 0);
  assert.equal(install.serial, packet.serial); assert.equal(install.device.abi, 'x86_64'); assert.equal(install.device.sdk, '36');
  streams(build); streams(install);
  const apk = bind(build.apk.path), installed = bind(install.installedApk.path);
  assert.equal(apk.rawSha256, build.apk.rawSha256); assert.equal(apk.bytes, build.apk.bytes);
  assert.equal(installed.rawSha256, apk.rawSha256); assert.equal(installed.bytes, apk.bytes);
  assert.equal(installed.rawSha256, install.installedApk.rawSha256);
  assert.equal(build.packageVerification.sha256, apk.rawSha256);
  assert.equal(build.packageVerification.applicationId, install.applicationId);
  for (const source of build.sourceBindings) {
    const text = fs.readFileSync(source.path, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(sha(Buffer.from(text)), source.sha256LF);
  }
  const embedded = zipAsset(fs.readFileSync(build.apk.path), 'assets/index.android.bundle');
  assert.equal(sha(embedded), build.packageVerification.embeddedBundleSha256);
  assert.equal(sha(embedded), build.bundle.rawSha256);
  assert.equal(embedded.length, build.packageVerification.bundledJavaScriptBytes);
  assert.equal(embedded.readUInt32LE(8), 98);
  const mapPath = `superfast-${product}/android/app/build/generated/sourcemaps/react/preview/index.android.bundle.map`;
  const mapBinding = bind(mapPath);
  assert.equal(mapBinding.rawSha256, build.packageVerification.sourceFreshness.sourceMapSha256);
  const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
  const embeddedAiSourceBindings = newAiSources.map((path) => {
    const indexes = map.sources.map((source, index) => source.replaceAll('\\', '/').endsWith(path) ? index : -1).filter((index) => index >= 0);
    assert.equal(indexes.length, 1);
    const mapped = map.sourcesContent[indexes[0]].replace(/\r\n/g, '\n');
    const current = fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    assert.equal(mapped, current);
    const expected = build.packageVerification.sourceFreshness.workspaceSources.find((source) => source.path === path);
    assert.equal(sha(Buffer.from(mapped)), expected.sha256);
    return { path, mappedSource: map.sources[indexes[0]], sha256LF: sha(Buffer.from(mapped)) };
  });
  return {
    product, attempt, build: bind(`${dir}/${attempt}-build.json`), install: bind(`${dir}/${attempt}-install.json`),
    applicationId: install.applicationId, actualBuildCommandCount: build.commands.length, actualInstallCommandCount: install.commands.length,
    allRecordedCommandExitsZero: true, apk, installedBase: installed, installedByteIdentity: true,
    installedPID: install.pid, device: install.device,
    hbc: { bytecodeVersion: 98, bytes: embedded.length, rawSha256: sha(embedded) }, sourceMap: mapBinding, embeddedAiSourceBindings,
    associationScope: 'Saved APK/installed-base file identity and embedded HBC/current composed-map source association only. No signer/manifest/package checker, build, ADB or functional test rerun.',
  };
});
const decode = (value) => value.replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, n) => String.fromCodePoint(n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function hierarchy(name) {
  const path = `${dir}/${name}`, text = fs.readFileSync(path, 'utf8');
  const nodes = [...text.matchAll(/<node\b[^>]*>/g)].map((match) => Object.fromEntries([...match[0].matchAll(/([a-z-]+)="([^"]*)"/g)].map((attribute) => [attribute[1], decode(attribute[2])])));
  assert.ok(nodes.length);
  const texts = nodes.map((node) => node.text).filter(Boolean);
  assert.ok(!texts.some((value) => /^sk-[A-Za-z0-9_-]{8,}/.test(value)), 'unexpected unmasked credential text');
  return { binding: bind(path), nodes, texts, text };
}
const visualAndXml = [['wallet', 'wallet-d'], ['admin', 'admin-b']].map(([product, attempt]) => {
  const observed = hierarchy(`${attempt}-real-chat.xml`);
  assert.ok(observed.nodes.some((node) => node.package === `com.superfast${product}.preview`));
  assert.ok(observed.texts.includes('AI · 生成文本'));
  assert.ok(observed.texts.some((text) => text.includes('gpt-6-luna') && text.includes('思考 低')));
  assert.ok(observed.texts.some((text) => text.includes('AI 已回复') && text.includes('gpt-6-luna')));
  assert.ok(observed.texts.some((text) => product === 'wallet' ? text.startsWith('Explain in Chinese why each wallet transfer') : text.startsWith('Explain in Chinese how an AI assistant')));
  assert.ok(observed.texts.some((text) => product === 'wallet' ? text.startsWith('每笔转账都应由你逐笔确认') : text.startsWith('AI 助手可以整理收款地址')));
  return {
    product, hierarchy: observed.binding, screen: bind(`${dir}/${attempt}-real-chat.png`), independentlyViewedScreen: true,
    actualSelectedModel: 'gpt-6-luna', actualEffortLabel: '低', userQuestionPresent: true, completeAssistantTextPresent: true,
    visibleChainResultOrFundsClaim: false,
    observationScope: 'Saved XML/PNG visibly contain actual user question and distinct generated Chinese reply under the configured model. Live server execution provenance is root actual interaction/probe metadata; reviewer did not repeat the request.',
  };
});
const restarted = hierarchy('wallet-d-restarted.xml');
assert.ok(restarted.texts.some((text) => text.includes('gpt-6-luna') && text.includes('思考 低')));
assert.ok(!restarted.texts.includes('AI · 生成文本'));
assert.equal(packet.wallet.coldRestart.beforePID, products[0].installedPID);
assert.notEqual(packet.wallet.coldRestart.beforePID, packet.wallet.coldRestart.afterPID);
const hidden = hierarchy('admin-b-node-workspace.xml');
assert.ok(!hidden.nodes.some((node) => node['resource-id'] === 'ai-chat-panel'));
const returned = hierarchy('admin-b-returned-wallet.xml');
assert.ok(returned.texts.some((text) => text.includes('gpt-6-luna') && text.includes('思考 低')));
assert.ok(!returned.texts.includes('AI · 生成文本'));
const cancelled = hierarchy('admin-b-cancel.xml'), cancelOutcome = json('admin-b-cancel-outcome.json');
assert.equal(cancelOutcome.result, 'passed');
assert.equal(cancelOutcome.assistantMessageAbsent, true);
assert.ok(cancelled.texts.some((text) => text.includes('已停止等待')));
assert.ok(!cancelled.texts.includes('AI · 生成文本'));
const selected = hierarchy('wallet-d-settings-selected.xml');
const modelNodes = selected.nodes.filter((node) => node['resource-id']?.startsWith('ai-model-'));
const selectedIds = [...new Set(modelNodes.map((node) => node['resource-id'].slice('ai-model-'.length)))];
assert.equal(selectedIds.length, 10);
const storage = json('native-private-file-inspection-unavailable.json');
assert.equal(storage.rootUnavailable, true); assert.equal(storage.ciphertextFileInspection, 'not_run');
const foregroundOriginal = json('final-foreground.json'), correction = json('final-foreground-android16-correction.json');
assert.equal(foregroundOriginal.foregroundConfirmed, false);
assert.equal(correction.foregroundConfirmed, true); assert.equal(correction.oldEvidencePreserved, true);
assert.equal(correction.pid, packet.wallet.coldRestart.afterPID);
assert.ok(correction.actualForegroundLines.some((line) => /topResumedActivity=.*com\.superfastwallet\.preview\/com\.superfastwallet\.MainActivity/.test(line)));
assert.ok(correction.actualForegroundLines.some((line) => /ResumedActivity:.*com\.superfastwallet\.preview\/com\.superfastwallet\.MainActivity/.test(line)));
const probe = json('api-corrected-probe.json');
assert.equal(probe.httpStatus, 200); assert.equal(probe.model, 'gpt-6-luna'); assert.equal(probe.effort, 'low'); assert.equal(probe.finishReason, 'stop');
const fourth = json('client-targeted-fourth.json');
assert.equal(fourth.tests.pass, 109);
for (const source of fourth.bindings) assert.equal(bind(source.path).rawSha256, source.rawSha256);
const evidenceNames = [
  'product-runtime-packet.json', 'source-review.json', 'source-review-ui-revision.json', 'ui-revision-validation.json', 'client-targeted-fourth.json',
  'api-start-and-first-probes.json', 'api-corrected-probe.json', 'admin-b-cancel-outcome.json', 'native-private-file-inspection-unavailable.json',
  'final-foreground.json', 'final-foreground-android16-correction.json', 'wallet-c-settings-open-failure.json', 'wallet-c-settings-failure-correction.json',
];
const report = {
  format: 'superfast.wallet-ai-chat.product-evidence-review.v1', reviewedAt: new Date().toISOString(), reviewer: '/root/native_review_lifecycle_review',
  status: 'passed_for_listed_flows', professionalApproval: false, unresolvedFindings: [],
  scope: 'One independent read-only saved material association for current wallet/admin Android product text-AI flows. No new suite, ADB, package-check command, build, authentication request or product operation.',
  currentSourceBindings: sourceReview.bindings, sourceBindingDigest: sourceReview.sha256LFBindingDigest,
  producerEvidence: evidenceNames.map((name) => bind(`${dir}/${name}`)), primaryEvidenceDocument: bind('docs/progress/evidence/wallet-ai-chat-2026-10-13.md'),
  products, rawCommandStreamsVerified: checkedRaw, visualAndXml,
  modelSettings: { hierarchy: selected.binding, actualModelCount: selectedIds.length, actualIds: selectedIds, boundRootDisabledNonTextCandidates: packet.wallet.nonTextCandidatesDisabled, scope: 'Saved model UI hierarchy and root actual service-list metadata; no provider capability inference for other choices.' },
  restart: { ...packet.wallet.coldRestart, hierarchy: restarted.binding, savedModelAndEffortVisible: true, oldAssistantLabelAbsent: true, scope: 'Before PID tied to install raw; after PID and restart action are root recorded metadata, corroborated by recovered config UI and final foreground correction. No private storage inspection or cryptographic hardware inference.' },
  workspace: { hiddenHierarchy: hidden.binding, returnedHierarchy: returned.binding, hiddenAiPanelAbsent: true, returnedConfigurationVisible: true, oldAssistantLabelAbsent: true },
  cancellation: { outcome: bind(`${dir}/admin-b-cancel-outcome.json`), hierarchy: cancelled.binding, fixedCancelStatusVisible: true, assistantLabelAbsent: true, rootReportedObservationWindowSeconds: 5, independentlyTimedWindow: false, providerSocketAbortInstrumented: false },
  finalForegroundCorrection: { original: bind(`${dir}/final-foreground.json`), correction: bind(`${dir}/final-foreground-android16-correction.json`), correctedWalletForeground: true, reportedPid: correction.pid, scope: 'Recorded Android16 topResumedActivity/ResumedActivity lines support corrected classification. Original mResumed-only false observation preserved; final raw dumpsys not separately re-executed.' },
  originalUiFailure: { original: bind(`${dir}/wallet-c-settings-open-failure.json`), correction: bind(`${dir}/wallet-c-settings-failure-correction.json`), preserved: true, correctedTouchCount: 2, modalBlurCause: 'source inference, not actual event-log proof' },
  current109ClientTests: { evidence: bind(`${dir}/client-targeted-fourth.json`), pass: 109, sameClientAndTestSource: true, rerun: false, nativeBoundaryCoverageInferred: false },
  rootActualRuntimePacketUnverified: packet.unverified,
  limitations: [
    'Only actual gpt-6-luna/low live text flows are established. Other model/effort pairs and provider capabilities remain unverified.',
    'Visible pending-request cancel and no assistant after root recorded 5s demonstrate the listed UI outcome; native/provider socket abort was not instrumented.',
    'Native host-pause socket-abort observation, manual notification blur, TLS/redirect/timeouts/response-limit scenarios, delete-settings runtime and private ciphertext inspection remain unverified. Storage private-file inspection was explicitly not run because selected adbd root is unavailable; cold config recovery is distinct evidence.',
    'Root interaction summaries for timing, taps, after-restart PID and foreground are operator-authored metadata with saved UI evidence, not a new independent device execution by this reviewer.',
    'Emulator Android16/API36 x86_64 only. No physical phone, ARM, iOS or hardware-backed Keystore acceptance.',
    'No wallet key creation/import/recovery/signing, account balances, transaction tools, funds execution, long-term chat/memory, whole M0/full protocol freeze or complete chain. No milestone completion or professional security approval is inferred.',
  ],
  credentialsCopiedOrExportedByReviewer: false, fullProtocolFrozen: false, walletFundsCapabilityValidated: false, fullChainComplete: false, milestoneAcceptance: false,
};
for (const source of sourceReview.bindings) assert.equal(bind(source.path).rawSha256, source.rawSha256);
for (const evidence of report.producerEvidence) assert.equal(bind(evidence.path).rawSha256, evidence.rawSha256);
fs.writeFileSync(`${dir}/product-evidence-review.json`, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: report.status, products: products.length, sourceBindings: sourceReview.bindings.length, rawStreams: checkedRaw.length, professionalApproval: false, newExecution: false }));
