import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';

// Explicit existing SDK only. This builds a public test package, never products.
const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  if (
    !['--sdk', '--java-home', '--out', '--debug-keystore'].includes(process.argv[i]) ||
    !process.argv[i + 1] ||
    args.has(process.argv[i])
  )
    throw new Error('BUILD_ARGUMENT');
  args.set(process.argv[i], path.resolve(process.argv[i + 1]));
}
if (args.size !== 4) throw new Error('BUILD_ARGUMENT');
const root = path.resolve(import.meta.dirname, '../../..');
const sdk = args.get('--sdk'),
  javaHome = args.get('--java-home'),
  out = args.get('--out'),
  keystore = args.get('--debug-keystore');
if (fs.existsSync(out)) throw new Error('BUILD_OUTPUT_EXISTS');
const suffix = process.platform === 'win32' ? '.exe' : '';
const jdk = (name) => path.join(javaHome, 'bin', name + suffix);
const bt = path.join(sdk, 'build-tools', '36.0.0');
const ndk = path.join(sdk, 'ndk', '27.1.12297006');
const cmakeRoot = path.join(sdk, 'cmake', '3.22.1', 'bin');
const cmake = path.join(cmakeRoot, 'cmake' + suffix),
  ninja = path.join(cmakeRoot, 'ninja' + suffix);
const tool = (name) => path.join(bt, name + suffix);
const androidJar = path.join(sdk, 'platforms', 'android-36', 'android.jar');
for (const f of [
  jdk('javac'),
  jdk('java'),
  jdk('jar'),
  tool('aapt2'),
  tool('zipalign'),
  cmake,
  ninja,
  androidJar,
  keystore,
  path.join(bt, 'lib', 'd8.jar'),
  path.join(bt, 'lib', 'apksigner.jar'),
  path.join(ndk, 'build', 'cmake', 'android.toolchain.cmake'),
])
  if (!fs.existsSync(f)) throw new Error('BUILD_TOOL_MISSING');
fs.mkdirSync(out, { recursive: false });
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const report = {
  format: 'superfast.f8.android-journal-host-build.v1',
  result: 'running',
  startedAtUtc: new Date().toISOString(),
  commands: [],
  binaries: [],
  runtimeExecuted: false,
  oldSuitesExecuted: false,
  productionEntryConnected: false,
  fundsAuthorized: false,
};
const save = () =>
  fs.writeFileSync(path.join(out, 'build.json'), JSON.stringify(report, null, 2) + '\n');
