#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MODEL_VERSION, MUTATIONS, makeConfig } from './core.mjs';
import { explore } from './checker.mjs';
import { mutationProbe, nonvacuity } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const options = {
  configurations: ['C01', 'C02', 'C04'],
  maxView: 2,
  maxStates: 100000,
  maxMs: 30000,
  maxDepth: null,
  mode: 'explore',
  output: null,
  mutation: null,
};
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index += 1) {
  const flag = args[index];
  if (flag === '--help') {
    process.stdout.write(
      'node tests/models/consensus/run.mjs [--configs C01,C02,C04] [--max-view 0..2] [--max-states N] [--max-ms N] [--max-depth N] [--mode explore|witness|mutations] [--mutation NAME] [--output PATH]\nExit: 0 completed local check; 2 interrupted exploration; 1 invariant/tool failure. Mutations mode exits 0 only when expected counterexamples are found.\n',
    );
    process.exit(0);
  }
  const value = args[++index];
  if (value === undefined) throw new Error(`Missing value for ${flag}`);
  switch (flag) {
    case '--configs':
      options.configurations = value.split(',');
      break;
    case '--max-view':
      options.maxView = Number(value);
      break;
    case '--max-states':
      options.maxStates = Number(value);
      break;
    case '--max-ms':
      options.maxMs = Number(value);
      break;
    case '--max-depth':
      options.maxDepth = Number(value);
      break;
    case '--mode':
      options.mode = value;
      break;
    case '--output':
      options.output = path.resolve(value);
      break;
    case '--mutation':
      options.mutation = value;
      break;
    default:
      throw new Error(`Unknown option: ${flag}`);
  }
}
for (const key of ['maxStates', 'maxMs', 'maxDepth']) {
  if (options[key] !== null && (!Number.isSafeInteger(options[key]) || options[key] <= 0))
    throw new Error(`Invalid ${key}`);
}
if (!['explore', 'witness', 'mutations'].includes(options.mode)) throw new Error('Invalid mode.');
const matrix = JSON.parse(await readFile(path.join(here, 'configs.json'), 'utf8'));
const sourcePaths = [
  'core.mjs',
  'checker.mjs',
  'scenarios.mjs',
  'run.mjs',
  'model.test.mjs',
  'configs.json',
  'README.md',
].map((name) => `tests/models/consensus/${name}`);
sourcePaths.push(
  'docs/protocol-freeze/consensus-state-machine.md',
  'docs/protocol-freeze/consensus-model-spec.md',
);
const sourceHashes = await Promise.all(
  sourcePaths.map(async (relativePath) => ({
    path: relativePath,
    sha256: createHash('sha256')
      .update((await readFile(path.join(root, relativePath), 'utf8')).replace(/\r\n/g, '\n'))
      .digest('hex'),
  })),
);
const specificationInputs = await Promise.all(
  [
    'docs/protocol-freeze/consensus-state-machine.md',
    'docs/protocol-freeze/consensus-model-spec.md',
  ].map(async (relativePath) => ({
    path: relativePath,
    title: (await readFile(path.join(root, relativePath), 'utf8')).split(/\r?\n/)[0],
  })),
);
const reports = [];
if (options.mode === 'mutations') {
  const mutations = options.mutation ? [options.mutation] : Object.keys(MUTATIONS);
  for (const mutation of mutations) {
    const id = mutation === 'quorum-ge' ? 'C04' : 'C01';
    const config = makeConfig(
      matrix.configurations.find((entry) => entry.id === id),
      options.maxView,
      mutation,
    );
    const start = performance.now();
    const probe = mutationProbe(config);
    reports.push({
      configuration: id,
      completeWithinBounds: false,
      exploration: 'not_run; reachable counterexample probe only',
      uniqueStateCount: probe.actions.length + 1,
      maxReachedDepth: probe.actions.length,
      elapsedMs: Math.round(performance.now() - start),
      ...probe,
    });
  }
} else {
  for (const id of options.configurations) {
    const input = matrix.configurations.find((entry) => entry.id === id);
    if (!input) throw new Error(`Unknown configuration: ${id}`);
    const config = makeConfig(input, options.maxView, options.mutation);
    if (options.mutation && options.mode === 'witness')
      throw new Error('Normal witnesses cannot run with mutations.');
    reports.push(
      options.mode === 'witness'
        ? {
            configuration: id,
            exploration: 'not_run',
            completeWithinBounds: false,
            nonvacuity: nonvacuity(config),
          }
        : {
            ...explore(config, options),
            ...(options.mutation ? {} : { nonvacuity: nonvacuity(config) }),
          },
    );
  }
}
const failed = reports.some(
  (report) => report.result === 'counterexample_found' && options.mode !== 'mutations',
);
const interrupted = reports.some((report) => report.result === 'interrupted');
const report = {
  schemaVersion: 1,
  model: 'SafetyCore finite explicit state exploration',
  modelVersion: MODEL_VERSION,
  tool: {
    name: 'Node.js standard library depth-first checker',
    version: process.version,
    platform: process.platform,
    architecture: process.arch,
  },
  generatedAt: new Date().toISOString(),
  command: [process.execPath, ...process.argv.slice(1)],
  sourceHashMode: 'SHA256 of UTF-8 source normalized to LF',
  sourceHashes,
  specificationInputs,
  options,
  result: failed
    ? 'counterexample_found'
    : interrupted
      ? 'interrupted'
      : options.mode === 'mutations'
        ? 'expected_counterexamples_found'
        : options.mode === 'witness'
          ? 'witnesses_replayed'
          : 'passed_within_bounds',
  fullF1Acceptance: 'not_run',
  assertions: [
    'I01 single-height receivers',
    'I02 phase guards and cross-phase same block',
    'I03 intent-before-sign and lock-before-second-sign; no actual disk',
    'I04 strict unique integer historical-set quorum',
    'I05 matched phase-one/phase-two proof',
    'I06 view/EXIT/lock monotonicity and no new old vote',
    'I07 Safe1 and no lock clear on timeout/TC',
    'abstract final/apply correspondence only',
  ],
  exclusions: [
    'Full reachable three-view space if any report is interrupted',
    'Actual message multiset multiplicities and bounded wire/resources',
    'Production BLS/signature/encoding; typed unforgeable atoms only',
    'Crash/restart/rollback, durable disk semantics and all T07 positions',
    'GST, clocks, STATUS, fast/slow handover gates, fairness and liveness',
    'Multiple heights, validator/rule transition and I08-I12 in full',
    'F2/F4/F5/F7/F8 integrations, full T01-T16 matrix, weighted induction, original manuscript and professional review',
    'Real node, wallet, chain, signing or ledger implementation',
  ],
  abstraction: {
    byzantine:
      'All Byzantine vote/EXIT atoms may exist initially and be revealed selectively; honest atoms cannot be forged.',
    network:
      'Historical signed atoms and built certificates stay available. Each receiver may consume any available matching proof independently or never consume it. Delay/drop/repetition are stuttering or omitted delivery, with no fairness or synchrony assumption. This is a safety over-approximation, not a message-multiset equivalence or liveness model.',
    timing:
      'Leader gate opened nondeterministically on entry; no claim about fast/slow handover or timeouts.',
    stateReduction:
      'Only valid, complete fixed-parent A/B blocks; identical logical QC propositions merge signer subsets after independent weight checks; no old signed/journal/QC history is pruned.',
    commit:
      'CommitAbstract records accepted block only, with no execution, ledger, receipts, storage or height transition.',
  },
  reports,
};
if (options.output) await writeFile(options.output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
process.stdout.write(
  `${JSON.stringify({ result: report.result, modelVersion: report.modelVersion, reports: reports.map((entry) => ({ configuration: entry.configuration, result: entry.result ?? entry.nonvacuity?.result, completeWithinBounds: entry.completeWithinBounds, uniqueStateCount: entry.uniqueStateCount, examinedTransitionCount: entry.examinedTransitionCount, maxReachedDepth: entry.maxReachedDepth, elapsedMs: entry.elapsedMs, interruptionReason: entry.interruptionReason, mutation: entry.mutation, invariant: entry.error?.invariant, nonvacuity: entry.nonvacuity?.result })), output: options.output, fullF1Acceptance: report.fullF1Acceptance }, null, 2)}\n`,
);
process.exitCode = failed ? 1 : interrupted ? 2 : 0;
