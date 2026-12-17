const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Explicit before or after mode required');
const root = path.resolve(__dirname, '../../../..');
const phase = process.argv[3] ?? mode;
if (!['before', 'after', 'after-final'].includes(phase)) throw new Error('Explicit owned phase required');
const prefix = 'handlers-' + phase;
const hash = (filename) => crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
const describe = (filename) => ({ path: filename, sha256: hash(path.join(root, filename)) });
for (const suffix of ['stdout.raw.txt', 'stderr.raw.txt', 'metadata.json'])
  if (fs.existsSync(path.join(__dirname, prefix + '.' + suffix))) throw new Error('Preserve prior handler evidence');
const previous = new Set(fs.readdirSync(path.join(root, '.build')));
const args = ['--test', 'tests/agent-wallet-actions-cancel-busy.test.cjs'];
const start = new Date().toISOString();
const result = spawnSync(process.execPath, args, {
  cwd: root, encoding: 'utf8', shell: false,
  env: { ...process.env, SUPERFAST_AGENT_BUSY_MODE: mode },
});
const end = new Date().toISOString();
fs.writeFileSync(path.join(__dirname, prefix + '.stdout.raw.txt'), result.stdout ?? '', { flag: 'wx' });
fs.writeFileSync(path.join(__dirname, prefix + '.stderr.raw.txt'), result.stderr ?? '', { flag: 'wx' });
const directories = fs.readdirSync(path.join(root, '.build')).filter((name) => !previous.has(name) && name.startsWith('agent-wallet-cancel-busy-' + mode + '-'));
const artifacts = directories.flatMap((name) => fs.readdirSync(path.join(root, '.build', name)).map((file) => describe('.build/' + name + '/' + file)));
const metadata = {
  scope: mode === 'before' ? 'Single bounded old-source 027-Q1 control-flow counterexample, four resolve/reject x cancel/resume rows' : 'Current production handler/helper public control flow with controlled refs/setState/promises',
  notRun: ['React rendering', 'real lifecycle/Handler', 'Android/native CAS', 'model/API', 'C/Go', 'device', 'authentication/original015/F001', 'funds'],
  command: [process.execPath, ...args], environment: { SUPERFAST_AGENT_BUSY_MODE: mode },
  cwd: root, shell: false, start, end, node: process.version,
  exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
  test: describe('tests/agent-wallet-actions-cancel-busy.test.cjs'),
  sourceSnapshots: mode === 'after' && phase === 'after-final' ? [
    'agentWork.after-final.ts.snapshot',
    'AiChatPanel.after-final.tsx.snapshot',
    'cancel-busy.after-final.test.cjs.snapshot',
    'run-handler-tests.after-final.cjs.snapshot',
  ].map((filename) => ({ path: filename, sha256: hash(path.join(__dirname, filename)) })) : [],
  producer: { path: path.relative(root, __filename).split(path.sep).join('/'), sha256: hash(__filename) },
  artifacts,
  raw: ['stdout.raw.txt', 'stderr.raw.txt'].map((suffix) => ({ file: prefix + '.' + suffix, sha256: hash(path.join(__dirname, prefix + '.' + suffix)) })),
};
fs.writeFileSync(path.join(__dirname, prefix + '.metadata.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exitCode = result.status ?? 1;
