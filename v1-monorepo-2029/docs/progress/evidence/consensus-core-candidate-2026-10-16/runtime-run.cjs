const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// Invoke only after the owner declares the new module ready. Only this new
// package's consumer is compiled/executed; imported old packages are not tested.
const phase = process.argv[2];
const selector = process.argv[3] ?? '^Test';
if (!/^new-[0-9]{2}$/.test(phase ?? '')) throw new Error('Explicit unique new-NN phase required');
if (!selector || selector.length > 256) throw new Error('Explicit bounded new-test selector');
const repository = path.resolve(__dirname, '../../../..');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'runtime-state.json'), 'utf8'));
if (state.status !== 'setup_ready_awaiting_source') throw new Error('Runtime setup is not ready');
if (!/^\/tmp\/superfast-consensus-core-20261016-[A-Za-z0-9]{6}$/.test(state.linux))
  throw new Error('Unexpected private runtime root');
const prefix = 'runtime-' + phase;
const build = path.join(repository, '.build/consensus-core-candidate-2026-10-16', prefix);
if (fs.existsSync(build)) throw new Error('Preserve previous phase output');
fs.mkdirSync(build, { recursive: true });
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const describe = (filename) => ({ path: path.relative(repository, filename).split(path.sep).join('/'),
  bytes: fs.statSync(filename).size, sha256: sha(fs.readFileSync(filename)) });
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name),
  JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const commands = [];
