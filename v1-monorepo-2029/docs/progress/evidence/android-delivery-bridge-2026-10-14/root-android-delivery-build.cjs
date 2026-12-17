const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), cp = require('node:child_process'), assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-delivery-bridge-2026-10-14';
const reportPath = dir + '/build-continuation-first.json';
assert(!fs.existsSync(reportPath));
const json = p => JSON.parse(fs.readFileSync(p));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const binding = p => { const b = fs.readFileSync(p); return { path: p, bytes: b.length, rawSha256: sha(b) }; };
const first = json(dir + '/validation-first.json'), correction = json(dir + '/consumer-association-correction.json'), start = json(dir + '/start.json');
assert.equal(first.result, 'failed'); assert.equal(first.commands.length, 4); assert(first.commands.every(c => c.actualExitCode === 0));
assert.equal(correction.counts.passed, 45); assert.equal(correction.counts.failed, 0); assert.equal(correction.newRuntimeCalls, 0);
assert.deepEqual(first.sourceBindingsBefore.map(b => binding(b.path)), first.sourceBindingsBefore);
const tools = first.toolsAndOldCoreBefore.map(b => b.path);
assert.deepEqual(tools.map(binding), first.toolsAndOldCoreBefore);
for (const b of start.protectedArtifacts) assert.equal(binding(b.path).rawSha256, b.rawSha256);
const r = {
  id: start.id, startedAtUtc: new Date().toISOString(), result: 'running',
  originalPartialValidation: binding(dir + '/validation-first.json'),
  originalRootAuditResult: 'failed', savedConsumerAssociation: binding(dir + '/consumer-association-correction.json'),
  inheritedPassedCommands: first.commands, actualScriptedConsumerCounts: correction.counts,
  sourceBindingsBefore: first.sourceBindingsBefore.map(b => binding(b.path)), toolsAndOldCoreBefore: tools.map(binding),
  beforeMeaning: 'Continuation-time observations match original first-run before bindings. Four previously passed checks are inherited, never executed again. This runner performs only the still-unrun affected product builds and package verification.',
  outputDirectory: first.outputDirectory, commands: [], apks: [],
  old388ArtifactsRawPreservedBefore: true, oldSuitesExecuted: false,
  actualRnRuntimeExecuted: false, emulatorOperated: false, physicalDeviceOperated: false,
  nativeFinancialRevalidationImplemented: false, signingAuthorized: false,
  completeWallet: false, fundsAuthorized: false, professionalApproval: false,
  remoteCIExecuted: false, newConsumerReplayed: false
};
fs.copyFileSync('.build/android-delivery-build.cjs', dir + '/build-continuation-driver-before.snapshot', fs.constants.COPYFILE_EXCL);
const save = () => fs.writeFileSync(reportPath, JSON.stringify(r, null, 2) + '\n');
function run(id, command, args, timeout) {
  save(); const startedAtUtc = new Date().toISOString();
  const v = cp.spawnSync(command, args, { windowsHide: true, timeout, maxBuffer: 20 * 1024 * 1024 });
  const row = { id, command, args, startedAtUtc, completedAtUtc: new Date().toISOString(), actualExitCode: v.status, error: v.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) {
    const p = dir + `/build-${id}.${k}.raw`, b = v[k] ?? Buffer.alloc(0);
    fs.writeFileSync(p, b, { flag: 'wx' }); row[k] = binding(p);
  }
  r.commands.push(row); save(); console.log(JSON.stringify({ id, actualExitCode: v.status, error: row.error }));
  if (v.status !== 0) console.log((v.stdout ?? Buffer.alloc(0)).toString().slice(-3000) + (v.stderr ?? Buffer.alloc(0)).toString().slice(-1500));
  assert(!v.error, id); assert.equal(v.status, 0, id); return (v.stdout ?? Buffer.alloc(0)).toString();
}
try {
  for (const product of ['wallet', 'admin']) {
    run(product + '-gradle', 'pwsh.exe', ['-NoProfile', '-File', '.build/android-delivery-gradle.ps1', '-Product', product], 600000);
    const currentApk = path.resolve(`superfast-${product}/android/app/build/outputs/apk/preview/app-preview.apk`);
    const apkPath = path.join(r.outputDirectory, `superfast-${product}-0.0.1-preview-x86_64-journal.apk`);
    fs.copyFileSync(currentApk, apkPath, fs.constants.COPYFILE_EXCL);
    const verified = JSON.parse(run(product + '-package', 'pwsh.exe', ['-NoProfile', '-File', '.build/android-delivery-verify.ps1', '-Product', product, '-Apk', apkPath], 120000));
    assert.equal(verified.result, 'passed');
    const bundlePath = path.resolve(`superfast-${product}/android/app/build/generated/assets/react/preview/index.android.bundle`);
    assert.equal(binding(bundlePath).rawSha256, verified.embeddedBundleSha256);
    r.apks.push({ product, apk: binding(apkPath), packageVerification: verified, bundle: binding(bundlePath), installation: 'not_run', actualRnRuntime: 'not_run' }); save();
  }
  r.sourceBindingsAfter = r.sourceBindingsBefore.map(b => binding(b.path)); assert.deepEqual(r.sourceBindingsAfter, r.sourceBindingsBefore);
  r.toolsAndOldCoreAfter = tools.map(binding); assert.deepEqual(r.toolsAndOldCoreAfter, r.toolsAndOldCoreBefore);
  for (const b of start.protectedArtifacts) assert.equal(binding(b.path).rawSha256, b.rawSha256);
  r.allOld388RawPreservedAfter = true; r.result = 'passed_scoped_transport_and_affected_product_builds';
} catch (e) { r.result = 'failed'; r.failure = e.stack; }
r.completedAtUtc = new Date().toISOString(); save();
console.log(JSON.stringify({ result: r.result, newBuildCommands: r.commands.length, inheritedPassedCommands: first.commands.length, scriptedCounts: r.actualScriptedConsumerCounts, apks: r.apks.map(p => ({ product: p.product, ...p.apk })), failure: r.failure ?? null }));
process.exitCode = r.result.startsWith('passed_') ? 0 : 1;
