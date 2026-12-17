// Read-only source/report verification and evidence summary; not a model oracle.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const names = [
  'final-narrow-explore',
  'final-explore',
  'final-witnesses',
  'final-mutations',
  'final-inputs',
];
const digest = async (name) =>
  createHash('sha256')
    .update((await readFile(path.join(root, name), 'utf8')).replace(/\r\n/g, '\n'))
    .digest('hex');
const checks = [],
  summaries = [],
  documents = [];
for (const name of names) {
  const document = JSON.parse(await readFile(path.join(here, `${name}.json`), 'utf8'));
  const capturedExit = Number((await readFile(path.join(here, `${name}.exit.txt`), 'utf8')).trim());
  if (capturedExit !== document.actualExitCode) throw new Error(`Exit mismatch: ${name}`);
  if (document.model.sourceHashes.length !== 10)
    throw new Error(`Missing model/spec source: ${name}`);
  for (const source of document.model.sourceHashes) {
    const actualSha256 = await digest(source.path);
    if (actualSha256 !== source.sha256) throw new Error(`Source drift: ${name}/${source.path}`);
    checks.push({ report: `${name}.json`, ...source, actualSha256, result: 'passed' });
  }
  documents.push(document);
  summaries.push({
    file: `${name}.json`,
    stdout: `${name}.stdout.txt`,
    capturedExit,
    result: document.result,
    completeWithinBounds: document.completeWithinBounds,
    command: document.model.command,
    configurations: document.model.configurations,
    graphSummaries:
      document.mode === 'explore'
        ? document.reports.map(
            ({
              configuration,
              states,
              transitions,
              depth,
              elapsedMs,
              interruption,
              completeWithinBounds,
              nonvacuity,
            }) => ({
              configuration,
              states,
              transitions,
              depth,
              elapsedMs,
              interruption,
              completeWithinBounds,
              nonvacuity,
            }),
          )
        : null,
    replaySummaries:
      document.mode === 'witness'
        ? document.reports[0].results.map(({ name, steps, result }) => ({ name, steps, result }))
        : document.mode === 'mutations'
          ? document.reports.map(({ mutation, expectedAssertion, steps, result, failures }) => ({
              mutation,
              expectedAssertion,
              steps,
              result,
              failures,
            }))
          : null,
    inputMatrix:
      document.mode === 'inputs'
        ? {
            count: document.reports[0].inputCount,
            result: document.reports[0].result,
            expectedValid: document.reports[0].results.filter((input) => input.expectedValid)
              .length,
            expectedRejected: document.reports[0].results.filter((input) => !input.expectedValid)
              .length,
          }
        : null,
  });
}
const legacyChecks = [];
for (const [name, prefix] of [
  [
    'docs/progress/evidence/consensus-model-2026-10-12/final-v011-single-view.json',
    'tests/models/consensus/',
  ],
  [
    'docs/progress/evidence/consensus-recovery-2026-10-12/final-main-explore.json',
    'tests/models/consensus/recovery/',
  ],
]) {
  const document = JSON.parse(await readFile(path.join(root, name), 'utf8'));
  const sources = (document.sourceHashes ?? document.model.sourceHashes).filter((source) =>
    source.path.startsWith(prefix),
  );
  if (sources.length !== 7) throw new Error(`Unexpected prior model source count: ${name}`);
  for (const source of sources) {
    const actualSha256 = await digest(source.path);
    if (actualSha256 !== source.sha256) throw new Error(`Prior model changed: ${source.path}`);
    legacyChecks.push({ baselineReport: name, ...source, actualSha256, result: 'passed' });
  }
}
const testStdout = await readFile(path.join(here, 'final-tests.stdout.txt'), 'utf8');
const tests = {
  command: 'node --test tests/models/consensus/handoff/model.test.mjs',
  stdout: 'final-tests.stdout.txt',
  capturedExit: Number((await readFile(path.join(here, 'final-tests.exit.txt'), 'utf8')).trim()),
  count: Number(/tests (\d+)/.exec(testStdout)?.[1]),
  passed: Number(/pass (\d+)/.exec(testStdout)?.[1]),
  failed: Number(/fail (\d+)/.exec(testStdout)?.[1]),
};
if (tests.capturedExit !== 0 || tests.count !== 31 || tests.passed !== 31 || tests.failed !== 0)
  throw new Error('Unexpected final test result');
const witnesses = documents.find((d) => d.mode === 'witness').reports[0];
const mutations = documents.find((d) => d.mode === 'mutations').reports;
const sourceFreshness = {
  result: 'passed',
  comparisons: checks.length,
  report: 'source-hash-check.json',
};
const summary = {
  generatedAt: new Date().toISOString(),
  batch: 'F1-HANDOFF-20261012',
  overallStatus:
    'bounded finite checks complete; full F1/T12/T13/T14 and protocol freeze remain not_run',
  tool: documents[0].model.tool,
  sourceHashes: documents[0].model.sourceHashes,
  sourceFreshness,
  tests,
  nonvacuity: {
    legalWitnesses: witnesses.witnessCount,
    crashCutWitnesses: witnesses.results.filter((w) => w.name.startsWith('crash-cut:')).length,
    mutationCounterexamples: mutations.length,
    enabledReplayEdges:
      witnesses.results.reduce((sum, w) => sum + w.trace.length, 0) +
      mutations.reduce((sum, m) => sum + m.trace.length, 0),
    validation:
      'enabled-edge replay plus independent checker; not all-host consensus or production implementation',
  },
  priorModelRetention: {
    result: 'passed',
    comparisons: legacyChecks.length,
    checks: legacyChecks,
    validation: 'read-only LF hash comparison; no previous graph/test rerun',
  },
  format: {
    stdout: 'final-format.stdout.txt',
    capturedExit: Number((await readFile(path.join(here, 'final-format.exit.txt'), 'utf8')).trim()),
  },
  processObservation: JSON.parse(await readFile(path.join(here, 'processes.json'), 'utf8')),
  reports: summaries,
  assumptions: documents[0].model.assumptions,
  exclusions: documents[0].model.exclusions,
  ownership: {
    model: 'android_statusbar agent; new tests/models/consensus/handoff/ only',
    evidence: 'android_statusbar agent except independent review.md',
    contract: 'nuget_metadata agent',
    integration:
      'root agent; no existing model, candidate/spec, global package/manifest/current/log modified by model agent',
  },
};
if (summary.format.capturedExit !== 0) throw new Error('Final format failure');
await writeFile(
  path.join(here, 'source-hash-check.json'),
  JSON.stringify({ result: 'passed', comparisons: checks.length, checks }, null, 2) + '\n',
);
await writeFile(path.join(here, 'run-summary.json'), JSON.stringify(summary, null, 2) + '\n');
process.stdout.write(
  JSON.stringify(
    {
      result: 'passed',
      sourceComparisons: checks.length,
      priorSourceComparisons: legacyChecks.length,
      tests,
      reports: summaries.map(({ file, capturedExit, result, completeWithinBounds }) => ({
        file,
        capturedExit,
        result,
        completeWithinBounds,
      })),
      nonvacuity: summary.nonvacuity,
      processObservation: summary.processObservation,
    },
    null,
    2,
  ) + '\n',
);
