const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const dir = 'docs/progress/evidence/native-review-lifecycle-2026-10-13/attempt-c';
const root = process.cwd();
const attempt = process.argv[2] || 'first';
assert.match(attempt, /^[a-z][a-z0-9-]{0,30}$/);
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const lf = (filename) => hash(fs.readFileSync(filename, 'utf8').replace(/\r\n?/g, '\n'));
const work = path.join(root, '.build', `nrl-runtime-${attempt}-${Date.now()}`);
fs.mkdirSync(work);
const own = [
  'docs/protocol-freeze/native-account-review-lifecycle.md',
  'packages/wallet-ui/src/accountReviewLifecycle.ts',
  'packages/wallet-ui/src/accountReviewNative.ts',
  'tests/wallet-account-review-lifecycle.test.cjs',
  'tests/native/wallet-account-review-lifecycle/runner.ts',
  'tests/native/wallet-account-review-lifecycle/index.js',
];
const config = [
  'packages/wallet-ui/src/accountIntent.ts',
  'packages/wallet-ui/src/authorization.ts',
  'packages/wallet-ui/src/accountReview.ts',
  'packages/wallet-ui/src/index.ts',
  'tsconfig.shared.json',
  'tsconfig.json',
  'package.json',
  'package-lock.json',
  'superfast-wallet/babel.config.js',
  'tests/vectors/transactions/account-wire-v0.1.json',
];
const sourceSnapshotDir = `${dir}/validation-${attempt}-source`;
fs.mkdirSync(sourceSnapshotDir);
const r = {
  format: 'superfast.f8.native-review-lifecycle-validation.v1',
  startedAt: new Date().toISOString(),
  attempt,
  result: 'failed',
  scope: 'Only the new native lifecycle declaration consumer, fixed RN factory, and its Node tests; existing codec/review/authorization/crypto suites are not replayed. No Android execution, trusted chain state, signature, ledger, submission, or funds authorization.',
  commands: [],
  newSourcePaths: own,
  configurationPaths: config,
  helper: { path: '.build/nrl-run-c.cjs', rawSha256: hash(fs.readFileSync(__filename)) },
  work,
  sourceBindings: [...own, ...config].map((filename, index) => {
    const source = fs.readFileSync(filename);
    const snapshot = `${sourceSnapshotDir}/${String(index).padStart(2, '0')}-${path.basename(filename)}`;
    fs.writeFileSync(snapshot, source, { flag: 'wx' });
    return { path: filename, sha256LF: lf(filename), rawSha256: hash(source), bytes: source.length, snapshot };
  }),
};
function run(id, cmd, args, extraEnv = {}) {
  const startedAt = new Date().toISOString();
  const p = spawnSync(cmd, args, {
    cwd: root,
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
    encoding: null,
    timeout: 90000,
    maxBuffer: 5000000,
  });
  const command = {
    id,
    command: [cmd, ...args],
    explicitEnvironment: extraEnv,
    startedAt,
    finishedAt: new Date().toISOString(),
    actualExitCode: p.status,
    signal: p.signal,
    error: p.error?.message ?? null,
  };
  for (const stream of ['stdout', 'stderr']) {
    const value = p[stream] ?? Buffer.alloc(0);
    const target = `${dir}/validation-${attempt}-${id}.${stream}.raw`;
    fs.writeFileSync(target, value, { flag: 'wx' });
    command[stream] = { path: target, rawSha256: hash(value), bytes: value.length };
  }
  r.commands.push(command);
  assert.equal(p.error, undefined, id);
  assert.equal(p.status, 0, id);
  return p.stdout.toString();
}
try {
  run('format-check', process.execPath, [
    'node_modules/prettier/bin/prettier.cjs', '--check', '--ignore-path', '.build/empty-prettier-ignore',
    ...own, 'packages/wallet-ui/src/index.ts', 'tsconfig.shared.json',
  ]);
  run('types-shared', process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.shared.json']);
  run('types-product', process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit']);
  run('types-native-runner', process.execPath, [
    'node_modules/typescript/bin/tsc', '--noEmit', '--target', 'ES2022', '--module', 'CommonJS',
    '--moduleResolution', 'Node', '--resolveJsonModule', '--esModuleInterop', '--strict',
    '--noUncheckedIndexedAccess', '--exactOptionalPropertyTypes', '--skipLibCheck',
    'tests/native/wallet-account-review-lifecycle/runner.ts',
  ]);
  const babel = require('@babel/core');
  r.babel = {
    version: babel.version,
    presetVersion: require('@react-native/babel-preset/package.json').version,
    startedAt: new Date().toISOString(),
    transformed: [],
  };
  for (const name of ['accountIntent', 'authorization', 'accountReview', 'accountReviewLifecycle', 'accountReviewNative']) {
    const filename = path.join(root, `packages/wallet-ui/src/${name}.ts`);
    const transformed = babel.transformFileSync(filename, {
      configFile: path.join(root, 'superfast-wallet/babel.config.js'),
      babelrc: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
      sourceMaps: true,
    });
    assert(transformed && transformed.code);
    const target = path.join(work, `${name}.js`);
    fs.writeFileSync(target, transformed.code + '\n', { flag: 'wx' });
    fs.writeFileSync(target + '.map', JSON.stringify(transformed.map), { flag: 'wx' });
    r.babel.transformed.push({
      source: path.relative(root, filename).replaceAll('\\', '/'),
      output: target,
      rawSha256: hash(fs.readFileSync(target)),
      bytes: fs.statSync(target).size,
      sourceMapRawSha256: hash(fs.readFileSync(target + '.map')),
    });
  }
  r.babel.finishedAt = new Date().toISOString();
  const output = run('rn-babel-consumer', process.execPath, ['--test', '--test-reporter=tap', 'tests/wallet-account-review-lifecycle.test.cjs'], {
    SUPERFAST_ACCOUNT_LIFECYCLE_MODULE: path.join(work, 'accountReviewLifecycle.js'),
    SUPERFAST_AUTHORIZATION_MODULE: path.join(work, 'authorization.js'),
    SUPERFAST_ACCOUNT_NATIVE_MODULE: path.join(work, 'accountReviewNative.js'),
  });
  const extract = (name) => {
    const match = output.match(new RegExp('^# ' + name + ' ([0-9]+)$', 'm'));
    assert(match, name);
    return Number(match[1]);
  };
  r.tests = Object.fromEntries(['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map((name) => [name, extract(name)]));
  assert(r.tests.tests > 0);
  assert.equal(r.tests.pass, r.tests.tests);
  assert.equal(r.tests.fail + r.tests.cancelled + r.tests.skipped + r.tests.todo, 0);
  r.runtime = {
    version: process.version,
    executable: process.execPath,
    bytes: fs.statSync(process.execPath).size,
    rawSha256: hash(fs.readFileSync(process.execPath)),
    platform: process.platform,
    arch: process.arch,
  };
  r.loadedNodeFiles = Object.keys(require.cache)
    .filter((filename) => fs.existsSync(filename) && fs.statSync(filename).isFile())
    .map((filename) => ({ path: filename, bytes: fs.statSync(filename).size, rawSha256: hash(fs.readFileSync(filename)) }));
  r.sourceStable = r.sourceBindings.every((binding) => lf(binding.path) === binding.sha256LF);
  assert(r.sourceStable, 'source changed during formal validation');
  r.result = 'passed';
  r.actualExitCode = 0;
} catch (failure) {
  r.actualExitCode = 1;
  r.error = failure.stack;
  r.sourceStable = r.sourceBindings.every((binding) => lf(binding.path) === binding.sha256LF);
}
r.finishedAt = new Date().toISOString();
const reportPath = `${dir}/${r.result === 'passed' ? 'final' : attempt}-validation.json`;
fs.writeFileSync(reportPath, JSON.stringify(r, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ reportPath, result: r.result, commands: r.commands.length, tests: r.tests, bindings: r.sourceBindings.length, sourceStable: r.sourceStable, error: r.error ?? null }));
process.exitCode = r.actualExitCode;
