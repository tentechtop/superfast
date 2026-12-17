import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// This prepares an isolated Android test project. It never runs a compiler, a
// package manager, adb, or an installer, and never edits either product project.
const workspace = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const applicationId = 'com.superfastwallet.codecdiagnostic';
const namespace = 'com.superfastwallet';
const variant = 'codecDiagnostic';
const entryRelative = 'tests/native/wallet-account-codec/index.js';
const publicDebugKeySha256 = '221e0a3106aa4c3ccc154e0a418b55020b3f9ea6e84f92e8749cd9e2f39f5e58';

const copiedPaths = [
  'build.gradle',
  'gradlew',
  'gradlew.bat',
  'gradle/wrapper/gradle-wrapper.jar',
  'gradle/wrapper/gradle-wrapper.properties',
  'app/proguard-rules.pro',
  'app/debug.keystore', // The checked-in, public Android template debug key only.
  'app/src/main/AndroidManifest.xml',
  'app/src/main/java/com/superfastwallet/MainActivity.kt',
  'app/src/main/java/com/superfastwallet/MainApplication.kt',
  'app/src/main/res/drawable/rn_edit_text_material.xml',
  'app/src/main/res/values/strings.xml',
  'app/src/main/res/values/styles.xml',
  ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((density) => [
    `app/src/main/res/mipmap-${density}/ic_launcher.png`,
    `app/src/main/res/mipmap-${density}/ic_launcher_round.png`,
  ]),
];

function fail(message) {
  throw new Error(message);
}

function parseArguments(argv) {
  const values = {};
  const allowed = new Set(['--id', '--sdk-dir', '--java-home']);
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!allowed.has(flag) || typeof value !== 'string' || value.startsWith('--') || values[flag]) {
      fail(
        'Usage: node scripts/prepare-account-codec-diagnostic.mjs --id <new-id> --sdk-dir <installed-sdk> --java-home <installed-jdk>',
      );
    }
    values[flag] = value;
  }
  if ([...allowed].some((flag) => !values[flag]))
    fail('All three preparation arguments are required.');
  if (
    !/^[a-z][a-z0-9-]{0,47}$/.test(values['--id']) ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(values['--id'])
  ) {
    fail('The output ID must be a non-reserved lowercase label of at most 48 characters.');
  }
  return values;
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return (
    relative !== '' &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== '..' &&
    !path.isAbsolute(relative)
  );
}

function regularFile(filename) {
  const stat = fs.lstatSync(filename);
  if (!stat.isFile() || stat.isSymbolicLink())
    fail('An input must be a regular file without a symbolic link.');
  return filename;
}

function workspaceInput(relative) {
  const filename = path.resolve(workspace, relative);
  if (!inside(workspace, filename)) fail('An input escaped the workspace.');
  regularFile(filename);
  if (!inside(workspace, fs.realpathSync(filename)))
    fail('An input resolved outside the workspace.');
  return filename;
}

