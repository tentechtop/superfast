const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const repository = path.resolve(__dirname, '../../../..');
const files = ['kernel.go', 'responsibility.go', 'kernel_test.go'].map((name) =>
  'tests/protocol/consensus-core-candidate/' + name);
const prefix = 'runtime-format-after';
const build = path.join(repository, '.build/consensus-core-boundary-fix-2026-10-16', prefix);
if (fs.existsSync(build)) throw new Error('Preserve previous after-format evidence');
fs.mkdirSync(build, { recursive: true });
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
if (sha(fs.readFileSync(path.join(repository,
    'tests/protocol/consensus-core-candidate/kernel_test.go'))) !==
    '0e114418a5e8e634afde7463598799363bd13a2c02ffc37f399327f37b7eb19e')
  throw new Error('Owner-ready regression source changed before formatting');
const before = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.before'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
const gofmt = '/tmp/superfast-linux-race-20261016-sKvcqK/tools/go/bin/gofmt';
const commands = [];
function command(name, args) {
  const label = prefix + '-' + name;
  const request = { program: 'wsl.exe', args: ['-d', 'Ubuntu-22.04', '--exec', ...args],
    cwd: repository, shell: false };
  fs.writeFileSync(path.join(__dirname, label + '.request.json'), JSON.stringify(request, null, 2) + '\n', { flag: 'wx' });
  const startedAt = new Date().toISOString();
  const result = spawnSync('wsl.exe', request.args, { cwd: repository, shell: false });
  const stdout = result.stdout ?? Buffer.alloc(0), stderr = result.stderr ?? Buffer.alloc(0);
  fs.writeFileSync(path.join(__dirname, label + '.stdout.raw'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(__dirname, label + '.stderr.raw'), stderr, { flag: 'wx' });
  const metadata = { ...request, startedAt, endedAt: new Date().toISOString(),
    exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
    stdoutSha256: sha(stdout), stderrSha256: sha(stderr) };
  fs.writeFileSync(path.join(__dirname, label + '.metadata.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
  commands.push(metadata);
  if (result.status !== 0 || result.signal || result.error) throw new Error('STOP:' + name);
}
let failure = null;
try {
  command('tool-hash', ['sha256sum', gofmt]);
  command('gofmt', [gofmt, '-w', ...files.map((relative) => '/mnt/f/workSpace2029/superfast/' + relative)]);
} catch (error) { failure = error.message; }
const after = files.map((relative) => {
  const bytes = fs.readFileSync(path.join(repository, relative));
  fs.writeFileSync(path.join(build, path.basename(relative) + '.after'), bytes, { flag: 'wx' });
  return { path: relative, sha256: sha(bytes) };
});
fs.writeFileSync(path.join(__dirname, prefix + '-result.json'), JSON.stringify({
  scope: 'Owner-ready gofmt only on changed kernel/responsibility/new regressions',
  before, after, commands, failure, consumerExecutions: 0,
  unchangedByThisCommand: ['certificates.go', 'kernel_external_test.go'],
  producerSha256: sha(fs.readFileSync(__filename)),
}, null, 2) + '\n', { flag: 'wx' });
if (failure) throw new Error(failure);
console.log(JSON.stringify({ formatted: files, consumerExecutions: 0 }));
