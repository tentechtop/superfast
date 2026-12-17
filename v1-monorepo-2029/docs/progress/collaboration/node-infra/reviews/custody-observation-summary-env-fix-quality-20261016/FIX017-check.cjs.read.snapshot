const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// A normal check always owns a fresh output tree. Never writes historical evidence.
const root = path.resolve(__dirname, '../../..');
const declarationRoot = 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody';
const sourceNames = [
  'CustodyObservation.java',
  'CustodyObservationSummary.java',
  'CustodyObservationRequest.java',
  'CustodyObservationPanel.java',
  'AndroidVaultKeys.java',
  'AndroidVaultAead.java',
  'VaultAeadOperation.java',
];
const sources = sourceNames
  .map((name) => `${declarationRoot}/${name}`)
  .concat('tests/native/custody-observation-summary/ObservationSummaryPublicTest.java');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const relative = (file) => path.relative(root, file).split(path.sep).join('/');
let output;
const report = {
  schemaVersion: 1,
  scope: 'Clean current Java declarations and existing public packet/Summary/Request main only',
  platform: process.platform,
  nodeVersion: process.versions.node,
  commands: [],
  runtimeMain: 'com.superfast.walletcustody.ObservationSummaryPublicTest',
  panelAndroidJniAuthOrNativeExecuted: false,
  oldBuildOrEvidenceInputs: false,
};

function options() {
  const values = {};
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log('node check.cjs [--java-home JDK21_HOME] [--android-sdk SDK_HOME]');
    console.log(
      'Defaults: JAVA_HOME or real javac on PATH; ANDROID_HOME or ANDROID_SDK_ROOT. Requires API36.',
    );
    return null;
  }
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (
      !['--java-home', '--android-sdk'].includes(key) ||
      values[key] !== undefined ||
      !args[i + 1] ||
      args[i + 1].startsWith('--')
    ) {
      throw new Error('Expected unique --java-home/--android-sdk path arguments');
    }
    values[key] = args[i + 1];
  }
  return values;
}

function directory(value, name) {
  if (!value) throw new Error(`${name} is required`);
  const actual = fs.realpathSync(path.resolve(value));
  if (!fs.statSync(actual).isDirectory()) throw new Error(`${name} is not a directory`);
  return actual;
}
function executable(file) {
  const actual = fs.realpathSync(file);
  if (!fs.statSync(actual).isFile()) throw new Error('JDK executable is not a file');
  fs.accessSync(actual, fs.constants.X_OK);
  return actual;
}
function jdkHome(explicit) {
  if (explicit !== undefined) return directory(explicit, '--java-home');
  if (process.env.JAVA_HOME) return directory(process.env.JAVA_HOME, 'JAVA_HOME');
  const name = process.platform === 'win32' ? 'javac.exe' : 'javac';
  for (const item of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(item, name);
    if (fs.existsSync(candidate)) return path.dirname(path.dirname(executable(candidate)));
  }
  throw new Error('JDK21 missing: set JAVA_HOME or --java-home, or put real javac on PATH');
}
function save() {
  fs.writeFileSync(path.join(output, 'execution.json'), `${JSON.stringify(report, null, 2)}\n`);
}
function run(name, program, args) {
  const stdoutPath = path.join(output, `${name}.stdout.raw`);
  const stderrPath = path.join(output, `${name}.stderr.raw`);
  const stdout = fs.openSync(stdoutPath, 'wx'),
    stderr = fs.openSync(stderrPath, 'wx');
  let result;
  try {
    // Explicit classpaths/main and no inherited JVM injection options. Global env stays unchanged.
    const env = { ...process.env };
    const optionNames = new Set([
      'CLASSPATH',
      'JAVA_TOOL_OPTIONS',
      '_JAVA_OPTIONS',
      'JDK_JAVA_OPTIONS',
      'JDK_JAVAC_OPTIONS',
    ]);
    for (const key of Object.keys(env)) {
      const name = process.platform === 'win32' ? key.toUpperCase() : key;
      if (optionNames.has(name)) delete env[key];
    }
    result = spawnSync(program, args, {
      cwd: root,
      shell: false,
      windowsHide: true,
      env,
      stdio: ['ignore', stdout, stderr],
    });
  } finally {
    fs.closeSync(stdout);
    fs.closeSync(stderr);
  }
  report.commands.push({
    name,
    program,
    args,
    exitCode: result.status,
    signal: result.signal,
    spawnErrorCode: result.error?.code || null,
    stdout: { path: relative(stdoutPath), sha256: sha(stdoutPath) },
    stderr: { path: relative(stderrPath), sha256: sha(stderrPath) },
  });
  save();
  if (result.error || result.status !== 0) {
    process.exitCode =
      Number.isInteger(result.status) && result.status > 0 && result.status < 256
        ? result.status
        : 1;
    throw new Error(
      `${name} failed; exit=${result.status}, signal=${result.signal}; raw in ${relative(output)}`,
    );
  }
  return fs.readFileSync(stdoutPath, 'utf8') + fs.readFileSync(stderrPath, 'utf8');
}
function classes(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    return entry.isDirectory()
      ? classes(file)
      : [{ path: relative(file), sha256: sha(file), bytes: fs.statSync(file).size }];
  });
}

