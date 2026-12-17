const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const repository = path.resolve(__dirname, '../../../..');
const build = path.join(repository, '.build/consensus-core-candidate-2026-10-16/runtime-format-source');
const prefix = 'runtime-format-source';
const files = ['certificates.go', 'kernel.go', 'responsibility.go'].map((name) =>
  'tests/protocol/consensus-core-candidate/' + name);
const gofmt = '/tmp/superfast-linux-race-20261016-sKvcqK/tools/go/bin/gofmt';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
if (fs.existsSync(build)) throw new Error('Preserve prior format snapshots');
fs.mkdirSync(build, { recursive: true });
const before = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.before'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
const requests = [];
function execute(suffix, arguments_) {
  const request = { program: 'wsl.exe', args: ['-d', 'Ubuntu-22.04', '--exec', ...arguments_],
    cwd: repository, shell: false };
  const name = prefix + '-' + suffix;
  fs.writeFileSync(path.join(__dirname, name + '.request.json'), JSON.stringify(request, null, 2) + '\n', { flag: 'wx' });
  const startedAt = new Date().toISOString();
  const result = spawnSync(request.program, request.args, { cwd: repository, shell: false });
  const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
  fs.writeFileSync(path.join(__dirname, name + '.stdout.raw'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(__dirname, name + '.stderr.raw'), stderr, { flag: 'wx' });
  const record = { ...request, startedAt, endedAt: new Date().toISOString(),
    exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
    stdoutSha256: sha(stdout), stderrSha256: sha(stderr) };
  fs.writeFileSync(path.join(__dirname, name + '.metadata.json'), JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  requests.push(record);
  if (result.status !== 0 || result.signal || result.error) throw new Error('STOP:' + suffix);
  return stdout.toString('utf8');
}
let failure = null;
try {
  execute('tool-hash', ['sha256sum', gofmt]);
  execute('gofmt', [gofmt, '-w', ...files.map((relative) => '/mnt/f/workSpace2029/superfast/' + relative)]);
} catch (error) { failure = error.message; }
const after = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.after'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
fs.writeFileSync(path.join(__dirname, prefix + '-result.json'), JSON.stringify({
  scope: 'Owner-authorized gofmt only on three new Go sources',
  before, after, requests, failure, consumerExecutions: 0,
  producerSha256: sha(fs.readFileSync(__filename)),
}, null, 2) + '\n', { flag: 'wx' });
if (failure) throw new Error(failure);
console.log(JSON.stringify({ formatted: files, consumerExecutions: 0 }));
