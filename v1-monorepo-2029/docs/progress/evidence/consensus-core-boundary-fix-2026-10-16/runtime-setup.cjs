const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const repository = path.resolve(__dirname, '../../../..');
const build = path.join(repository, '.build/consensus-core-boundary-fix-2026-10-16');
const stateFile = path.join(__dirname, 'runtime-state.json');
const sourceCache = '/tmp/superfast-consensus-core-20261016-NXw3Le';
const tools = '/tmp/superfast-linux-race-20261016-sKvcqK/tools';
const go = tools + '/go/bin/go';
const zig = tools + '/zig-x86_64-linux-0.14.1/zig';
const expected = {
  go: 'd8a308e5fd7fc2752212b49f5cd9cac32fafdc78ccc47f4937cd05cbca68b404',
  zig: '9df4f1d2eaa7c6ee7649d0e13853ad40deed5d94e643e9ff2a2bab52ffd9feee',
  cc: 'c820cbbbd063db10445635a815e91e3b189647563f9dc1d644af7a6f04d143e9',
};
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const write = (name, value) => fs.writeFileSync(path.join(__dirname, name),
  JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
if (fs.existsSync(stateFile)) throw new Error('Preserve this batch runtime setup');
fs.mkdirSync(build, { recursive: true });
const commands = [];
function command(name, args) {
  const label = 'runtime-' + name;
  const request = { program: 'wsl.exe', args, cwd: repository, shell: false };
  write(label + '.request.json', request);
  const startedAt = new Date().toISOString();
  const result = spawnSync('wsl.exe', args, { cwd: repository, shell: false, maxBuffer: 16 * 1024 * 1024 });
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
let state;
try {
  const linux = command('private-root', wsl('mktemp', '-d',
    '/tmp/superfast-consensus-boundary-20261016-XXXXXX')).trim();
  if (!/^\/tmp\/superfast-consensus-boundary-20261016-[A-Za-z0-9]{6}$/.test(linux))
    throw new Error('Unexpected root; no followup mutation');
  state = { schemaVersion: 1, status: 'setup_in_progress', linux,
    sourceCacheReadOnly: sourceCache, go, zig, downloads: 0, installs: 0,
    old020ConsumersExecuted: 0, newRegressionExecutions: 0 };
  write('runtime-state.json', state);
  const hashes = command('source-tool-hashes', wsl('sha256sum', go, zig, sourceCache + '/cc'));
  const rows = hashes.trim().split('\n').map((row) => row.split(/\s+/));
  for (const [index, name] of ['go', 'zig', 'cc'].entries())
    if (rows[index]?.[0] !== expected[name]) throw new Error('Tool identity mismatch:' + name);
  command('private-directories', wsl('mkdir', '-p', linux + '/source', linux + '/bin',
    linux + '/tmp', linux + '/gopath'));
  command('copy-020-private-caches', wsl('cp', '-a', '--reflink=auto',
    sourceCache + '/module-cache', sourceCache + '/go-cache',
    sourceCache + '/zig-global-cache', sourceCache + '/zig-local-cache', linux));
  command('copy-cc', wsl('cp', '-a', sourceCache + '/cc', linux + '/cc'));
  command('private-module-hashes', wsl('sha256sum',
    linux + '/module-cache/github.com/consensys/gnark-crypto@v0.19.2/go.mod',
    linux + '/module-cache/github.com/bits-and-blooms/bitset@v1.20.0/go.mod',
    linux + '/module-cache/golang.org/x/sys@v0.30.0/go.mod'));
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
  state = { ...state, status: 'setup_ready_awaiting_fixed_sources_and_regressions',
    environment, expectedToolSha256: expected, privateCachesOnly: true,
    commands: commands.length, producerSha256: sha(fs.readFileSync(__filename)) };
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n');
  write('runtime-setup-commands.json', commands);
  console.log(JSON.stringify({ status: state.status, linux, commands: commands.length }));
} catch (failure) {
  write('runtime-setup-failure.json', { code: failure.message, state: state ?? null,
    commands, stopped: true, alternateEnvironmentAttempted: false });
  throw failure;
}