try {
  const opts = options();
  if (opts !== null) {
    const parent = path.join(root, '.build/check-custody-observation-summary');
    fs.mkdirSync(parent, { recursive: true });
    output = fs.mkdtempSync(path.join(parent, 'run-'));
    console.log(`Public Java check output: ${relative(output)}`);
    save();
    const home = jdkHome(opts['--java-home']);
    const sdk = directory(
      opts['--android-sdk'] !== undefined
        ? opts['--android-sdk']
        : process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT,
      'Android SDK',
    );
    const platform = path.join(sdk, 'platforms/android-36');
    const jar = fs.realpathSync(path.join(platform, 'android.jar'));
    const properties = fs.realpathSync(path.join(platform, 'source.properties'));
    if (
      !fs.statSync(jar).isFile() ||
      fs.readFileSync(jar).subarray(0, 2).toString('ascii') !== 'PK' ||
      !/^AndroidVersion\.ApiLevel\s*=\s*36\s*$/m.test(fs.readFileSync(properties, 'utf8'))
    ) {
      throw new Error(
        'A real installed API36 platform (android.jar/source.properties) is required',
      );
    }
    const suffix = process.platform === 'win32' ? '.exe' : '';
    const javac = executable(path.join(home, `bin/javac${suffix}`));
    const java = executable(path.join(home, `bin/java${suffix}`));
    report.inputs = {
      javaHome: home,
      androidSdk: sdk,
      platformJar: { path: jar, sha256: sha(jar) },
      platformProperties: { path: properties, sha256: sha(properties) },
      sources: sources.map((file) => ({ path: file, sha256: sha(path.join(root, file)) })),
    };
    save();
    if (
      !/javac 21(?:\.|\s|$)/.test(run('javac-version', javac, ['--version'])) ||
      !/version "21(?:\.|"|\+)/.test(run('java-version', java, ['-version']))
    ) {
      throw new Error('JDK21 java and javac from the same JDK home are required');
    }
    const compiled = path.join(output, 'classes'),
      emptySources = path.join(output, 'empty-sourcepath');
    fs.mkdirSync(compiled);
    fs.mkdirSync(emptySources);
    run('compile', javac, [
      '-J-Duser.language=en',
      '-J-Dfile.encoding=UTF-8',
      '--release',
      '17',
      '-implicit:none',
      '-sourcepath',
      emptySources,
      '-cp',
      jar,
      '-d',
      compiled,
      ...sources,
    ]);
    const text = run('public-consumer', java, [
      '-Dfile.encoding=UTF-8',
      '-cp',
      [compiled, jar].join(path.delimiter),
      report.runtimeMain,
    ]);
    for (const input of report.inputs.sources)
      if (sha(path.join(root, input.path)) !== input.sha256)
        throw new Error('Source changed during check');
    if (sha(jar) !== report.inputs.platformJar.sha256)
      throw new Error('SDK jar changed during check');
    report.outputs = classes(compiled);
    report.result = 'passed';
    report.reusedAssertions =
      'Existing public consumer assertions; no new functionality or independent security credit';
    save();
    console.log(text.trim());
    console.log(
      `Clean portable entry passed. Evidence: ${relative(path.join(output, 'execution.json'))}`,
    );
  }
} catch (failure) {
  if (output) {
    report.result = 'failed';
    report.failure = failure.message;
    save();
  }
  console.error(failure.message);
  if (!process.exitCode) process.exitCode = 1;
}
