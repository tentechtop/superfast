const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), cp = require('node:child_process'), assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/android-delivery-bridge-2026-10-14';
const reportPath = dir + '/validation-first.json';
assert(!fs.existsSync(reportPath));
const json = p => JSON.parse(fs.readFileSync(p));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const binding = p => { const b = fs.readFileSync(p); return { path: p, bytes: b.length, rawSha256: sha(b) }; };
const sources = [
  'native/wallet-delivery/android/build.gradle',
  'native/wallet-delivery/android/src/main/AndroidManifest.xml',
  'native/wallet-delivery/android/src/main/java/com/superfast/delivery/SuperfastTaskJournalModule.java',
  'native/wallet-delivery/android/src/main/java/com/superfast/delivery/SuperfastTaskJournalPackage.java',
  'native/wallet-delivery/android/README.md',
  'packages/wallet-ui/src/deliveryJournalAndroid.ts',
  'docs/protocol-freeze/android-delivery-journal-bridge-candidate.md',
  'tests/wallet-delivery-android.test.cjs',
  'tests/native/task-journal-rn/README.md',
  '.github/workflows/android-delivery-bridge.yml',
  ...['wallet', 'admin'].flatMap(p => [`superfast-${p}/android/settings.gradle`, `superfast-${p}/android/app/build.gradle`, `superfast-${p}/android/app/src/main/java/com/superfast${p}/MainApplication.kt`]),
  'packages/wallet-ui/src/index.ts', 'tsconfig.shared.json'
];
assert.equal(sources.length, 18);
const start = json(dir + '/start.json');
for (const b of start.protectedArtifacts) assert.equal(binding(b.path).rawSha256, b.rawSha256, b.path);
const oldBuild = json('docs/progress/evidence/android-journal-host-2026-10-14/build-association-first.json');
const toolPaths = [process.execPath, 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe', ...oldBuild.toolAndCoreBindingsBefore.map(b => b.path)];
const outDir = path.resolve('.build/android-delivery-bridge-' + Date.now());
assert(!fs.existsSync(outDir)); fs.mkdirSync(outDir);
const r = {
  id: start.id, startedAtUtc: new Date().toISOString(), result: 'running',
  outputDirectory: outDir, sourceBindingsBefore: sources.map(binding),
  toolsAndOldCoreBefore: [...new Set(toolPaths)].map(binding),
  old388ArtifactsRawPreservedBefore: true, commands: [], apks: [],
  sourceMeaning: 'Root new source snapshots before affected build/test; old core and prior SDK bindings are observed again as build providers, not old behavior tests.',
  oldSuitesExecuted: false, actualRnRuntimeExecuted: false,
  nativeFinancialRevalidationImplemented: false, signingAuthorized: false,
  completeWallet: false, fundsAuthorized: false, professionalApproval: false,
  physicalDeviceOperated: false, emulatorOperated: false, remoteCIExecuted: false
};
for (let i = 0; i < sources.length; i++) fs.copyFileSync(sources[i], dir + `/source-${i}.snapshot`, fs.constants.COPYFILE_EXCL);
fs.copyFileSync('.build/android-delivery-validate.cjs', dir + '/driver-before.snapshot', fs.constants.COPYFILE_EXCL);
const save = () => fs.writeFileSync(reportPath, JSON.stringify(r, null, 2) + '\n');
function run(id, command, args, timeout = 90000) {
  save(); const startedAtUtc = new Date().toISOString();
  const v = cp.spawnSync(command, args, { windowsHide: true, timeout, maxBuffer: 20 * 1024 * 1024 });
  const row = { id, command, args, startedAtUtc, completedAtUtc: new Date().toISOString(), actualExitCode: v.status, error: v.error?.code ?? null };
  for (const k of ['stdout', 'stderr']) {
    const p = dir + `/validation-${id}.${k}.raw`, b = v[k] ?? Buffer.alloc(0);
    fs.writeFileSync(p, b, { flag: 'wx' }); row[k] = binding(p);
  }
  r.commands.push(row); save();
  console.log(JSON.stringify({ id, actualExitCode: v.status, error: row.error }));
  if (v.status !== 0) console.log((v.stdout ?? Buffer.alloc(0)).toString().slice(-2400) + (v.stderr ?? Buffer.alloc(0)).toString().slice(-800));
  assert(!v.error, id); assert.equal(v.status, 0, id); return (v.stdout ?? Buffer.alloc(0)).toString();
}
try {
  const fmt = ['packages/wallet-ui/src/deliveryJournalAndroid.ts', 'packages/wallet-ui/src/index.ts', 'tsconfig.shared.json', 'tests/wallet-delivery-android.test.cjs', 'tests/native/task-journal-rn/README.md', '.github/workflows/android-delivery-bridge.yml'];
  run('new-format', process.execPath, ['node_modules/prettier/bin/prettier.cjs', '--check', ...fmt]);
  run('transport-lint', process.execPath, ['node_modules/eslint/bin/eslint.js', 'packages/wallet-ui/src/deliveryJournalAndroid.ts']);
  run('typecheck', process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
  const tap = run('new-transport', process.execPath, ['--test', 'tests/wallet-delivery-android.test.cjs']);
  const pass = Number(tap.match(/^# pass (\d+)$/m)?.[1]), fail = Number(tap.match(/^# fail (\d+)$/m)?.[1]);
  assert(Number.isInteger(pass)); assert.equal(fail, 0);
  r.actualScriptedConsumerCounts = { passed: pass, failed: fail, meaning: 'New transport and old shared code as dependencies only; scripted RN module, no Java/JNI/runtime proof.' };
  for (const product of ['wallet', 'admin']) {
    run(product + '-gradle', 'pwsh.exe', ['-NoProfile', '-File', '.build/android-delivery-gradle.ps1', '-Product', product], 600000);
    const currentApk = path.resolve(`superfast-${product}/android/app/build/outputs/apk/preview/app-preview.apk`);
    const apkPath = path.join(outDir, `superfast-${product}-0.0.1-preview-x86_64-journal.apk`);
    fs.copyFileSync(currentApk, apkPath, fs.constants.COPYFILE_EXCL);
    const verified = JSON.parse(run(product + '-package', 'pwsh.exe', ['-NoProfile', '-File', '.build/android-delivery-verify.ps1', '-Product', product, '-Apk', apkPath], 120000));
    assert.equal(verified.result, 'passed');
    const bundlePath = path.resolve(`superfast-${product}/android/app/build/generated/assets/react/preview/index.android.bundle`);
    assert.equal(binding(bundlePath).rawSha256, verified.embeddedBundleSha256);
    r.apks.push({ product, apk: binding(apkPath), packageVerification: verified, bundle: binding(bundlePath), installation: 'not_run', actualRnRuntime: 'not_run' });
    save();
  }
  r.sourceBindingsAfter = sources.map(binding); assert.deepEqual(r.sourceBindingsAfter, r.sourceBindingsBefore);
  r.toolsAndOldCoreAfter = [...new Set(toolPaths)].map(binding); assert.deepEqual(r.toolsAndOldCoreAfter, r.toolsAndOldCoreBefore);
  for (const b of start.protectedArtifacts) assert.equal(binding(b.path).rawSha256, b.rawSha256, b.path);
  r.allOld388RawPreservedAfter = true; r.result = 'passed_scoped_transport_and_affected_product_builds';
} catch (e) {
  r.result = 'failed'; r.failure = e.stack;
}
r.completedAtUtc = new Date().toISOString(); save();
console.log(JSON.stringify({ result: r.result, commands: r.commands.length, scriptedCounts: r.actualScriptedConsumerCounts, apks: r.apks.map(p => ({ product: p.product, ...p.apk })), failure: r.failure ?? null }));
process.exitCode = r.result.startsWith('passed_') ? 0 : 1;
