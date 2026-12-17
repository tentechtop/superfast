import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const moduleDir = join(root, 'native/node-runtime');
// The new initialization contract deliberately rejects a root pre-seeded by
// the older CLI consumer. Select the matching, explicit public process cases.
const enrollment = existsSync(join(moduleDir, 'internal/boot/enrollment_linux.go'));
const processBatch = enrollment
  ? 'enrollment-resume-20261016'
  : existsSync(join(moduleDir, 'internal/boot/replay_anchor_linux.go'))
    ? 'replay-enabled-anchor-20261015'
    : existsSync(join(moduleDir, 'internal/boot/replay_write_linux.go'))
      ? 'replay-write-intent-20261015'
      : existsSync(join(moduleDir, 'internal/boot/identity.go'))
        ? 'init-identity-20261015'
        : 'known-halt-20261015';
const collectFiles = (p) =>
  readdirSync(p)
    .sort()
    .flatMap((n) => {
      const path = join(p, n);
      return statSync(path).isDirectory() ? collectFiles(path) : [path];
    });
const race = process.argv.includes('--race') || process.env.SUPERFAST_INFRA_RACE === '1';
const planOnly = process.argv.includes('--plan');
if (!planOnly && process.platform !== 'linux') throw new Error('NODE_INFRA_LINUX_ONLY');
const out = join(root, '.build', `node-infra-check-${Date.now()}`);
const workspace = planOnly
  ? '<private Linux temporary workspace>'
  : mkdtempSync(join(tmpdir(), 'superfast-infra-ci-'));
const flags = race ? ['-race'] : [];
const faultLatch = existsSync(join(moduleDir, 'internal/boot/fault_latch.go'));
const resourceFault = existsSync(join(moduleDir, 'internal/boot/resource_fault_linux_test.go'));
const initializationFault = existsSync(
  join(moduleDir, 'internal/boot/initialization_fault_linux.go'),
);
const lane = (name) => {
  const directory = join(workspace, name);
  if (!planOnly) mkdirSync(directory, { recursive: true });
  return directory;
};
const processWorkspace = lane(processBatch);
const terminalWorkspace = lane('terminal-fault');
const resourceWorkspace = lane('resource-fault');
const initializationWorkspace = lane('initialization-fault');
const bootRun = initializationFault
  ? '^Test(InitFault|InitializationCuts|InitializationUnknown|InitializationLegacy|InitializationPending|UnknownWrite|HaltUnknownWrite|ResourceFaultStartupCleanup|ResourceFaultFinishClose|Enrollment|ResourceFaultIndependentV2Codec|TerminalFaultIndependentCodec|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins)'
  : resourceFault
    ? '^Test(ResourceFault|TerminalFaultIndependentCodec|ReplayWriteIntentAck|ReplayWriteFaults|ReplayUnknown|ReplayAnchorEnableFailure|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins|HaltUnknownWrite|UnknownWrite|InitializationUnknown)'
    : '';
