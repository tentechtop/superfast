const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

// Setup only. No source staging, compilation, test, service or old ELF execution.
const repository = path.resolve(__dirname, '../../../..');
const evidence = __dirname;
const build = path.join(repository, '.build/consensus-core-candidate-2026-10-16');
const stateFile = path.join(evidence, 'runtime-state.json');
const sourceCache = '/tmp/superfast-recovery-parent-20261016-CVMfc1';
const tools = '/tmp/superfast-linux-race-20261016-sKvcqK/tools';
const go = tools + '/go/bin/go';
const zig = tools + '/zig-x86_64-linux-0.14.1/zig';
const expected = {
  go: 'd8a308e5fd7fc2752212b49f5cd9cac32fafdc78ccc47f4937cd05cbca68b404',
  zig: '9df4f1d2eaa7c6ee7649d0e13853ad40deed5d94e643e9ff2a2bab52ffd9feee',
  cc: 'c820cbbbd063db10445635a815e91e3b189647563f9dc1d644af7a6f04d143e9',
};
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const write = (name, value) => fs.writeFileSync(path.join(evidence, name),
  JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
if (fs.existsSync(stateFile)) throw new Error('Preserve existing runtime setup; do not repeat');
fs.mkdirSync(build, { recursive: true });
const commands = [];
function command(name, args) {
  const prefix = 'runtime-' + name;
  const request = { program: 'wsl.exe', args, cwd: repository, shell: false };
  write(prefix + '.request.json', request);
  const startedAt = new Date().toISOString();
  const result = spawnSync(request.program, args, { cwd: repository, shell: false,
    maxBuffer: 16 * 1024 * 1024 });
  const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
  fs.writeFileSync(path.join(evidence, prefix + '.stdout.raw'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(evidence, prefix + '.stderr.raw'), stderr, { flag: 'wx' });
  const record = { ...request, name, startedAt, endedAt: new Date().toISOString(),
    exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
    stdout: prefix + '.stdout.raw', stdoutSha256: sha(stdout),
    stderr: prefix + '.stderr.raw', stderrSha256: sha(stderr) };
  write(prefix + '.metadata.json', record); commands.push(record);
  if (result.status !== 0 || result.signal || result.error) throw new Error('STOP:' + name);
  return stdout.toString('utf8');
}
const wsl = (...args) => ['-d', 'Ubuntu-22.04', '--exec', ...args];
let state;
try {
  const linux = command('private-root', wsl('mktemp', '-d',
    '/tmp/superfast-consensus-core-20261016-XXXXXX')).trim();
  if (!/^\/tmp\/superfast-consensus-core-20261016-[A-Za-z0-9]{6}$/.test(linux))
    throw new Error('Unexpected private root; no followup mutation');
  state = { schemaVersion: 1, scope: 'New consensus candidate runtime setup only',
    status: 'setup_in_progress', linux, sourceCacheReadOnly: sourceCache, go, zig,
    downloads: 0, installs: 0, oldConsumersExecuted: 0, newConsumersExecuted: 0 };
  write('runtime-state.json', state);
  const toolFacts = command('source-tool-hashes', wsl('sha256sum', go, zig, sourceCache + '/cc'));
  const toolRows = toolFacts.trim().split('\n').map((row) => row.split(/\s+/));
  for (const [i, name] of ['go', 'zig', 'cc'].entries())
    if (toolRows[i]?.[0] !== expected[name]) throw new Error('Tool identity mismatch:' + name);
  command('private-directories', wsl('mkdir', '-p', linux + '/source', linux + '/bin',
    linux + '/tmp', linux + '/gopath'));
  command('copy-node026-caches', wsl('cp', '-a', '--reflink=auto',
    sourceCache + '/module-cache', sourceCache + '/go-cache',
    sourceCache + '/zig-global-cache', sourceCache + '/zig-local-cache', linux));
  command('copy-cc', wsl('cp', '-a', sourceCache + '/cc', linux + '/cc'));
  const pointCache = '.build/f2-point-module-cache';
  const modules = [
    'github.com/consensys/gnark-crypto@v0.19.2',
    'github.com/bits-and-blooms/bitset@v1.20.0',
    'golang.org/x/sys@v0.30.0',
  ];
  const moduleInputs = modules.map((module) => {
    const filename = path.join(repository, pointCache, module, 'go.mod');
    if (!fs.existsSync(filename)) throw new Error('Missing cached module; no network:' + module);
    return { path: pointCache + '/' + module + '/go.mod', sha256: sha(fs.readFileSync(filename)) };
  });
  write('runtime-certificate-cache-inputs.json', {
    scope: 'Existing cached modules only; dependency source closure recorded at compilation',
    cache: pointCache, modules: moduleInputs,
  });
  command('copy-certificate-cache', wsl('cp', '-a', '--reflink=auto',
    '/mnt/f/workSpace2029/superfast/' + pointCache + '/.', linux + '/module-cache/'));
  const moduleFacts = command('private-module-hashes', wsl('sha256sum',
    ...modules.map((module) => linux + '/module-cache/' + module + '/go.mod')));
  const moduleRows = moduleFacts.trim().split('\n').map((row) => row.split(/\s+/));
  for (let i = 0; i < modules.length; ++i)
    if (moduleRows[i]?.[0] !== moduleInputs[i].sha256) throw new Error('Module copy mismatch');
  command('private-cc-hash', wsl('sha256sum', linux + '/cc'));
  const environment = {
    GOTOOLCHAIN: 'local', GOWORK: 'off', GOPROXY: 'off', GOSUMDB: 'off',
    GOFLAGS: '-mod=readonly -buildvcs=false', GOOS: 'linux', GOARCH: 'amd64',
    CGO_ENABLED: '1', GOMAXPROCS: '4', GOMODCACHE: linux + '/module-cache',
    GOCACHE: linux + '/go-cache', GOPATH: linux + '/gopath',
    GOTMPDIR: linux + '/tmp', TMPDIR: linux + '/tmp', CC: linux + '/cc',
    ZIG_GLOBAL_CACHE_DIR: linux + '/zig-global-cache',
    ZIG_LOCAL_CACHE_DIR: linux + '/zig-local-cache',
    GORACE: 'exitcode=66 halt_on_error=1 history_size=2',
  };
  const envArgs = Object.entries(environment).map(([key, value]) => key + '=' + value);
  command('tool-version', wsl('env', ...envArgs, go, 'version'));
  command('tool-environment', wsl('env', ...envArgs, go, 'env', '-json',
    'GOVERSION', 'GOROOT', 'GOHOSTOS', 'GOHOSTARCH', ...Object.keys(environment)));
  command('private-filesystem', wsl('stat', '-f', '-c', '%T', linux));
  state = { ...state, status: 'setup_ready_awaiting_source', environment, expectedToolSha256: expected,
    privateCachesOnly: true, sourceStaged: false, commands: commands.length,
    producerSha256: sha(fs.readFileSync(__filename)) };
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n');
  write('runtime-setup-commands.json', commands);
  console.log(JSON.stringify({ status: state.status, linux, commands: commands.length,
    newConsumersExecuted: 0, oldConsumersExecuted: 0 }));
} catch (failure) {
  write('runtime-setup-failure.json', { code: failure.message, commands,
    state: state ?? null, stopped: true, alternateEnvironmentAttempted: false });
  throw failure;
}
