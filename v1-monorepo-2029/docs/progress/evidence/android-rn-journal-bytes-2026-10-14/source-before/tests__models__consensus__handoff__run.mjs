#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeConfig, MODEL_VERSION, MUTATIONS } from './core.mjs';
import { explore } from './checker.mjs';
import { inputMatrix, mutationProbe, nonvacuity, overlapWeightMutation } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const options = {
  mode: 'explore',
  fixtures: ['C06', 'OVERLAP', 'BOUNDARY'],
  role: 'newcomer',
  catalog: 'minimal',
  supportedR2: true,
  dataProfile: 'complete',
  maxView: 1,
  maxCrashes: 1,
  maxStates: 100000,
  maxMs: 30000,
  maxDepth: null,
  output: null,
};
try {
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === '--help') {
      process.stdout.write(
        'node tests/models/consensus/handoff/run.mjs --mode explore|witness|mutations|inputs --fixtures C06,OVERLAP,BOUNDARY,C06_BIG --role newcomer|retained|exiting --catalog minimal|all --supported-r2 true|false --data-profile complete|missing-history|missing-block|missing-execution --max-view 0|1 --max-crashes 0..3 --max-states N --max-ms N --max-depth N --output PATH\nExit 0 completed finite local checks/expected negative probes; 2 interrupted; 1 tool/invariant failure.\n',
      );
      process.exit(0);
    }
    const value = args[++index];
    if (value === undefined) throw new Error(`Missing value for ${flag}`);
    const key = {
      '--mode': 'mode',
      '--fixtures': 'fixtures',
      '--role': 'role',
      '--catalog': 'catalog',
      '--supported-r2': 'supportedR2',
      '--data-profile': 'dataProfile',
      '--max-view': 'maxView',
      '--max-crashes': 'maxCrashes',
      '--max-states': 'maxStates',
      '--max-ms': 'maxMs',
      '--max-depth': 'maxDepth',
      '--output': 'output',
    }[flag];
    if (!key) throw new Error(`Unknown flag ${flag}`);
    if (key === 'supportedR2' && !['true', 'false'].includes(value))
      throw new Error('supported-r2 must be true/false');
    options[key] =
      key === 'fixtures'
        ? value.split(',')
        : key === 'supportedR2'
          ? value === 'true'
          : ['maxView', 'maxCrashes', 'maxStates', 'maxMs', 'maxDepth'].includes(key)
            ? Number(value)
            : value;
  }
  if (!['explore', 'witness', 'mutations', 'inputs'].includes(options.mode))
    throw new Error('Unknown mode');
  if (!options.fixtures.length || new Set(options.fixtures).size !== options.fixtures.length)
    throw new Error('Duplicate/empty fixture list');
  for (const name of ['maxStates', 'maxMs'])
    if (!Number.isSafeInteger(options[name]) || options[name] < 1)
      throw new Error(`${name} must be positive integer`);
  if (
    options.maxDepth !== null &&
    (!Number.isSafeInteger(options.maxDepth) || options.maxDepth < 1)
  )
    throw new Error('maxDepth must be positive integer');
  const requested = options.fixtures.map((fixture) =>
    makeConfig({
      fixture,
      role: options.role,
      catalog: options.catalog,
      supportedR2: options.supportedR2,
      dataProfile: options.dataProfile,
      maxView: options.maxView,
      maxCrashes: options.maxCrashes,
    }),
  );
  const sources = [
    ...[
      'core.mjs',
      'checker.mjs',
      'scenarios.mjs',
      'run.mjs',
      'model.test.mjs',
      'configs.json',
      'README.md',
    ].map((name) => `tests/models/consensus/handoff/${name}`),
    'docs/protocol-freeze/consensus-state-machine.md',
    'docs/protocol-freeze/consensus-model-spec.md',
    'docs/protocol-freeze/handoff-contract.md',
  ];
  const sourceHashes = [];
  for (const name of sources) {
    const body = (await readFile(path.join(root, name), 'utf8')).replace(/\r\n/g, '\n');
    sourceHashes.push({
      path: name,
      algorithm: 'sha256-utf8-LF',
      sha256: createHash('sha256').update(body).digest('hex'),
    });
  }
  const reports =
    options.mode === 'explore'
      ? requested.map((config) =>
          explore(config, {
            maxStates: options.maxStates,
            maxMs: options.maxMs,
            maxDepth: options.maxDepth,
          }),
        )
      : options.mode === 'witness'
        ? [nonvacuity()]
        : options.mode === 'mutations'
          ? [...MUTATIONS.map(mutationProbe), overlapWeightMutation()]
          : [inputMatrix()];
  const actual = reports.flatMap((report) =>
    report.configuration
      ? [report.configuration]
      : report.results.map((item) => item.configuration),
  );
  const configurations = [
    ...new Map(actual.map((config) => [JSON.stringify(config), config])).values(),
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
        ? 'all options apply'
        : 'fixed scenario/input configurations; requested exploration bounds not used',
    model: {
      name: 'IndependentFiniteHandoff',
      version: MODEL_VERSION,
      tool: {
        name: 'Node.js stdlib DFS and enabled-edge replay',
        version: process.version,
        platform: process.platform,
        executable: process.execPath,
      },
      command: [process.execPath, ...process.argv.slice(1)],
      sourceHashes,
      configurations,
      semanticBounds: {
        hostCountPerGraph: 1,
        heights: [0, 1, 2],
        maxView: Math.max(...configurations.map((c) => c.maxView)),
        maxCrashes: Math.max(...configurations.map((c) => c.maxCrashes)),
        scope:
          'H1 old-set final proof and application; H2 readiness/eligibility only; no H2 consensus finality/application',
      },
      assumptions: [
        'trusted fixed H0 anchor and supplied history',
        'typed signature validity/no cryptographic forgery',
        'typed deterministic R1 execution/end-state correct',
        'exclusive host/key and atomic nonrollback durable images',
        'fixed positive unique-key old/new snapshots; chosen typed certificate feasibility not proven',
      ],
      exclusions: [
        'I03/signJournal/real signatures/locks/Safe1/EXIT/Pacemaker',
        'full SafetyCore/Recovery/all-host/network composition',
        'cryptographic and F2 binary wire validity',
        'real deterministic execution/ledger/fsync/WAL/IO faults',
        'empty/zero/negative/alias-key derived sets and full F4/F5 governance/migration',
        'unbounded views/heights/crashes/async old-instance callbacks',
        'long-range/snapshot/rollback trust and complete sync',
        'complete I01-I12/T01-T16 and professional review',
        'wallet/funds/real consensus and Windows build',
      ],
      proofDomain:
        'H1 every bounded view uses historical V1/R1/parent B0; strict BigInt quorum ignores self-reported weights and rejects raw duplicate/alias keys',
      transitionDomain:
        'new V2/R2 only from old-FinalProof-bound toy end-state; no extra new-set approval/governance wait',
      output:
        'EmitVoteEligibility is an irreversible abstract context/member/weight qualification atom, not a signature/vote implementation',
    },
    reports,
  };
  const body = JSON.stringify(report, null, 2) + '\n';
  if (options.output) {
    const target = path.resolve(options.output);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body, 'utf8');
  }
  process.stdout.write(body);
  process.exitCode = exitCode;
} catch (error) {
  process.stderr.write(`${error.stack ?? error}\n`);
  process.exitCode = 1;
}
