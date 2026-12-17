const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const hash = (filename) => crypto.createHash('sha256').update(fs.readFileSync(filename)).digest('hex');
const named = (file) => ({ file, sha256: hash(path.join(root, file)) });
const sources = [
  'packages/wallet-ui/src/agentWalletActions.ts',
  'packages/wallet-ui/src/bip39SecretGuard.ts',
  'tests/agent-wallet-actions.test.cjs',
].map(named);
const previous = new Set(fs.readdirSync(path.join(root, '.build')));
const start = new Date().toISOString();
const args = ['--test', 'tests/agent-wallet-actions.test.cjs'];
const result = spawnSync(process.execPath, args, {
  cwd: root, encoding: 'utf8', shell: false,
});
const end = new Date().toISOString();
fs.writeFileSync(path.join(__dirname, 'domain-tests-repaired.stdout.raw.txt'), result.stdout ?? '', { flag: 'wx' });
fs.writeFileSync(path.join(__dirname, 'domain-tests-repaired.stderr.raw.txt'), result.stderr ?? '', { flag: 'wx' });
const created = fs.readdirSync(path.join(root, '.build')).filter((name) => !previous.has(name) && name.startsWith('agent-wallet-actions-'));
const artifacts = created.flatMap((name) => fs.readdirSync(path.join(root, '.build', name))
  .map((file) => named(`.build/${name}/${file}`)));
const metadata = {
  scope: 'New public Agent intent/navigation coordinator only; no Android/native/auth/account provider/signing/submission execution',
  command: [process.execPath, ...args], cwd: root, shell: false,
  start, end, node: process.version, platform: process.platform, architecture: process.arch,
  exitCode: result.status, signal: result.signal, spawnError: result.error?.code ?? null,
  sources, artifacts,
  raw: ['domain-tests-repaired.stdout.raw.txt', 'domain-tests-repaired.stderr.raw.txt'].map((file) => ({ file, sha256: hash(path.join(__dirname, file)) })),
  revision: 'Separates pure validation from historical restore. The prior final-named raw files retain the 10/12 failing test-only expectation edit; this attempt corrects the misplaced assertion and changes no implementation. First revision 12 PASS is retained only in original tool history; it was not rerun to manufacture missing raw files.',
  previousImages: ['agentWalletActions.before-restore.ts.snapshot', 'agent-wallet-actions.before-restore.test.cjs.snapshot'].map((file) => ({ file, sha256: hash(path.join(__dirname, file)) })),
};
fs.writeFileSync(path.join(__dirname, 'domain-tests-repaired.metadata.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
process.stdout.write(result.stdout ?? '');
process.stderr.write(result.stderr ?? '');
if (result.error) process.stderr.write('Public test process failed to start: ' + result.error.code + '\n');
process.exitCode = result.status ?? 1;