function fixedOutputParent(name) {
  const directory = path.join(workspace, name);
  try {
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(directory) !== directory) {
      fail('A preparation parent must be a real workspace directory.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fs.mkdirSync(directory);
  }
  return directory;
}

function slash(value) {
  const result = value.replaceAll('\\', '/');
  if (/[\r\n\0]/.test(result)) fail('A path contains a prohibited character.');
  return result;
}

function groovy(value) {
  // Single quoted Groovy literals do not interpolate $ or ${...}.
  return `'${slash(value).replaceAll("'", "\\'")}'`;
}

function sourceFact(relative) {
  const bytes = fs.readFileSync(workspaceInput(relative));
  return { path: relative, bytes: bytes.length, rawSha256: sha256(bytes) };
}

function prepare() {
  const args = parseArguments(process.argv.slice(2));
  const sdk = fs.realpathSync(path.resolve(args['--sdk-dir']));
  const javaHome = fs.realpathSync(path.resolve(args['--java-home']));
  regularFile(path.join(sdk, 'platforms/android-36/android.jar'));
  regularFile(path.join(sdk, 'build-tools/36.0.0/aapt.exe'));
  regularFile(path.join(sdk, 'ndk/27.1.12297006/source.properties'));
  regularFile(path.join(javaHome, 'bin/java.exe'));

  const entry = workspaceInput(entryRelative);
  const nodeModules = path.join(workspace, 'node_modules');
  const nodeBinary = fs.realpathSync(process.execPath);
  const requiredDependencies = [
    'node_modules/react/package.json',
    'node_modules/react-native/package.json',
    'node_modules/react-native/cli.js',
    'node_modules/@react-native/gradle-plugin/package.json',
    'node_modules/@react-native/codegen/package.json',
    'node_modules/@react-native-community/cli/build/bin.js',
    'node_modules/@react-native-community/cli-platform-android/package.json',
    'node_modules/@react-native/metro-config/package.json',
    'node_modules/@react-native/babel-preset/package.json',
    'node_modules/hermes-compiler/hermesc/win64-bin/hermesc.exe',
  ];
  for (const relative of requiredDependencies) workspaceInput(relative);
  if (
    JSON.parse(fs.readFileSync(workspaceInput('node_modules/react-native/package.json'), 'utf8'))
      .version !== '0.84.1' ||
    JSON.parse(fs.readFileSync(workspaceInput('node_modules/react/package.json'), 'utf8'))
      .version !== '19.2.3'
  ) {
    fail(
      'The installed React and React Native versions must match the locked diagnostic baseline.',
    );
  }
  for (const relative of copiedPaths) workspaceInput(`superfast-wallet/android/${relative}`);
  if (
    sha256(fs.readFileSync(workspaceInput('superfast-wallet/android/app/debug.keystore'))) !==
    publicDebugKeySha256
  ) {
    fail('The Android template debug key differs from the known public diagnostic key.');
  }
  const sourceConfigurations = [
    'superfast-wallet/android/settings.gradle',
    'superfast-wallet/android/app/build.gradle',
    'superfast-wallet/android/gradle.properties',
    'superfast-wallet/babel.config.js',
    'package.json',
    'package-lock.json',
  ].map(sourceFact);

  const buildParent = fixedOutputParent('.build');
  const parent = fixedOutputParent('.build/native-codec-diagnostic');
  if (!inside(buildParent, parent)) fail('The preparation parent escaped .build.');
  const output = path.join(parent, args['--id']);
  if (!inside(parent, output) || path.dirname(output) !== parent)
    fail('The output escaped its fixed parent.');
  try {
    fs.lstatSync(output);
    fail('The output already exists; use a fresh ID. Existing output is preserved.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  fs.mkdirSync(output); // Deliberately exclusive: no merge, overwrite or cleanup.
  const android = path.join(output, 'android');
  const copied = [];
  const generated = [];
  const modified = [];
  function write(relative, contents, list = generated) {
    const destination = path.join(output, relative);
    if (!inside(output, destination)) fail('A generated path escaped the new output.');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, contents, { flag: 'wx' });
    const bytes = fs.readFileSync(destination);
    list.push({ path: relative, bytes: bytes.length, rawSha256: sha256(bytes) });
  }
  function modifiedCopy(relative, transform) {
    const source = workspaceInput(`superfast-wallet/android/${relative}`);
    const before = fs.readFileSync(source);
    const after = transform(before.toString('utf8'));
    write(`android/${relative}`, after, modified);
    modified.at(-1).source = `superfast-wallet/android/${relative}`;
    modified.at(-1).sourceRawSha256 = sha256(before);
  }
  for (const relative of copiedPaths) {
    if (
      relative === 'app/src/main/AndroidManifest.xml' ||
      relative === 'app/src/main/res/values/strings.xml' ||
      relative === 'app/src/main/java/com/superfastwallet/MainApplication.kt'
    )
      continue;
    const source = workspaceInput(`superfast-wallet/android/${relative}`);
    const bytes = fs.readFileSync(source);
    write(`android/${relative}`, bytes, copied);
    copied.at(-1).source = `superfast-wallet/android/${relative}`;
    copied.at(-1).sourceRawSha256 = sha256(bytes);
  }
  modifiedCopy('app/src/main/AndroidManifest.xml', (text) => {
    const permission = /^\s*<uses-permission android:name="android.permission.INTERNET" \/>\s*$/m;
    if (!permission.test(text) || !text.includes('android:allowBackup="false"'))
      fail('Unexpected template manifest.');
    return text.replace(permission, '').replaceAll('\r\n', '\n');
  });
  modifiedCopy('app/src/main/res/values/strings.xml', (text) => {
    if (!/<string name="app_name">[^<]+<\/string>/.test(text)) fail('Unexpected template label.');
    return text
      .replace(
        /<string name="app_name">[^<]+<\/string>/,
        '<string name="app_name">Account Codec Diagnostic</string>',
      )
      .replaceAll('\r\n', '\n');
  });
  modifiedCopy('app/src/main/java/com/superfastwallet/MainApplication.kt', (text) => {
    const contextArgument = '      context = applicationContext,';
    if (text.split(contextArgument).length !== 2 || text.includes('useDevSupport')) {
      fail('Unexpected ReactHost template.');
    }
    return text
      .replace(contextArgument, `${contextArgument}\n      useDevSupport = false,`)
      .replaceAll('\r\n', '\n');
  });

  const templateProperties = fs.readFileSync(
    workspaceInput('superfast-wallet/android/gradle.properties'),
    'utf8',
  );
  if (
    !/^hermesEnabled=true\s*$/m.test(templateProperties) ||
    !/^newArchEnabled=true\s*$/m.test(templateProperties)
  ) {
    fail('The diagnostic requires the existing Hermes and new architecture configuration.');
  }
  write(
    'android/gradle.properties',
    `${templateProperties.replaceAll('\r\n', '\n')}\n# Diagnostic preparation must not install SDKs or Java toolchains.\nandroid.builder.sdkDownload=false\norg.gradle.java.installations.auto-download=false\n`,
  );
  write('android/local.properties', `sdk.dir=${slash(sdk)}\n`);

  const gradlePlugin = path.join(nodeModules, '@react-native/gradle-plugin');
  const cli = path.join(nodeModules, '@react-native-community/cli/build/bin.js');
  write(
    'android/settings.gradle',
    `pluginManagement { includeBuild(${groovy(gradlePlugin)}) }\nplugins { id('com.facebook.react.settings') }\nextensions.configure(com.facebook.react.ReactSettingsExtension) { ex ->\n    ex.autolinkLibrariesFromCommand([${groovy(nodeBinary)}, ${groovy(cli)}, 'config'], file(${groovy(output)}))\n}\nrootProject.name = 'SuperfastAccountCodecDiagnostic'\ninclude ':app'\nincludeBuild(${groovy(gradlePlugin)})\n`,
  );
  write(
    'android/app/build.gradle',
    `apply plugin: 'com.android.application'\napply plugin: 'org.jetbrains.kotlin.android'\napply plugin: 'com.facebook.react'\n\nreact {\n    root = file(${groovy(output)})\n    reactNativeDir = file(${groovy(path.join(nodeModules, 'react-native'))})\n    codegenDir = file(${groovy(path.join(nodeModules, '@react-native/codegen'))})\n    cliFile = file(${groovy(path.join(nodeModules, 'react-native/cli.js'))})\n    nodeExecutableAndArgs = [${groovy(nodeBinary)}]\n    hermesCommand = ${groovy(path.join(nodeModules, 'hermes-compiler/hermesc/%OS-BIN%/hermesc.exe'))}\n    entryFile = file(${groovy(entry)})\n    bundleConfig = file(${groovy(path.join(output, 'metro.config.js'))})\n    autolinkLibrariesWithApp()\n}\n\ntasks.withType(com.facebook.react.tasks.BundleHermesCTask).configureEach {\n    sources.exclude('.build/**')\n    inputs.files(\n        fileTree(${groovy(path.join(workspace, 'packages/wallet-ui'))}) { exclude '**/node_modules/**', '**/build/**', '**/dist/**' },\n        fileTree(${groovy(path.join(workspace, 'tests/native/wallet-account-codec'))}),\n        file(${groovy(path.join(workspace, 'tests/vectors/transactions/account-wire-v0.1.json'))}),\n        file(${groovy(path.join(workspace, 'tests/vectors/transactions/wallet-account-host-v0.1.json'))}),\n        file(${groovy(path.join(workspace, 'package-lock.json'))})\n    ).withPropertyName('diagnosticWorkspaceInputs')\n        .withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)\n}\n\nandroid {\n    ndkVersion rootProject.ext.ndkVersion\n    buildToolsVersion rootProject.ext.buildToolsVersion\n    compileSdk rootProject.ext.compileSdkVersion\n    namespace '${namespace}'\n    defaultConfig {\n        applicationId '${applicationId}'\n        minSdkVersion rootProject.ext.minSdkVersion\n        targetSdkVersion rootProject.ext.targetSdkVersion\n        versionCode 1\n        versionName '0.0.1-codec-diagnostic'\n        manifestPlaceholders = [usesCleartextTraffic: 'false']\n    }\n    signingConfigs {\n        debug {\n            storeFile file('debug.keystore')\n            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n    }\n    buildTypes {\n        debug { signingConfig signingConfigs.debug }\n        release {\n            minifyEnabled false\n            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'\n        }\n        codecDiagnostic {\n            initWith release\n            signingConfig signingConfigs.debug\n            matchingFallbacks = ['release']\n        }\n    }\n}\n\ndependencies {\n    implementation('com.facebook.react:react-android')\n    implementation('com.facebook.react:hermes-android')\n}\n`,
  );
  const diagnosticPackage = {
    name: '@superfast/account-codec-diagnostic',
    version: '0.0.1',
    private: true,
    dependencies: { react: '19.2.3', 'react-native': '0.84.1' },
    devDependencies: {
      '@react-native-community/cli': '20.2.0',
      '@react-native-community/cli-platform-android': '20.2.0',
    },
  };
  write('package.json', `${JSON.stringify(diagnosticPackage, null, 2)}\n`);
  write('babel.config.js', fs.readFileSync(workspaceInput('superfast-wallet/babel.config.js')));
  write(
    'react-native.config.js',
    `module.exports = {\n  reactNativePath: ${JSON.stringify(path.join(nodeModules, 'react-native'))},\n  project: { android: { sourceDir: 'android', appName: 'app', packageName: '${namespace}' } },\n};\n`,
  );
  write(
    'metro.config.js',
    `const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');\nmodule.exports = mergeConfig(getDefaultConfig(${JSON.stringify(output)}), {\n  projectRoot: ${JSON.stringify(output)},\n  watchFolders: [${JSON.stringify(workspace)}, ${JSON.stringify(output)}],\n  resolver: { nodeModulesPaths: [${JSON.stringify(nodeModules)}] },\n  transformer: { babelTransformerPath: require.resolve('@react-native/metro-babel-transformer') },\n});\n`,
  );
  const metadata = {
    format: 'superfast.android.account-codec-diagnostic-preparation.v1',
    preparedAt: new Date().toISOString(),
    workspace,
    output,
    android,
    applicationId,
    namespace,
    variant,
    componentName: 'SuperfastWallet',
    entryFile: entry,
    entry: sourceFact(entryRelative),
    javaHome,
    androidSdk: sdk,
    nodeExecutable: nodeBinary,
    dependencyJunctionRequired: false,
    copied,
    modified,
    generated,
    sourceConfigurations,
    reusedDependencyInputs: requiredDependencies.map(sourceFact),
    proposedCommands: {
      autolink: { executable: nodeBinary, arguments: [cli, 'config'], cwd: output },
      build: {
        executable: path.join(android, 'gradlew.bat'),
        arguments: [
          ':app:assembleCodecDiagnostic',
          '--offline',
          '--no-daemon',
          '--max-workers=2',
          '--console=plain',
          '-PreactNativeArchitectures=x86_64',
        ],
        cwd: android,
        environment: { JAVA_HOME: javaHome, ANDROID_HOME: sdk },
      },
    },
    expectedApk: path.join(
      android,
      'app/build/outputs/apk/codecDiagnostic/app-codecDiagnostic.apk',
    ),
    expectedBundle: path.join(
      android,
      'app/build/generated/assets/react/codecDiagnostic/index.android.bundle',
    ),
    scope:
      'Ignored standalone diagnostic preparation only; no build, install, network, funds, signing authority or product acceptance.',
    signing: 'Public checked-in Android template debug key; diagnostic APK only.',
  };
  fs.writeFileSync(
    path.join(output, 'preparation.json'),
    `${JSON.stringify(metadata, null, 2)}\n`,
    { flag: 'wx' },
  );
  return metadata;
}

try {
  process.stdout.write(`${JSON.stringify(prepare(), null, 2)}\n`);
} catch (error) {
  process.stderr.write(`Diagnostic preparation failed: ${error.message}\n`);
  process.exitCode = 1;
}
