const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// Explicit owner-ready phases only. BEFORE executes the two NEW regressions on
// immutable 020 source once each. AFTER executes only this related package.
const phase = process.argv[2];
const before = phase === 'before-01';
if (!before && !/^after-[0-9]{2}$/.test(phase ?? '')) throw new Error('Explicit phase required');
const selectors = before ? process.argv.slice(3) : [process.argv[3] ?? '^Test'];
if ((before && selectors.length !== 2) || selectors.some((selector) => !selector || selector.length > 256))
  throw new Error('Two exact before selectors or one related-package after selector required');
const repository = path.resolve(__dirname, '../../../..');
const state = JSON.parse(fs.readFileSync(path.join(__dirname, 'runtime-state.json'), 'utf8'));
if (state.status !== 'setup_ready_awaiting_fixed_sources_and_regressions') throw new Error('Runtime not ready');
if (!/^\/tmp\/superfast-consensus-boundary-20261016-[A-Za-z0-9]{6}$/.test(state.linux))
  throw new Error('Unexpected private root');
const prefix = 'runtime-' + phase;
const build = path.join(repository, '.build/consensus-core-boundary-fix-2026-10-16', prefix);
if (fs.existsSync(build)) throw new Error('Preserve previous phase output');
fs.mkdirSync(build, { recursive: true });
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const describe = (filename) => ({ path: path.relative(repository, filename).split(path.sep).join('/'),
  bytes: fs.statSync(filename).size, sha256: sha(fs.readFileSync(filename)) });
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name),
  JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const commands = [];
