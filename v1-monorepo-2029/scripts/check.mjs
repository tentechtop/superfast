import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nodeRoot = resolve(root, 'superfas-node');
function run(command, args, cwd = root, env = process.env) {
  console.log(`Checking: ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0)
    throw result.error ?? new Error(`Check failed (${result.status})`);
}
function npm(script) {
  if (!process.env.npm_execpath) throw new Error('Run this gate with npm run check');
  run(process.execPath, [process.env.npm_execpath, 'run', script]);
}
const format = spawnSync('gofmt', ['-l', 'cmd', 'internal'], { cwd: nodeRoot, encoding: 'utf8' });
if (format.error || format.status !== 0 || format.stdout.trim())
  throw new Error(`Go format check failed: ${format.stdout || format.error}`);
npm('handoff:check');
npm('freeze:check');
npm('contracts:check');
run(process.execPath, ['scripts/dependency-check.mjs']);
run(process.execPath, ['scripts/source-check.mjs']);
npm('format:check');
npm('lint');
npm('typecheck');
npm('test:consensus:model');
npm('test:consensus:recovery');
npm('test:consensus:handoff');
npm('test:protocol:encoding');
// Draft contract checks do not run BLS verification or grant protocol approval.
npm('check:protocol:certificate-contract');
npm('test:protocol:certificate-contract');
// Draft inventories keep business/model/native/professional gates explicit.
npm('check:protocol:ledger-rules');
npm('test:protocol:ledger-rules');
npm('check:protocol:execution-client');
npm('test:ai:chunk-reader');
npm('test:ai:audio');
// Public synthetic AEAD/one-use checks; no key generation or device authentication.
run(process.execPath, [
  'tests/native/android-vault-key/run-aead.mjs',
  '--out',
  `.build/check-vault-aead-${Date.now()}`,
]);
npm('test:quorum');
run('go', ['vet', './...'], nodeRoot);
run('go', ['test', './...'], nodeRoot);
if (process.platform === 'linux') {
  npm('test:node:infra');
  // A separate test module keeps experimental crypto dependencies out of the
  // node. Point/PoP/aggregate checks do not authenticate historical stake or QCs.
  const pointRoot = resolve(root, 'tests/protocol/bls-point-candidate');
  const pointEnv = {
    ...process.env,
    GOTOOLCHAIN: 'local',
    GOWORK: 'off',
    GOFLAGS: '-mod=readonly',
  };
  run('go', ['mod', 'download'], pointRoot, pointEnv);
  run('go', ['mod', 'verify'], pointRoot, pointEnv);
  run('go', ['vet', './...'], pointRoot, pointEnv);
  run('go', ['test', '-count=1', './...'], pointRoot, pointEnv);
  // Test-only composition uses local replacements; neither crypto module is a
  // dependency of the production node. Supplied snapshots have no authority.
  const interopRoot = resolve(root, 'tests/protocol/certificate-interop');
  run('go', ['mod', 'download'], interopRoot, pointEnv);
  run('go', ['mod', 'verify'], interopRoot, pointEnv);
  run('go', ['vet', '.'], interopRoot, pointEnv);
  run('go', ['test', '-count=1', '.'], interopRoot, pointEnv);
  // Identity and unique rights remain caller-supplied candidates, never
  // authenticated registration/eligibility or finality approval.
  const identityInteropRoot = resolve(root, 'tests/protocol/identity-stake-interop');
  run('go', ['mod', 'download'], identityInteropRoot, pointEnv);
  run('go', ['mod', 'verify'], identityInteropRoot, pointEnv);
  run('go', ['vet', '.'], identityInteropRoot, pointEnv);
  run('go', ['test', '-count=1', '.'], identityInteropRoot, pointEnv);
  run(process.execPath, [
    'scripts/verify-go-encoding.mjs',
    '--mode',
    'native-linux',
    '--output',
    `docs/progress/evidence/f2-go-2026-10-12/wip-project-check-${Date.now()}-native.json`,
  ]);
}
mkdirSync(resolve(root, '.build'), { recursive: true });
run(
  'go',
  [
    'build',
    '-trimpath',
    '-o',
    resolve(root, '.build', process.platform === 'win32' ? 'superfast-node.exe' : 'superfast-node'),
    './cmd/superfast-node',
  ],
  nodeRoot,
);
npm('test:client');
console.log(
  'M0 runtime and shared-client gates passed; registry consistency is separate from complete protocol, safety and native acceptance.',
);
