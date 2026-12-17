const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/native-review-lifecycle-2026-10-13';
const read = p => JSON.parse(fs.readFileSync(p));
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
const lf = p => hash(fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n'));
const reportPaths = [
  `${dir}/final-validation.json`, `${dir}/native-build.json`, `${dir}/native-run.json`,
  `${dir}/attempt-b/final-validation.json`, `${dir}/attempt-b/native-build.json`, `${dir}/attempt-b/native-run.json`,
  `${dir}/attempt-c/final-validation.json`, `${dir}/attempt-c/native-build.json`, `${dir}/attempt-c/native-run.json`,
  `${dir}/attempt-c/continuation/native-run.json`,
];
const rawObservations = [];
for (const filename of reportPaths) {
  const report = read(filename);
  for (const command of report.commands) for (const key of ['stdout', 'stderr']) {
    const stream = command[key];
    const bytes = fs.readFileSync(stream.path);
    assert.equal(hash(bytes), stream.rawSha256, stream.path);
    assert.equal(bytes.length, stream.bytes, stream.path);
    rawObservations.push({ report: filename, id: command.id, stream: key, ...stream });
  }
}
const validation = read(`${dir}/attempt-c/final-validation.json`);
const build = read(`${dir}/attempt-c/native-build.json`);
const initial = read(`${dir}/attempt-c/native-run.json`);
const final = read(`${dir}/attempt-c/continuation/native-run.json`);
assert.equal(validation.result, 'passed');
assert.deepEqual(validation.tests, { tests: 65, pass: 65, fail: 0, cancelled: 0, skipped: 0, todo: 0 });
assert(validation.commands.every(c => c.actualExitCode === 0));
assert.equal(build.result, 'passed');
assert(build.commands.every(c => c.actualExitCode === 0));
assert.equal(final.result, 'passed');
assert.equal(initial.pid, final.pid);
assert.equal(final.pid, '5614');
assert.equal(final.nativeReport.result, 'passed');
assert.deepEqual(final.nativeReport.errors, []);
assert.equal(final.nativeReport.counts.assertions, 117);
assert.equal(final.nativeReport.counts.events, 13);
assert.equal(final.nativeReport.stages.length, 12);
assert(final.nativeReport.stages.every(s => s.result === 'passed'));
for (const c of [...initial.commands, ...final.commands]) assert((c.expectedExitCodes ?? [0]).includes(c.actualExitCode), c.id);
for (const binding of validation.sourceBindings) assert.equal(lf(binding.path), binding.sha256LF, binding.path);
for (const item of [build.apk, build.bundle, final.installedApk, ...build.generatedFiles]) {
  const bytes = fs.readFileSync(item.path);
  assert.equal(hash(bytes), item.rawSha256, item.path);
  assert.equal(bytes.length, item.bytes, item.path);
}
assert.equal(final.installedApk.rawSha256, build.apk.rawSha256);
for (const item of build.productConfigurationsBefore) assert.equal(hash(fs.readFileSync(item.path)), item.rawSha256);
const map = read(build.generatedFiles[0].path);
for (const source of build.packagedSources) {
  const matching = map.sources.map((p, i) => ({ p: p.replaceAll('\\', '/'), i })).filter(s => s.p === source.mapSource);
  assert.equal(matching.length, 1, source.path);
  const i = matching[0].i;
  assert.equal(map.sourcesContent[i].replace(/\r\n?/g, '\n'), fs.readFileSync(source.path, 'utf8').replace(/\r\n?/g, '\n'));
}
assert.deepEqual(require('metro-source-map').composeSourceMaps(build.generatedFiles.slice(0, 2).map(s => read(s.path))), read(build.generatedFiles[2].path));
const resultLogCommand = final.commands.find(c => c.id === final.resultLog.commandId);
const log = fs.readFileSync(resultLogCommand.stdout.path, 'utf8');
const resultLines = log.split(/\r?\n/).filter(l => l.includes(final.resultLog.marker));
assert(resultLines.length > 0);
for (const line of resultLines) {
  assert.equal(line.trim().split(/\s+/)[2], final.pid);
  assert.deepEqual(JSON.parse(line.slice(line.indexOf(final.resultLog.marker) + final.resultLog.marker.length)), final.nativeReport);
}
assert.deepEqual(read(`${dir}/attempt-c/continuation/native-result.json`), final.nativeReport);
const oldManifest = read('.build/nrl-old-manifest.json');
const manifest = read('docs/protocol-freeze/manifest.json');
const priorArtifacts = oldManifest.domains.flatMap(d => d.artifacts);
assert.equal(priorArtifacts.length, 222);
assert.deepEqual(manifest.domains.flatMap(d => d.artifacts), priorArtifacts);
for (const a of priorArtifacts) assert.equal(lf(a.path), a.sha256, a.path);
const sourceReview = read(`${dir}/source-review.json`);
const inheritedCoreReview = [];
for (const filename of ['packages/wallet-ui/src/accountReviewLifecycle.ts', 'packages/wallet-ui/src/accountReviewNative.ts']) {
  const binding = sourceReview.sourceBindings.find(s => s.path === filename);
  assert(binding);
  assert.equal(lf(filename), binding.sha256LF ?? binding.lfSha256 ?? binding.sha256, filename);
  inheritedCoreReview.push(binding);
}
const helpers = [];
const helperDir = `${dir}/attempt-c/helpers`;
fs.mkdirSync(helperDir, { recursive: true });
for (const name of ['nrl-prepare-c.cjs', 'nrl-run-c.cjs', 'nrl-build-c.cjs', 'nrl-native-c.cjs', 'nrl-gradle-c.ps1', 'nrl-native-continuation.cjs', 'nrl-device-continue.cjs', 'nrl-audit.cjs']) {
  const bytes = fs.readFileSync(`.build/${name}`);
  const target = `${helperDir}/${name}`;
  fs.writeFileSync(target, bytes, { flag: 'wx' });
  helpers.push({ path: target, rawSha256: hash(bytes), bytes: bytes.length });
}
const review = {
  format: 'superfast.f8.native-review-lifecycle-engineering-review.v1',
  reviewedAt: new Date().toISOString(), reviewer: '/root', result: 'passed',
  scope: 'Coordinator source/evidence association review of the finite read-only lifecycle batch. Prior cross-author core review reused only for identical core hashes; diagnostic revisions are self-reviewed and actually executed, not independently approved.',
  inheritedCoreReview: { report: `${dir}/source-review.json`, reviewer: sourceReview.reviewer, bindings: inheritedCoreReview },
  diagnosticIndependentReview: 'not_run', professionalApproval: false, productionAcceptance: false,
  sourceBindings: validation.sourceBindings, rawObservations, helpers,
  packagedSources: build.packagedSources, apk: build.apk, bundle: build.bundle, installedApk: final.installedApk,
  nativeReport: `${dir}/attempt-c/continuation/native-result.json`,
  nativeResultLog: final.resultLog, pid: final.pid, pidUnchangedAcrossContinuation: true,
  actualCommandCounts: { validation: validation.commands.length, build: build.commands.length, nativeInitial: initial.commands.length, nativeContinuation: final.commands.length },
  failuresPreserved: [
    { path: `${dir}/native-run.json`, cause: 'startup active revocation confused with TTL in diagnostic' },
    { path: `${dir}/attempt-b/native-run.json`, cause: 'deferred diagnostic observation confused batched active/focus order' },
    { path: `${dir}/attempt-c/native-run.json`, cause: 'host hierarchy observed SystemUI before collapse animation settled; same PID continuation completed' },
  ],
  verifiedProperties: [
    'All captured raw stdout/stderr byte counts and SHA256 match.',
    'Current 16 source bindings and seven packaged sources match their reports/maps.',
    'Composed map equals packager/compiler composition; installed APK equals built APK.',
    'Result marker belongs to the same PID and equals the independent saved native-result JSON.',
    'Core source hashes match prior cross-author review; latest harness requires explicit expired code.',
    'Actual screenshot inspected before target-package touch; final screenshot displays passed.',
    'Old 222 artifact metadata and current LF hashes unchanged; draft/native/professional scopes remain distinct.',
    'No production fixture, signer, simulation, commit or submission capability added.',
  ],
  screenshotObservations: ['before-dispose.png: visible diagnostic and dispose button', 'diagnostic-screen.png: final/passed'],
  nodeDeliveryObserved: fs.existsSync('docs/progress/collaboration/node-ledger/status.json'),
  unresolvedFindings: [],
};
fs.writeFileSync(`${dir}/engineering-review.json`, JSON.stringify(review, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ result: review.result, rawStreams: rawObservations.length, priorArtifacts: priorArtifacts.length, pid: final.pid, helpers: helpers.length, nodeDeliveryObserved: review.nodeDeliveryObserved }));
