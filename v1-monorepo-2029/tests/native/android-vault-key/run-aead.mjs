import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const options = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  if (
    !['--out', '--android-sdk', '--device', '--mode'].includes(process.argv[i]) ||
    !process.argv[i + 1]
  ) {
    throw new Error(
      'Expected --out directory [--android-sdk directory --device serial --mode all|capability]',
    );
  }
  if (options.has(process.argv[i])) throw new Error('Duplicate argument');
  options.set(process.argv[i], process.argv[i + 1]);
}
if (!options.has('--out')) throw new Error('--out required; use a fresh output directory');
const mode = options.get('--mode') ?? 'all';
if (!['all', 'capability'].includes(mode)) throw new Error('Unknown mode');
if (mode === 'capability' && (!options.has('--android-sdk') || !options.has('--device'))) {
  throw new Error('Capability-only continuation requires an explicit SDK and device');
}
const output = resolve(options.get('--out'));
const javaHome = process.env.JAVA_HOME;
if (!javaHome) throw new Error('JAVA_HOME required; no toolchain installation');
const suffix = process.platform === 'win32' ? '.exe' : '';
const java = join(javaHome, `bin/java${suffix}`);
const javac = join(javaHome, `bin/javac${suffix}`);
const classes = join(output, 'classes');
const fixtures = join(output, 'fixtures');
mkdirSync(dirname(output), { recursive: true });
mkdirSync(output, { recursive: false });
mkdirSync(classes);
const report = {
  format: 'superfast.vault-aead-run.v1',
  startedAt: new Date().toISOString(),
  commands: [],
  sources: [],
  result: 'failed',
  appUidVerified: false,
  deviceAuthenticationVerified: false,
  fundsAuthorized: false,
};
const productionDir = 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody';
const testDir = 'tests/native/android-vault-key';
for (const path of [
  `${productionDir}/AndroidVaultKeys.java`,
  `${productionDir}/VaultAeadOperation.java`,
  `${productionDir}/AndroidVaultAead.java`,
  `${testDir}/VaultAeadPublicTest.java`,
  `${testDir}/WalletCustodyInstrumentation.java`,
  `${testDir}/generate-aead-fixtures.mjs`,
  `${testDir}/run-aead.mjs`,
]) {
  const bytes = readFileSync(join(root, path));
  report.sources.push({ path, sha256: createHash('sha256').update(bytes).digest('hex') });
}
function run(command, args) {
  const actual = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const record = {
    command,
    args,
    status: actual.status,
    stdout: actual.stdout ?? '',
    stderr: actual.stderr ?? '',
    errorCode: actual.error?.code ?? null,
  };
  report.commands.push(record);
  writeFileSync(join(output, 'run.json'), JSON.stringify(report, null, 2) + '\n');
  if (actual.error || actual.status !== 0) throw new Error(`Command failed: ${basename(command)}`);
  return record.stdout;
}
function resultFrom(stdout) {
  const marker = 'SUPERFAST_VAULT_AEAD_RESULT:';
  const line = stdout.split(/\r?\n/u).find((value) => value.startsWith(marker));
  if (!line) throw new Error('Missing complete AEAD result');
  const result = JSON.parse(line.slice(marker.length));
  if (
    result.passedGroups !== 14 ||
    result.assertions < 7600 ||
    !result.softwareCipherOnly ||
    result.deviceAuthenticationVerified ||
    result.fundsAuthorized
  ) {
    throw new Error('Incomplete AEAD result');
  }
  return result;
}
try {
  run(process.execPath, [`${testDir}/generate-aead-fixtures.mjs`, fixtures]);
  run(javac, [
    '-Xlint:all',
    '-Werror',
    '--release',
    '17',
    '-d',
    classes,
    `${productionDir}/VaultAeadOperation.java`,
    `${testDir}/VaultAeadPublicTest.java`,
  ]);
  if (mode === 'all') {
    report.jdk = resultFrom(
      run(java, ['-cp', classes, 'com.superfast.walletcustody.VaultAeadPublicTest', fixtures]),
    );
  } else {
    report.publicAeadChecks = 'not_run_capability_only';
  }
  if (options.has('--android-sdk')) {
    const sdk = resolve(options.get('--android-sdk'));
    const androidJar = join(sdk, 'platforms/android-36/android.jar');
    run(javac, [
      '-Xlint:all',
      '-Werror',
      '--release',
      '17',
      '-cp',
      `${androidJar}${process.platform === 'win32' ? ';' : ':'}${classes}`,
      '-d',
      classes,
      `${productionDir}/AndroidVaultKeys.java`,
      `${productionDir}/AndroidVaultAead.java`,
      `${testDir}/WalletCustodyInstrumentation.java`,
    ]);
    const classFiles = readdirSync(classes, { recursive: true })
      .filter((name) => name.endsWith('.class'))
      .map((name) => join(classes, name));
    run(java, [
      '-cp',
      join(sdk, 'build-tools/36.0.0/lib/d8.jar'),
      'com.android.tools.r8.D8',
      '--lib',
      androidJar,
      '--min-api',
      '30',
      '--output',
      output,
      ...classFiles,
    ]);
    const jarPath = join(output, 'public-tests.jar');
    run(join(javaHome, `bin/jar${suffix}`), [
      '--create',
      '--file',
      jarPath,
      '-C',
      output,
      'classes.dex',
    ]);
    if (options.has('--device')) {
      const device = options.get('--device');
      if (!/^[a-zA-Z0-9_-]+$/u.test(device)) throw new Error('Invalid explicit serial');
      const adb = join(sdk, `platform-tools/adb${suffix}`);
      const deviceRun = (args) => run(adb, ['-s', device, ...args]);
      if (deviceRun(['get-state']).trim() !== 'device') throw new Error('Device not online');
      const digest = createHash('sha256').update(readFileSync(jarPath)).digest('hex');
      const remote = `/data/local/tmp/superfast-vault-aead-${digest.slice(0, 16)}`;
      deviceRun(['shell', 'mkdir', '-p', remote]);
      deviceRun(['push', jarPath, `${remote}/public-tests.jar`]);
      const remoteHash = deviceRun(['shell', 'sha256sum', `${remote}/public-tests.jar`]);
      if (!remoteHash.startsWith(`${digest} `)) throw new Error('Device DEX hash mismatch');
      deviceRun(['push', fixtures, remote]);
      report.shellCapability = deviceRun([
        'shell',
        'env',
        `CLASSPATH=${remote}/public-tests.jar`,
        'app_process',
        '/',
        'com.superfast.walletcustody.WalletCustodyInstrumentation',
      ]);
      if (mode === 'all') {
        report.android = resultFrom(
          deviceRun([
            'shell',
            'env',
            `CLASSPATH=${remote}/public-tests.jar`,
            'app_process',
            '/',
            'com.superfast.walletcustody.VaultAeadPublicTest',
            `${remote}/fixtures`,
          ]),
        );
      }
      report.device = device;
      report.deviceJarSha256 = digest;
      report.remoteDirectory = remote;
    }
  } else if (options.has('--device')) {
    throw new Error('--device requires --android-sdk');
  }
  report.result = 'passed_scoped';
} finally {
  report.finishedAt = new Date().toISOString();
  writeFileSync(join(output, 'run.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(
  JSON.stringify({
    result: report.result,
    jdk: report.jdk,
    android: report.android,
    shellCapability: report.shellCapability,
    report: join(output, 'run.json'),
  }),
);