function run(id, command, argv) {
  const began = new Date().toISOString(),
    r = spawnSync(command, argv, {
      cwd: root,
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 16 * 1024 * 1024,
    });
  const row = {
    id,
    command,
    args: argv,
    startedAtUtc: began,
    completedAtUtc: new Date().toISOString(),
    actualExitCode: r.status,
    error: r.error?.code ?? null,
  };
  for (const stream of ['stdout', 'stderr']) {
    const b = r[stream] ?? Buffer.alloc(0),
      p = path.join(out, id + '.' + stream + '.raw');
    fs.writeFileSync(p, b, { flag: 'wx' });
    row[stream] = { path: p, bytes: b.length, rawSha256: sha(b) };
  }
  report.commands.push(row);
  save();
  process.stdout.write(JSON.stringify({ id, exit: r.status }) + '\n');
  if (r.error || r.status !== 0) throw new Error('BUILD_COMMAND_' + id);
  return r.stdout.toString();
}
try {
  run('javac-version', jdk('javac'), ['-version']);
  for (const abi of ['x86_64', 'arm64-v8a']) {
    const build = path.join(out, abi);
    run('configure-' + abi, cmake, [
      '-S',
      path.join(root, 'native/wallet-task-journal/android'),
      '-B',
      build,
      '-G',
      'Ninja',
      '-DCMAKE_MAKE_PROGRAM=' + ninja,
      '-DCMAKE_TOOLCHAIN_FILE=' + path.join(ndk, 'build/cmake/android.toolchain.cmake'),
      '-DANDROID_ABI=' + abi,
      '-DANDROID_PLATFORM=android-24',
      '-DCMAKE_BUILD_TYPE=Release',
      '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON',
    ]);
    run('build-' + abi, cmake, ['--build', build, '--parallel', '4']);
    run('dependencies-' + abi, ninja, ['-C', build, '-t', 'deps']);
    const names = fs.readdirSync(build).filter((f) => /^lib.*\.so$/.test(f));
    if (names.length !== 1) throw new Error('BUILD_LIBRARY');
    const file = path.join(build, names[0]),
      b = fs.readFileSync(file);
    if (
      b.subarray(0, 6).toString('hex') !== '7f454c460201' ||
      b.readUInt16LE(18) !== (abi === 'x86_64' ? 62 : 183)
    )
      throw new Error('BUILD_ELF');
    const packaged = path.join(out, 'archive/lib', abi);
    fs.mkdirSync(packaged, { recursive: true });
    fs.copyFileSync(file, path.join(packaged, names[0]), fs.constants.COPYFILE_EXCL);
    run(
      'readelf-' + abi,
      path.join(
        ndk,
        'toolchains/llvm/prebuilt',
        process.platform === 'win32' ? 'windows-x86_64' : 'linux-x86_64',
        'bin/llvm-readelf' + suffix,
      ),
      ['-h', '-l', '-d', '--dyn-syms', file],
    );
    report.binaries.push({ abi, file, bytes: b.length, rawSha256: sha(b), runtime: 'not_run' });
    save();
  }
  const classes = path.join(out, 'classes'),
    dex = path.join(out, 'dex'),
    generated = path.join(out, 'generated');
  for (const p of [classes, dex, generated]) fs.mkdirSync(p);
  const compiledRes = path.join(out, 'res');
  fs.mkdirSync(compiledRes);
  const stagedXml = path.join(out, 'source-res/xml');
  fs.mkdirSync(stagedXml, { recursive: true });
  fs.copyFileSync(
    path.join(root, 'tests/native/task-journal-jni/backup_rules.xml'),
    path.join(stagedXml, 'backup_rules.xml'),
    fs.constants.COPYFILE_EXCL,
  );
  run('resources', tool('aapt2'), [
    'compile',
    path.join(stagedXml, 'backup_rules.xml'),
    '-o',
    compiledRes,
  ]);
  const unsigned = path.join(out, 'unsigned.apk');
  run('manifest-link', tool('aapt2'), [
    'link',
    '-o',
    unsigned,
    '-I',
    androidJar,
    '--manifest',
    path.join(root, 'tests/native/task-journal-jni/AndroidManifest.xml'),
    '--min-sdk-version',
    '24',
    '--target-sdk-version',
    '36',
    '--java',
    generated,
    '--debug-mode',
    ...fs
      .readdirSync(compiledRes)
      .filter((f) => f.endsWith('.flat'))
      .map((f) => path.join(compiledRes, f)),
  ]);
  const host = path.join(
    root,
    'native/wallet-task-journal/android/src/main/java/com/superfast/taskjournal/NativeTaskJournal.java',
  );
  run('javac', jdk('javac'), [
    '-source',
    '17',
    '-target',
    '17',
    '-encoding',
    'UTF-8',
    '-classpath',
    androidJar,
    '-d',
    classes,
    host,
    path.join(root, 'tests/native/task-journal-jni/ProbeReceiver.java'),
  ]);
  const classJar = path.join(out, 'classes.jar');
  run('classes-jar', jdk('jar'), ['cf', classJar, '-C', classes, '.']);
  run('d8', jdk('java'), [
    '-cp',
    path.join(bt, 'lib/d8.jar'),
    'com.android.tools.r8.D8',
    '--min-api',
    '24',
    '--lib',
    androidJar,
    '--output',
    dex,
    classJar,
  ]);
  run('archive-update', jdk('jar'), [
    'uf',
    unsigned,
    '-C',
    dex,
    'classes.dex',
    '-C',
    path.join(out, 'archive'),
    'lib',
  ]);
  const aligned = path.join(out, 'aligned.apk');
  run('zipalign', tool('zipalign'), ['-p', '-f', '4', unsigned, aligned]);
  const apk = path.join(out, 'task-journal-host-public-test.apk');
  run('sign-test', jdk('java'), [
    '-jar',
    path.join(bt, 'lib/apksigner.jar'),
    'sign',
    '--ks',
    keystore,
    '--ks-pass',
    'pass:android',
    '--key-pass',
    'pass:android',
    '--out',
    apk,
    aligned,
  ]);
  run('verify-test-signature', jdk('java'), [
    '-jar',
    path.join(bt, 'lib/apksigner.jar'),
    'verify',
    '--verbose',
    apk,
  ]);
  run('packaged-metadata', tool('aapt2'), ['dump', 'badging', apk]);
  run('packaged-entries', jdk('jar'), ['tf', apk]);
  const b = fs.readFileSync(apk);
  report.apk = {
    path: apk,
    bytes: b.length,
    rawSha256: sha(b),
    meaning: 'Public isolated no-Activity test APK, not a wallet product or release',
  };
  report.result = 'passed_build_only';
} catch (error) {
  report.result = 'failed';
  report.failure = error.message;
  process.exitCode = 1;
}
report.finishedAtUtc = new Date().toISOString();
save();
process.stdout.write(
  JSON.stringify({ result: report.result, apk: report.apk, failure: report.failure }) + '\n',
);
