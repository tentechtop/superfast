#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeConfig, MODEL_VERSION, MUTATIONS } from './core.mjs';
import { explore } from './checker.mjs';
import { assumptionProbes, mutationProbe, nonvacuity } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const options = {
  mode: 'explore',
  slice: 'recovery',
  worlds: ['A', 'B'],
  maxView: 1,
  maxCrashes: 1,
  maxSends: 2,
  maxStates: 100000,
  maxMs: 30000,
  maxDepth: null,
  output: null,
};
const args = process.argv.slice(2);
try {
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--help') {
      process.stdout.write(
        'node tests/models/consensus/recovery/run.mjs --mode explore|witness|mutations|assumptions --slice prepare|recovery --worlds A,B --max-view 0|1 --max-crashes 0..3 --max-sends 1|2 --max-states N --max-ms N --max-depth N --output PATH\nExit 0 completed local check/expected negative witnesses; 2 budget interruption; 1 failure.\n',
      );
      process.exit(0);
    }
    const flag = args[i];
    const value = args[++i];
    if (value === undefined) throw new Error(`Missing value for ${flag}`);
    const key = {
      '--mode': 'mode',
      '--slice': 'slice',
      '--worlds': 'worlds',
      '--max-view': 'maxView',
      '--max-crashes': 'maxCrashes',
      '--max-sends': 'maxSends',
      '--max-states': 'maxStates',
      '--max-ms': 'maxMs',
      '--max-depth': 'maxDepth',
      '--output': 'output',
    }[flag];
    if (!key) throw new Error(`Unknown flag ${flag}`);
    options[key] =
      key === 'worlds'
        ? value.split(',')
        : ['maxView', 'maxCrashes', 'maxSends', 'maxStates', 'maxMs', 'maxDepth'].includes(key)
          ? Number(value)
          : value;
  }
  if (!['explore', 'witness', 'mutations', 'assumptions'].includes(options.mode))
    throw new Error('Unknown mode');
  if (
    !options.worlds.length ||
    options.worlds.some((w) => !['A', 'B'].includes(w)) ||
    new Set(options.worlds).size !== options.worlds.length
  )
    throw new Error('worlds must be distinct A/B');
  for (const key of ['maxStates', 'maxMs'])
    if (!Number.isSafeInteger(options[key]) || options[key] < 1)
      throw new Error(`${key} must be positive integer`);
  if (
    options.maxDepth !== null &&
    (!Number.isSafeInteger(options.maxDepth) || options.maxDepth < 1)
  )
    throw new Error('maxDepth must be positive integer');
  const requestedConfigurations = options.worlds.map((world) =>
    makeConfig({
      world,
      slice: options.slice,
      maxView: options.maxView,
      maxCrashes: options.maxCrashes,
      maxSends: options.maxSends,
    }),
  );
  const inputFiles = [
    ...[
      'core.mjs',
      'checker.mjs',
      'scenarios.mjs',
      'run.mjs',
      'model.test.mjs',
      'configs.json',
      'README.md',
    ].map((name) => `tests/models/consensus/recovery/${name}`),
    'docs/protocol-freeze/consensus-state-machine.md',
    'docs/protocol-freeze/consensus-model-spec.md',
    'docs/protocol-freeze/recovery-contract.md',
  ];
  const sourceHashes = [];
  for (const name of inputFiles) {
    const bytes = (await readFile(path.join(root, name), 'utf8')).replace(/\r\n/g, '\n');
    sourceHashes.push({
      path: name,
      algorithm: 'sha256-utf8-LF',
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  const reports =
    options.mode === 'explore'
      ? requestedConfigurations.map((config) =>
          explore(config, {
            maxStates: options.maxStates,
            maxMs: options.maxMs,
            maxDepth: options.maxDepth,
          }),
        )
      : options.mode === 'witness'
        ? options.worlds.map(nonvacuity)
        : options.mode === 'mutations'
          ? MUTATIONS.map(mutationProbe)
          : [assumptionProbes()];
  const actualConfigurations = reports.flatMap((item) =>
    item.configuration ? [item.configuration] : item.results.map((nested) => nested.configuration),
  );
  const configurations = [
    ...new Map(actualConfigurations.map((config) => [JSON.stringify(config), config])).values(),
  ];
  const result = reports.some((r) => r.result === 'failed')
    ? 'failed'
    : reports.some((r) => r.result === 'interrupted')
      ? 'interrupted'
      : 'passed';
  const exitCode = result === 'failed' ? 1 : result === 'interrupted' ? 2 : 0;
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    mode: options.mode,
    result,
    actualExitCode: exitCode,
    completeWithinBounds:
      options.mode === 'explore' ? reports.every((r) => r.completeWithinBounds) : null,
    requestedOptions: options,
    optionApplicability:
      options.mode === 'explore'
        ? 'all semantic/resource bounds used'
        : options.mode === 'witness'
          ? 'worlds used; fixed scenario configurations override requested slice/view/crash/send/resource bounds'
          : 'fixed probe configurations override requested worlds/slice/view/crash/send/resource bounds',
    model: {
      name: 'IndependentFiniteRecovery',
      version: MODEL_VERSION,
      tool: {
        name: 'Node.js explicit DFS / stdlib scenario replay',
        version: process.version,
        executable: process.execPath,
      },
      command: [process.execPath, ...process.argv.slice(1)],
      sourceHashes,
      configurations,
      semanticBounds: {
        keyCount: 1,
        contextCount: 1,
        heightCount: 1,
        blocks: ['A', 'B'],
        viewRange: [0, Math.max(...configurations.map((config) => config.maxView))],
        maxCrashes: Math.max(...configurations.map((config) => config.maxCrashes)),
        maxSendsPerAtom: Math.max(...configurations.map((config) => config.maxSends)),
      },
      assumptions: [
        'atomic durable storage with no rollback',
        'single exclusive same-key signer',
        'context/parent/rules known',
        'typed QC1/TC/complete FinalProof already valid',
        'injective repeatable abstract signature bytes',
      ],
      exclusions: [
        'full SafetyCore network composition and certificate feasibility',
        'weighted/cryptographic certificate verification',
        'real disk/fsync/power loss/locking',
        'real ledger/state roots/receipts/query API',
        'unknown-rule/missing-parent/trusted-history or real exclusive-lease verification',
        'second clone-host full write/ACK/sign pipeline (injection is assumption sensitivity only)',
        'async old-instance callbacks/request generations',
        'unbounded crashes/sends/views/heights',
        'Pacemaker/Handoff/fairness/liveness',
        'undetectable rollback/clone under normal assumptions',
        'F1 complete I01-I12/T01-T16 and professional review',
        'real node/wallet consensus or funds',
      ],
      sliceExclusions: configurations.every((config) => config.slice === 'prepare')
        ? [
            'COMMIT',
            'QC1 lock learning',
            'view1 entry',
            'FinalProof/commit/application/publication',
          ]
        : [],
      signatureRetrieval:
        'none; only local durable original-byte outbox resend; global signature history is checker-only',
      appliedPublication:
        'apply FlushCommit atomically writes toy state/receipt/completion/applied; caller ACK or successful restart-local verification precedes publication',
    },
    reports,
  };
  const output = JSON.stringify(report, null, 2) + '\n';
  if (options.output) {
    const destination = path.resolve(options.output);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, output, 'utf8');
  }
  process.stdout.write(output);
  process.exitCode = exitCode;
} catch (error) {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exitCode = 1;
}
