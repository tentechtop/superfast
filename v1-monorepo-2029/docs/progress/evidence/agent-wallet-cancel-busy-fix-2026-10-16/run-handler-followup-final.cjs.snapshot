const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const prefix = 'handlers-followup-final';
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const describe = (file) => ({ path: file, sha256: sha(path.join(root, file)) });
for (const suffix of ['stdout.raw.txt', 'stderr.raw.txt', 'metadata.json'])
  if (fs.existsSync(path.join(__dirname, prefix + '.' + suffix))) throw new Error('Preserve existing followup evidence');
const sources = ['packages/wallet-ui/src/agentWork.ts', 'packages/wallet-ui/src/AiChatPanel.tsx'];
for (const [index, filename] of ['agentWork.after-final.ts.snapshot', 'AiChatPanel.after-final.tsx.snapshot'].entries())
  if (sha(path.join(__dirname, filename)) !== sha(path.join(root, sources[index]))) throw new Error('Production changed after prior eight-test final');
const previous = new Set(fs.readdirSync(path.join(root, '.build')));
const pattern = '^actual action handlers and public cancel release UI busy while preserving the pending CAS fence, then reload same page$';
const args = ['--test', '--test-name-pattern=' + pattern, 'tests/agent-wallet-actions-cancel-busy.test.cjs'];
const start = new Date().toISOString();
const result = spawnSync(process.execPath, args, {
  cwd: root, encoding: 'utf8', shell: false,
  env: { ...process.env, SUPERFAST_AGENT_BUSY_MODE: 'after' },
});
const end = new Date().toISOString();
fs.writeFileSync(path.join(__dirname, prefix + '.stdout.raw.txt'), result.stdout ?? '', { flag: 'wx' });
fs.writeFileSync(path.join(__dirname, prefix + '.stderr.raw.txt'), result.stderr ?? '', { flag: 'wx' });
const directories = fs.readdirSync(path.join(root, '.build')).filter((name) => !previous.has(name) && name.startsWith('agent-wallet-cancel-busy-after-'));
const artifacts = directories.flatMap((name) => fs.readdirSync(path.join(root, '.build', name)).map((file) => describe('.build/' + name + '/' + file)));
const metadata = {
  scope: 'Only updated first actual-handler test: four cancel/resume x resolve/reject rows, same-page reread revision23 then actual changeWork commits expected23 and caches24 using a fresh controlled promise',
  command: [process.execPath, ...args], testNamePattern: pattern,
  environment: { SUPERFAST_AGENT_BUSY_MODE: 'after' }, cwd: root, shell: false,
  start, end, node: process.version, exitCode: result.status,
  signal: result.signal, spawnError: result.error?.code ?? null,
  sources: sources.map(describe), test: describe('tests/agent-wallet-actions-cancel-busy.test.cjs'),
  producer: { path: path.relative(root, __filename).split(path.sep).join('/'), sha256: sha(__filename) },
  snapshots: ['agentWork.followup-final.ts.snapshot', 'AiChatPanel.followup-final.tsx.snapshot', 'cancel-busy.followup-final.test.cjs.snapshot', 'run-handler-followup-final.cjs.snapshot']
    .map((file) => ({ path: file, sha256: sha(path.join(__dirname, file)) })),
  artifacts,
  raw: ['stdout.raw.txt', 'stderr.raw.txt'].map((suffix) => ({ file: prefix + '.' + suffix, sha256: sha(path.join(__dirname, prefix + '.' + suffix)) })),
  priorCredit: 'Prior final eight PASS belongs to its retained test snapshot. This run executes only the updated first test; the other seven are not rerun. Production hashes are identical to that prior final.',
  notRun: ['Other seven tests', 'React render/real lifecycle', 'native CAS/config', 'Android/device', 'model/API', 'funds', 'original015/F001', 'Go/C'],
};
fs.writeFileSync(path.join(__dirname, prefix + '.metadata.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
process.exitCode = result.status ?? 1;