function command(name, args) {
  const label = prefix + '-' + name;
  const request = { program: 'wsl.exe', args, cwd: repository, shell: false };
  write(label + '.request.json', request);
  const startedAt = new Date().toISOString();
  const result = spawnSync('wsl.exe', args, { cwd: repository, shell: false,
    maxBuffer: 64 * 1024 * 1024 });
  const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
  fs.writeFileSync(path.join(__dirname, label + '.stdout.raw'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(__dirname, label + '.stderr.raw'), stderr, { flag: 'wx' });
  const record = { ...request, name, startedAt, endedAt: new Date().toISOString(),
    exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
    stdout: label + '.stdout.raw', stdoutSha256: sha(stdout),
    stderr: label + '.stderr.raw', stderrSha256: sha(stderr) };
  write(label + '.metadata.json', record); commands.push(record);
  if (result.status !== 0 || result.signal || result.error) throw new Error('STOP:' + name);
  return stdout.toString('utf8');
}
const wsl = (...args) => ['-d', 'Ubuntu-22.04', '--exec', ...args];
const envArgs = Object.entries(state.environment).map(([key, value]) => key + '=' + value);
const linuxSource = state.linux + '/source/' + phase;
const modulePath = 'tests/protocol/consensus-core-candidate';
const sources = ['superfas-node', 'tests/protocol/bls-point-candidate', modulePath];
const publicFixtures = [
  'tests/vectors/consensus/proof-image-v0.1.json',
  'tests/vectors/consensus/timeout-journal-v0.1.json',
];
const manifest = [];
const windowsSource = path.join(build, 'source');
function stage(directory) {
  for (const entry of fs.readdirSync(path.join(repository, directory), { withFileTypes: true })) {
    const relative = directory + '/' + entry.name;
    if (entry.isSymbolicLink()) throw new Error('Source symlink is not staged:' + relative);
    if (entry.isDirectory()) stage(relative);
    else if (entry.isFile()) {
      // Preserve whole small source module trees, including public testdata and
      // original module/README files. No old test main is invoked by compilation.
      const source = path.join(repository, relative);
      const destination = path.join(windowsSource, relative);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
      manifest.push({ path: relative, bytes: fs.statSync(source).size,
        sha256: sha(fs.readFileSync(source)) });
    }
  }
}
function stageFixture(relative) {
  const source = path.join(repository, relative);
  if (!fs.statSync(source).isFile()) throw new Error('Missing exact public fixture:' + relative);
  const destination = path.join(windowsSource, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
  manifest.push({ path: relative, bytes: fs.statSync(source).size,
    sha256: sha(fs.readFileSync(source)) });
}
const hashScript = [
  'import hashlib,json,os,sys',
  'root,manifest=sys.argv[1:3]',
  'entries=json.load(open(manifest,encoding="utf-8"))',
  'mismatches=[]',
  'for entry in entries:',
  ' p=os.path.join(root,entry["path"])',
  ' with open(p,"rb") as stream: actual=hashlib.sha256(stream.read()).hexdigest()',
  ' if actual!=entry["sha256"]: mismatches.append({"path":entry["path"],"actual":actual})',
  'print(json.dumps({"checked":len(entries),"mismatches":mismatches},sort_keys=True))',
  'sys.exit(1 if mismatches else 0)',
].join('\n');
const dependencyHashScript = [
  'import hashlib,json,os,sys',
  'text=open(sys.argv[1],encoding="utf-8").read(); decoder=json.JSONDecoder(); offset=0; packages=[]',
  'while offset<len(text):',
  ' while offset<len(text) and text[offset].isspace(): offset+=1',
  ' if offset==len(text): break',
  ' value,offset=decoder.raw_decode(text,offset); packages.append(value)',
  'files=set(); names=[]; standard=0',
  'for package in packages:',
  ' if package.get("Standard"): standard+=1; continue',
  ' directory=package.get("Dir"); names.append(package.get("ImportPath"))',
  ' if not directory: continue',
  ' for field in ["GoFiles","CgoFiles","CFiles","CXXFiles","MFiles","HFiles","FFiles","SFiles","SysoFiles","EmbedFiles"]:',
  '  for filename in package.get(field,[]): files.add(os.path.normpath(os.path.join(directory,filename)))',
  ' module=package.get("Module",{}); module=module.get("Replace",module)',
  ' if module.get("GoMod"):',
  '  files.add(module["GoMod"])',
  '  sumfile=os.path.join(os.path.dirname(module["GoMod"]),"go.sum")',
  '  if os.path.isfile(sumfile): files.add(sumfile)',
  'entries=[]',
  'for filename in sorted(files):',
  ' with open(filename,"rb") as stream: content=stream.read()',
  ' entries.append({"path":filename,"bytes":len(content),"sha256":hashlib.sha256(content).hexdigest()})',
  'print(json.dumps({"scope":"go list selected nonstandard compiler inputs; no dependency tests executed","packages":names,"standardPackagesBoundToPinnedToolchain":standard,"inputs":entries},sort_keys=True))',
].join('\n');
let result;
let binaryInput = null;
try {
  for (const source of sources) {
    if (!fs.existsSync(path.join(repository, source))) throw new Error('New source is not ready:' + source);
    stage(source);
  }
  for (const fixture of publicFixtures) stageFixture(fixture);
  manifest.sort((a, b) => a.path.localeCompare(b.path));
  if (!manifest.some((entry) => entry.path.startsWith(modulePath + '/') && entry.path.endsWith('_test.go')))
    throw new Error('New module consumer is not ready; no build');
  const manifestFile = path.join(build, 'source-manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  write(prefix + '-source-manifest.json', manifest);
  const windowsSourceLinux = '/mnt/f/workSpace2029/superfast/' + path.relative(repository, windowsSource).split(path.sep).join('/');
  const windowsManifestLinux = '/mnt/f/workSpace2029/superfast/' + path.relative(repository, manifestFile).split(path.sep).join('/');
  const linuxManifest = state.linux + '/' + prefix + '-source-manifest.json';
  command('stage-source', wsl('cp', '-r', windowsSourceLinux, linuxSource));
  command('stage-manifest', wsl('cp', windowsManifestLinux, linuxManifest));
  command('source-input-hashes', wsl('python3', '-c', hashScript, linuxSource, linuxManifest));
  const toolFacts = command('tools-before-build', wsl('sha256sum', state.go, state.zig, state.linux + '/cc'));
  const toolRows = toolFacts.trim().split('\n').map((row) => row.split(/\s+/));
  for (const [index, name] of ['go', 'zig', 'cc'].entries())
    if (toolRows[index]?.[0] !== state.expectedToolSha256[name])
      throw new Error('Pinned tool changed; no build:' + name);
  command('dependencies', wsl('env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
    state.go, 'list', '-deps', '-test', '-json', '.'));
  const dependencyMetadata = '/mnt/f/workSpace2029/superfast/' + path.relative(repository,
    path.join(__dirname, prefix + '-dependencies.stdout.raw')).split(path.sep).join('/');
  command('compiler-input-hashes', wsl('python3', '-c', dependencyHashScript, dependencyMetadata));
  const binary = state.linux + '/bin/' + phase + '-consensus-core.test';
  command('build', wsl('env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
    state.go, 'test', '-race', '-c', '-p', '2', '-o', binary, '.'));
  command('build-info', wsl('env', ...envArgs, state.go, 'version', '-m', binary));
  const windowsBinary = path.join(build, 'consensus-core.test');
  command('save-binary', wsl('cp', binary,
    '/mnt/f/workSpace2029/superfast/' + path.relative(repository, windowsBinary).split(path.sep).join('/')));
  binaryInput = describe(windowsBinary);
  write(prefix + '-binary-input.json', binaryInput);
  const executionOutput = command('execute', wsl('env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
    binary, '-test.run', selector, '-test.v', '-test.count=1', '-test.timeout=60s'));
  if (!/^--- PASS: Test/m.test(executionOutput) || !/^PASS\r?$/m.test(executionOutput))
    throw new Error('No selected new Test PASS; do not treat empty execution as success');
  command('source-after-hashes', wsl('python3', '-c', hashScript, linuxSource, linuxManifest));
  command('compiler-after-hashes', wsl('python3', '-c', dependencyHashScript, dependencyMetadata));
  if (sha(fs.readFileSync(path.join(__dirname, prefix + '-compiler-input-hashes.stdout.raw'))) !==
      sha(fs.readFileSync(path.join(__dirname, prefix + '-compiler-after-hashes.stdout.raw'))))
    throw new Error('Selected compiler input drift; execution preserved');
  const repositoryDrift = manifest.filter((entry) =>
    !fs.existsSync(path.join(repository, entry.path)) ||
    sha(fs.readFileSync(path.join(repository, entry.path))) !== entry.sha256);
  if (repositoryDrift.length) throw new Error('Current source drift; staged execution preserved');
  result = { schemaVersion: 1, phase, status: 'new_consumer_passed',
    runtime: state.linux, linuxSource, modulePath, selector, sourceFiles: manifest.length,
    sourceManifest: describe(path.join(__dirname, prefix + '-source-manifest.json')),
    sourceDrift: [], binary: describe(windowsBinary),
    producer: describe(__filename), commands,
    oldConsumersExecuted: 0, downloads: 0, installs: 0,
    scope: 'One new pure Go candidate consumer; -race/Linux; dependencies compiled but old tests not executed',
    notRun: ['old suites', 'wallet015/F001', 'wallet C/JNI/auth/device', 'live consensus network',
      'production finality', 'funds', 'professional/full freeze'] };
  write(prefix + '-result.json', result);
  console.log(JSON.stringify({ phase, status: result.status, sourceFiles: manifest.length,
    binarySha256: result.binary.sha256 }));
} catch (failure) {
  write(prefix + '-failure.json', { schemaVersion: 1, phase, status: 'stopped',
    code: failure.message, runtime: state.linux, commands, binaryInput,
    producer: describe(__filename), alternateEnvironmentAttempted: false });
  throw failure;
}
