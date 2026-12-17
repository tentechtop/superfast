const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const repository = path.resolve(__dirname, '../../../..');
const modulePath = 'tests/protocol/consensus-core-candidate';
const files = fs.readdirSync(path.join(repository, modulePath)).filter((name) => name.endsWith('.go'))
  .sort().map((name) => modulePath + '/' + name);
if (!files.some((name) => name.endsWith('_test.go'))) throw new Error('New consumer is not ready');
const prefix = 'runtime-format-final';
const build = path.join(repository, '.build/consensus-core-candidate-2026-10-16', prefix);
if (fs.existsSync(build)) throw new Error('Preserve previous final-format evidence');
fs.mkdirSync(build, { recursive: true });
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const before = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.before'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
const gofmt = '/tmp/superfast-linux-race-20261016-sKvcqK/tools/go/bin/gofmt';
const request = { program: 'wsl.exe', args: ['-d', 'Ubuntu-22.04', '--exec', gofmt, '-w',
  ...files.map((relative) => '/mnt/f/workSpace2029/superfast/' + relative)],
  cwd: repository, shell: false };
fs.writeFileSync(path.join(__dirname, prefix + '.request.json'), JSON.stringify(request, null, 2) + '\n', { flag: 'wx' });
const startedAt = new Date().toISOString();
const result = spawnSync(request.program, request.args, { cwd: repository, shell: false });
const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
fs.writeFileSync(path.join(__dirname, prefix + '.stdout.raw'), stdout, { flag: 'wx' });
fs.writeFileSync(path.join(__dirname, prefix + '.stderr.raw'), stderr, { flag: 'wx' });
const after = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.after'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
const metadata = { ...request, scope: 'Owner-ready final gofmt of new module Go sources/consumer only',
  startedAt, endedAt: new Date().toISOString(), exitCode: result.status, signal: result.signal,
  spawnError: result.error?.code ?? null, stdoutSha256: sha(stdout), stderrSha256: sha(stderr),
  before, after, consumerExecutions: 0, producerSha256: sha(fs.readFileSync(__filename)) };
fs.writeFileSync(path.join(__dirname, prefix + '.metadata.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
if (result.status !== 0 || result.signal || result.error) throw new Error('STOP:final-gofmt');
console.log(JSON.stringify({ formatted: files, consumerExecutions: 0 }));
