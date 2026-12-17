const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const root = process.cwd();
const dir = 'docs/progress/evidence/native-review-lifecycle-2026-10-13/attempt-c';
const id = 'native-review-lifecycle-20261013-c';
const applicationId = 'com.superfastwallet.lifecyclediagnosticc';
const entryRelative = 'tests/native/wallet-account-review-lifecycle/index.js';
const generator = 'scripts/prepare-account-codec-diagnostic.mjs';
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const fact = (relative) => {
  const bytes = fs.readFileSync(relative);
  return { path: relative, bytes: bytes.length, rawSha256: hash(bytes) };
};
const args = [
  generator,
  '--id',
  id,
  '--sdk-dir',
  'F:/DependencyLibrary/AndroidSdk',
  '--java-home',
  'D:/SoftwareSpace/JAVA/java21/jdk21',
];
const report = {
  format: 'superfast.android.native-account-review-lifecycle-preparation-run.v1',
  startedAt: new Date().toISOString(),
  result: 'failed',
  command: [process.execPath, ...args],
  scope: 'Preparation of a fresh ignored standalone Android overlay only. No compiler, package manager, ADB, dependency installation, funds or product configuration mutation.',
  changes: [],
};

try {
  fs.mkdirSync(dir, { recursive: true });
  for (const filename of ['preparation.json', 'preparation-original.stdout.raw', 'preparation-original.stderr.raw']) {
    assert(!fs.existsSync(path.join(dir, filename)), `Existing evidence is preserved: ${filename}`);
  }
  assert(!fs.existsSync(path.join(root, '.build/native-codec-diagnostic', id)), 'Fresh overlay ID required');
  assert(fs.statSync(entryRelative).isFile(), 'New lifecycle entry missing');
  report.generatorBefore = fact(generator);
  report.productConfigurationsBefore = [
    'superfast-wallet/android/settings.gradle',
    'superfast-wallet/android/app/build.gradle',
    'superfast-wallet/android/gradle.properties',
    'superfast-wallet/babel.config.js',
    'package.json',
    'package-lock.json',
  ].map(fact);
  const p = spawnSync(process.execPath, args, {
    cwd: root,
    windowsHide: true,
    encoding: null,
    maxBuffer: 2_000_000,
    timeout: 60_000,
  });
  report.generatorRun = {
    actualExitCode: p.status,
    signal: p.signal,
    error: p.error?.message ?? null,
  };
  for (const stream of ['stdout', 'stderr']) {
    const bytes = p[stream] ?? Buffer.alloc(0);
    const target = `${dir}/preparation-original.${stream}.raw`;
    fs.writeFileSync(target, bytes, { flag: 'wx' });
    report.generatorRun[stream] = { path: target, bytes: bytes.length, rawSha256: hash(bytes) };
  }
  assert.equal(p.error, undefined, 'Original generator launch');
  assert.equal(p.status, 0, 'Original generator actual exit');
  const original = JSON.parse(p.stdout.toString('utf8'));
  assert.equal(original.applicationId, 'com.superfastwallet.codecdiagnostic');
  assert.equal(original.variant, 'codecDiagnostic');
  assert.equal(original.copied.length, 20, 'Original copied source binding count');
  assert.equal(original.output, path.join(root, '.build/native-codec-diagnostic', id));
  report.originalPreparation = fact(path.join(original.output, 'preparation.json'));
  const copiedBindings = [];
  for (const item of original.copied) {
    const source = fact(item.source);
    const copy = fact(path.join(original.output, item.path));
    assert.equal(source.rawSha256, item.sourceRawSha256, item.source);
    assert.equal(copy.rawSha256, item.rawSha256, item.path);
    assert.equal(source.rawSha256, copy.rawSha256, item.path);
    copiedBindings.push({ source, copy, equal: true });
  }
  report.originalCopiedSourceBindings = copiedBindings;

  function update(relative, replacements) {
    const filename = path.join(original.output, relative);
    const before = fs.readFileSync(filename);
    let after = before.toString('utf8');
    for (const [previous, next] of replacements) {
      assert(after.includes(previous), `Expected original overlay literal: ${previous}`);
      after = after.replaceAll(previous, next);
    }
    fs.writeFileSync(filename, after);
    report.changes.push({ path: filename, beforeRawSha256: hash(before), afterRawSha256: hash(fs.readFileSync(filename)) });
  }
  update('android/app/build.gradle', [
    ['com.superfastwallet.codecdiagnostic', applicationId],
    ['tests/native/wallet-account-codec', 'tests/native/wallet-account-review-lifecycle'],
    ['0.0.1-codec-diagnostic', '0.0.1-lifecycle-diagnostic'],
    ["        file('" + root.replaceAll('\\', '/') + "/tests/vectors/transactions/wallet-account-host-v0.1.json'),\n", ''],
  ]);
  update('android/app/src/main/res/values/strings.xml', [
    ['Account Codec Diagnostic', 'Account Review Lifecycle Diagnostic'],
  ]);
  update('android/settings.gradle', [
    ['SuperfastAccountCodecDiagnostic', 'SuperfastAccountReviewLifecycleDiagnostic'],
  ]);
  update('package.json', [
    ['@superfast/account-codec-diagnostic', '@superfast/account-review-lifecycle-diagnostic'],
  ]);
  const gradle = fs.readFileSync(path.join(original.output, 'android/app/build.gradle'), 'utf8');
  const manifest = fs.readFileSync(path.join(original.output, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const mainApplication = fs.readFileSync(path.join(original.output, 'android/app/src/main/java/com/superfastwallet/MainApplication.kt'), 'utf8');
  const properties = fs.readFileSync(path.join(original.output, 'android/gradle.properties'), 'utf8');
  assert(gradle.includes(entryRelative));
  assert(gradle.includes(`applicationId '${applicationId}'`));
  assert(gradle.includes("usesCleartextTraffic: 'false'"));
  assert(!manifest.includes('android.permission.INTERNET'));
  assert(manifest.includes('android:allowBackup="false"'));
  assert(mainApplication.includes('useDevSupport = false'));
  assert(properties.includes('android.builder.sdkDownload=false'));
  assert(properties.includes('org.gradle.java.installations.auto-download=false'));

  const effective = (items) => items.map((item) => ({
    ...item,
    originalRawSha256: item.rawSha256,
    ...fact(path.join(original.output, item.path)),
    path: item.path,
  }));
  const derivative = {
    ...original,
    format: 'superfast.android.native-account-review-lifecycle-preparation.v1',
    preparedAt: new Date().toISOString(),
    applicationId,
    entryFile: path.join(root, entryRelative),
    entry: fact(entryRelative),
    copied: effective(original.copied),
    modified: effective(original.modified),
    generated: effective(original.generated),
    originalPreparation: report.originalPreparation,
    originalGenerator: report.generatorBefore,
    changes: report.changes,
    originalCopiedSourceBindings: copiedBindings,
    diagnosticWorkspaceInputs: [
      'packages/wallet-ui',
      'tests/native/wallet-account-review-lifecycle',
      'tests/vectors/transactions/account-wire-v0.1.json',
      'package-lock.json',
    ],
    sourceConfigurationsUnchanged: true,
    scope: 'Fresh ignored derivative overlay for native account review lifecycle consumer only; original generator preparation retained. No build/install/native execution or product acceptance implied.',
  };
  for (const item of report.productConfigurationsBefore) {
    assert.equal(fact(item.path).rawSha256, item.rawSha256, item.path);
  }
  assert.equal(fact(generator).rawSha256, report.generatorBefore.rawSha256, generator);
  assert.equal(fact(report.originalPreparation.path).rawSha256, report.originalPreparation.rawSha256, 'Original preparation metadata preserved');
  for (const item of copiedBindings) {
    assert.equal(fact(item.copy.path).rawSha256, item.copy.rawSha256, item.copy.path);
  }
  const derivativePath = path.join(original.output, 'lifecycle-preparation.json');
  fs.writeFileSync(derivativePath, JSON.stringify(derivative, null, 2) + '\n', { flag: 'wx' });
  report.derivative = derivative;
  report.derivativeMetadata = fact(derivativePath);
  report.generatorUnchanged = true;
  report.productConfigurationsUnchanged = true;
  report.copiedSourceBindingsUnchanged = true;
  report.result = 'passed';
  report.actualExitCode = 0;
} catch (error) {
  report.actualExitCode = 1;
  report.error = error.stack;
}
report.finishedAt = new Date().toISOString();
fs.writeFileSync(`${dir}/preparation.json`, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ result: report.result, actualExitCode: report.actualExitCode, output: report.derivative?.output ?? null, preparation: report.derivativeMetadata?.path ?? null, copiedSourceBindings: report.originalCopiedSourceBindings?.length ?? 0, error: report.error ?? null }));
process.exitCode = report.actualExitCode;