function command(name, args, expected = [0], timeout = 0) {
  const label = prefix + '-' + name;
  const request = { program: 'wsl.exe', args, cwd: repository, shell: false,
    expectedExitCodes: expected, timeoutMs: timeout };
  write(label + '.request.json', request);
  const startedAt = new Date().toISOString();
  const result = spawnSync('wsl.exe', args, { cwd: repository, shell: false,
    timeout, maxBuffer: 64 * 1024 * 1024 });
  const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
  fs.writeFileSync(path.join(__dirname, label + '.stdout.raw'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(__dirname, label + '.stderr.raw'), stderr, { flag: 'wx' });
  const record = { ...request, name, startedAt, endedAt: new Date().toISOString(),
    exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
    stdout: label + '.stdout.raw', stdoutSha256: sha(stdout),
    stderr: label + '.stderr.raw', stderrSha256: sha(stderr) };
  write(label + '.metadata.json', record); commands.push(record);
  if (!expected.includes(result.status) || result.signal || result.error)
    throw new Error('STOP:' + name);
  return { record, stdout: stdout.toString('utf8'), stderr: stderr.toString('utf8') };
}
const wsl = (...args) => ['-d', 'Ubuntu-22.04', '--exec', ...args];
const envArgs = Object.entries(state.environment).map(([key, value]) => key + '=' + value);
const modulePath = 'tests/protocol/consensus-core-candidate';
const oldBuild = path.join(repository, '.build/consensus-core-candidate-2026-10-16/runtime-new-01/source');
const oldManifestPath = path.join(repository,
  'docs/progress/evidence/consensus-core-candidate-2026-10-16/runtime-new-01-source-manifest.json');
const expectedOld = {
  'kernel.go': '90c073281b2b7dff7912cb1003efc66158a40155002f118013dff780ab84ccfc',
  'responsibility.go': '2bde10e17b508ab89fb2415a6a393385413f69f91ec5a3e9ad08349d23d8da5f',
};
const regressionPath = modulePath + '/kernel_test.go';
const source = path.join(build, 'source');
const manifest = [];
function copy(relative, from) {
  const bytes = fs.readFileSync(from);
  const destination = path.join(source, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, bytes, { flag: 'wx' });
  manifest.push({ path: relative, bytes: bytes.length, sha256: sha(bytes) });
}
function stage(directory) {
  for (const entry of fs.readdirSync(path.join(repository, directory), { withFileTypes: true })) {
    const relative = directory + '/' + entry.name;
    if (entry.isSymbolicLink()) throw new Error('Refuse source symlink:' + relative);
    if (entry.isDirectory()) stage(relative);
    else if (entry.isFile()) copy(relative, path.join(repository, relative));
  }
}
const sourceHashScript = [
  'import hashlib,json,os,sys',
  'root,manifest=sys.argv[1:3]; entries=json.load(open(manifest,encoding="utf-8")); mismatches=[]',
  'for entry in entries:',
  ' with open(os.path.join(root,entry["path"]),"rb") as stream: actual=hashlib.sha256(stream.read()).hexdigest()',
  ' if actual!=entry["sha256"]: mismatches.append({"path":entry["path"],"actual":actual})',
  'print(json.dumps({"checked":len(entries),"mismatches":mismatches},sort_keys=True))',
  'sys.exit(1 if mismatches else 0)',
].join('\n');
const compilerHashScript = [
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
  'print(json.dumps({"scope":"Selected nonstandard compiler inputs; no external dependency tests executed","packages":names,"standardPackagesBoundToPinnedToolchain":standard,"inputs":entries},sort_keys=True))',
].join('\n');
let binaryInput = null;
let fixedPreimageBasis = null;
try {
  if (before) {
    const old = JSON.parse(fs.readFileSync(oldManifestPath, 'utf8'));
    if (old.length !== 89 || sha(fs.readFileSync(oldManifestPath)) !==
      '4b338dcbfc529908cd0c3f990aba86d6ec2c69e0c97e4df1860beb3d554d41b7')
      throw new Error('020 immutable input manifest mismatch');
    const preparationPath = path.join(__dirname, 'preparation.json');
    const preparation = JSON.parse(fs.readFileSync(preparationPath, 'utf8'));
    if (preparation.sources.length !== 8) throw new Error('Expected eight owner-fixed preimages');
    for (const entry of preparation.sources) {
      if (old.find((prior) => prior.path === entry.path)?.sha256 !== entry.sha256)
        throw new Error('021 owner preimage does not match 020:' + entry.path);
      if (sha(fs.readFileSync(path.join(__dirname, 'before', entry.path))) !== entry.sha256)
        throw new Error('021 owner preimage changed:' + entry.path);
    }
    fixedPreimageBasis = describe(preparationPath);
    for (const entry of old) {
      const filename = entry.path.startsWith(modulePath + '/')
        ? path.join(__dirname, 'before', entry.path)
        : path.join(oldBuild, entry.path);
      if (sha(fs.readFileSync(filename)) !== entry.sha256) throw new Error('020 snapshot mismatch:' + entry.path);
      copy(entry.path, filename);
    }
    for (const [filename, expected] of Object.entries(expectedOld))
      if (manifest.find((entry) => entry.path === modulePath + '/' + filename)?.sha256 !== expected)
        throw new Error('Wrong fixed old source:' + filename);
    if (sha(fs.readFileSync(path.join(repository, regressionPath))) !==
        '9536396c61393ab1199b758b35374b548a6f09422124196c7141792e93c8457a')
      throw new Error('Owner-ready new regression source changed before old execution');
    copy(regressionPath, path.join(repository, regressionPath));
  } else {
    for (const directory of ['superfas-node', 'tests/protocol/bls-point-candidate', modulePath]) stage(directory);
    for (const fixture of ['tests/vectors/consensus/proof-image-v0.1.json',
      'tests/vectors/consensus/timeout-journal-v0.1.json']) copy(fixture, path.join(repository, fixture));
    if (!manifest.some((entry) => entry.path === regressionPath)) throw new Error('New regression source missing');
  }
  manifest.sort((a, b) => a.path.localeCompare(b.path));
  const manifestFile = path.join(build, 'source-manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  write(prefix + '-source-manifest.json', manifest);
  const asLinux = (filename) => '/mnt/f/workSpace2029/superfast/' + path.relative(repository, filename).split(path.sep).join('/');
  const linuxSource = state.linux + '/source/' + phase;
  const linuxManifest = state.linux + '/' + prefix + '-source-manifest.json';
  command('stage-source', wsl('cp', '-r', asLinux(source), linuxSource));
  command('stage-manifest', wsl('cp', asLinux(manifestFile), linuxManifest));
  command('source-input-hashes', wsl('python3', '-c', sourceHashScript, linuxSource, linuxManifest));
  const hashes = command('tools-before-build', wsl('sha256sum', state.go, state.zig, state.linux + '/cc')).stdout;
  const rows = hashes.trim().split('\n').map((row) => row.split(/\s+/));
  for (const [index, name] of ['go', 'zig', 'cc'].entries())
    if (rows[index]?.[0] !== state.expectedToolSha256[name]) throw new Error('Pinned tool changed:' + name);
  command('dependencies', wsl('env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
    state.go, 'list', '-deps', '-test', '-json', '.'));
  const dependencyMetadata = asLinux(path.join(__dirname, prefix + '-dependencies.stdout.raw'));
  command('compiler-input-hashes', wsl('python3', '-c', compilerHashScript, dependencyMetadata));
  const binary = state.linux + '/bin/' + phase + '-consensus-boundary.test';
  command('build', wsl('env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
    state.go, 'test', '-race', '-c', '-p', '2', '-o', binary, '.'));
  command('build-info', wsl('env', ...envArgs, state.go, 'version', '-m', binary));
  const windowsBinary = path.join(build, 'consensus-boundary.test');
  command('save-binary', wsl('cp', binary, asLinux(windowsBinary)));
  binaryInput = describe(windowsBinary); write(prefix + '-binary-input.json', binaryInput);
  const executions = [];
  for (const [index, selector] of selectors.entries()) {
    const args = wsl('timeout', '--kill-after=1s', before ? '5s' : '65s',
      'env', ...envArgs, 'env', '-C', linuxSource + '/' + modulePath,
      binary, '-test.run', selector, '-test.v', '-test.count=1',
      before ? '-test.timeout=3s' : '-test.timeout=60s');
    const execution = command('execute-' + (index + 1), args,
      before ? [1, 2, 124, 137] : [0], before ? 10000 : 70000);
    if (!before && (!/^--- PASS: Test/m.test(execution.stdout) || !/^PASS\r?$/m.test(execution.stdout)))
      throw new Error('Empty or unsuccessful related-package execution');
    if (before && !/--- FAIL: Test|panic:|FAIL|=== RUN   Test/.test(execution.stdout + execution.stderr))
      throw new Error('Nonzero before result lacks regression/test evidence');
    executions.push({ selector, ...execution.record,
      classification: before ? 'new_regression_on_fixed_020_source_expected_failure' : 'related_package_passed' });
  }
  command('source-after-hashes', wsl('python3', '-c', sourceHashScript, linuxSource, linuxManifest));
  command('compiler-after-hashes', wsl('python3', '-c', compilerHashScript, dependencyMetadata));
  if (sha(fs.readFileSync(path.join(__dirname, prefix + '-compiler-input-hashes.stdout.raw'))) !==
      sha(fs.readFileSync(path.join(__dirname, prefix + '-compiler-after-hashes.stdout.raw'))))
    throw new Error('Selected compiler input drift');
  if (!before && manifest.some((entry) => sha(fs.readFileSync(path.join(repository, entry.path))) !== entry.sha256))
    throw new Error('Current source differs from execution');
  const result = { schemaVersion: 1, phase,
    status: before ? 'two_expected_old_source_regressions_recorded' : 'related_package_passed',
    linux: state.linux, linuxSource, before, sourceFiles: manifest.length,
    sourceManifest: describe(path.join(__dirname, prefix + '-source-manifest.json')),
    sourceBasis: before ? '021 owner-fixed eight preimages, exact matching 020 dependency snapshot, plus the new kernel_test.go only' : 'Current owner-ready package and exact dependencies',
    fixedPreimageBasis,
    regressionInput: manifest.find((entry) => entry.path === regressionPath),
    binary: binaryInput, executions, commands, producer: describe(__filename),
    cacheSourceReadOnly: state.sourceCacheReadOnly, downloads: 0, installs: 0,
    old020TestGroupsExecuted: before ? 0 : 'Only related14 groups included with new regressions',
    externalOldSuitesExecuted: 0,
    notRun: ['wallet015/F001', 'C/JNI/auth/device', 'external crypto/models/node suites',
      'live P2P/production consensus/finality/funds', 'professional/full freeze'] };
  write(prefix + '-result.json', result);
  console.log(JSON.stringify({ phase, status: result.status, sourceFiles: manifest.length,
    executions: executions.map(({ selector, exitCode }) => ({ selector, exitCode })),
    binarySha256: binaryInput.sha256 }));
} catch (failure) {
  write(prefix + '-failure.json', { schemaVersion: 1, phase, status: 'stopped',
    code: failure.message, commands, binaryInput, producer: describe(__filename),
    alternateEnvironmentAttempted: false });
  throw failure;
}