const publicReferenceCases = [
  ...(enrollment ? [{ batch: processBatch, script: 'enrollment_reference.py' }] : []),
  ...(processBatch === 'replay-enabled-anchor-20261015'
    ? [{ batch: processBatch, script: 'anchor_reference.py' }]
    : []),
  ...(faultLatch ? [{ batch: 'terminal-fault-latch-20261016', script: 'fault_reference.py' }] : []),
  ...(resourceFault
    ? [{ batch: 'resource-fault-latch-20261016', script: 'resource_reference.py' }]
    : []),
];
const commands = [
  {
    name: 'format',
    command: 'gofmt',
    args: ['-l', ...collectFiles(moduleDir).filter((p) => p.endsWith('.go'))],
  },
  { name: 'modules', command: 'go', args: ['mod', 'download'] },
  { name: 'integrity', command: 'go', args: ['mod', 'verify'] },
  { name: 'vet', command: 'go', args: ['vet', './...'] },
  ...publicReferenceCases.map(({ batch, script }) => ({
    name: 'independent-public-' + batch,
    command: 'python3',
    args: [join(root, `docs/progress/collaboration/node-infra/batches/${batch}/${script}`)],
  })),
  {
    name: 'boot-new-and-affected-tests',
    command: 'go',
    args: [
      'test',
      ...flags,
      '-count=1',
      '-timeout=90s',
      ...(bootRun ? ['-run', bootRun] : []),
      './internal/boot',
    ],
  },
  {
    name: 'recovery-affected-tests',
    command: 'go',
    args: [
      'test',
      ...flags,
      '-count=1',
      '-timeout=90s',
      '-run',
      '^Test(DevelopmentIdentityConsumer|Enrollment|Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment|RecoverySessionCopiesSnapshotAndClose$|RecoveryParentLifetime$)',
      './internal/recovery',
    ],
  },
  {
    name: 'host-affected-tests',
    command: 'go',
    args: ['test', ...flags, '-count=1', '-timeout=90s', '.'],
  },
  {
    name: 'boot-process-helper',
    command: 'go',
    args: ['test', ...flags, '-c', '-o', join(out, 'boot.test'), './internal/boot'],
  },
  {
    name: 'cli',
    command: 'go',
    args: [
      'build',
      ...flags,
      '-trimpath',
      '-o',
      join(out, 'superfast-node-infra'),
      './cmd/superfast-node-infra',
    ],
  },
  {
    name: 'actual-cli-version-matched-process-cuts',
    command: 'python3',
    args: [
      join(root, `docs/progress/collaboration/node-infra/batches/${processBatch}/process_test.py`),
      join(out, 'superfast-node-infra'),
      join(out, 'boot.test'),
      processWorkspace,
      join(moduleDir, 'testdata/recovery-v1.json'),
    ],
  },
  ...(enrollment
    ? [
        {
          name: 'pending-enrollment-no-bootstrap-refusal',
          command: 'python3',
          args: [
            join(root, 'scripts/check-infra-pending-enrollment.py'),
            join(out, 'superfast-node-infra'),
            processWorkspace,
          ],
        },
      ]
    : []),
  ...(faultLatch
    ? [
        {
          name: 'actual-observed-terminal-fault-process-cuts',
          command: 'python3',
          // This consumer takes no signed-log fixture; its inputs are boot/clean/HALT.
          args: [
            join(
              root,
              'docs/progress/collaboration/node-infra/batches/terminal-fault-latch-20261016/process_test.py',
            ),
            join(out, 'superfast-node-infra'),
            join(out, 'boot.test'),
            terminalWorkspace,
          ],
        },
      ]
    : []),
  ...(resourceFault
    ? [
        {
          name: 'actual-resource-fault-process-cuts',
          command: 'python3',
          args: [
            join(
              root,
              'docs/progress/collaboration/node-infra/batches/resource-fault-latch-20261016/process_test.py',
            ),
            join(out, 'superfast-node-infra'),
            join(out, 'boot.test'),
            resourceWorkspace,
          ],
        },
      ]
    : []),
  ...(initializationFault
    ? [
        {
          name: 'actual-initialization-fault-process-cuts',
          command: 'python3',
          args: [
            join(
              root,
              'docs/progress/collaboration/node-infra/batches/initialization-fault-proof-20261016/process_test.py',
            ),
            join(out, 'superfast-node-infra'),
            join(out, 'boot.test'),
            initializationWorkspace,
          ],
        },
      ]
    : []),
];
if (planOnly) {
  console.log(JSON.stringify({ linuxOnly: true, race, processBatch, commands }, null, 2));
} else {
  mkdirSync(out, { recursive: true });
  const files = (p) =>
    readdirSync(p)
      .sort()
      .flatMap((n) => {
        const path = join(p, n);
        return statSync(path).isDirectory() ? files(path) : [path];
      });
  const source = files(moduleDir).map((path) => ({
    path,
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
  }));
  const env = {
    ...process.env,
    GOWORK: 'off',
    GOFLAGS: '-mod=readonly',
    PYTHONDONTWRITEBYTECODE: '1',
    ...(race ? { CGO_ENABLED: '1' } : {}),
  };
  const results = [];
  for (const command of commands) {
    const r = spawnSync(command.command, command.args, {
      cwd: moduleDir,
      env,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
    writeFileSync(join(out, `${command.name}.stdout.raw`), r.stdout ?? '');
    writeFileSync(join(out, `${command.name}.stderr.raw`), r.stderr ?? '');
    results.push({ ...command, exitCode: r.status });
    writeFileSync(
      join(out, 'result.json'),
      JSON.stringify({ results, source, workspace, race, productionFunds: false }, null, 2) + '\n',
    );
    if (r.error || r.status !== 0 || (command.name === 'format' && r.stdout.trim()))
      throw new Error(`NODE_INFRA_CHECK:${command.name}`);
  }
  for (const s of source)
    if (createHash('sha256').update(readFileSync(s.path)).digest('hex') !== s.sha256)
      throw new Error('NODE_INFRA_SOURCE_CHANGED');
  console.log(
    `Node infrastructure Linux consumers passed; evidence ${out}; no protocol/funds approval.`,
  );
}
