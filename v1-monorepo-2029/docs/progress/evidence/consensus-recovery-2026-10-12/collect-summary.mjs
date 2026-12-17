// Evidence collection only; this is not an additional model transition or oracle.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const names = ['final-narrow-explore', 'final-allphase-view0-explore', 'final-main-explore', 'final-witnesses', 'final-mutations', 'final-assumptions'];
const reports = [];
const sourceChecks = [];
for (const name of names) {
  const document = JSON.parse(await readFile(path.join(here, `${name}.json`), 'utf8'));
  const capturedExit = Number((await readFile(path.join(here, `${name}.exit.txt`), 'utf8')).trim());
  if (capturedExit !== document.actualExitCode) throw new Error(`Exit mismatch: ${name}`);
  for (const source of document.model.sourceHashes) {
    const body = (await readFile(path.join(root, source.path), 'utf8')).replace(/\r\n/g, '\n');
    const actual = createHash('sha256').update(body).digest('hex');
    if (actual !== source.sha256) throw new Error(`Source drift: ${name}/${source.path}`);
    sourceChecks.push({ report: `${name}.json`, ...source, actualSha256: actual, result: 'passed' });
  }
  reports.push({ file: `${name}.json`, stdout: `${name}.stdout.txt`, capturedExit, result: document.result,
    completeWithinBounds: document.completeWithinBounds, command: document.model.command,
    configurations: document.model.configurations,
    graphSummaries: document.mode === 'explore' ? document.reports.map(({ configuration, states, transitions, depth, elapsedMs, interruption, completeWithinBounds, nonvacuity }) =>
      ({ configuration, states, transitions, depth, elapsedMs, interruption, completeWithinBounds, nonvacuity })) : null,
    replaySummaries: document.mode === 'witness' ? document.reports.map((world) => ({ count: world.witnessCount, result: world.result,
      witnesses: world.results.map(({ name, steps, result }) => ({ name, steps, result })) })) :
      document.mode === 'mutations' ? document.reports.map(({ mutation, expectedAssertion, result, steps, failures }) => ({ mutation, expectedAssertion, result, steps, failures })) :
        document.mode === 'assumptions' ? document.reports[0].results.map(({ name, expectedAssertion, result, failures, trace }) => ({ name, expectedAssertion, result, steps: trace.length, failures })) : null,
  });
}
const testStdout = await readFile(path.join(here, 'final-tests.stdout.txt'), 'utf8');
const tests = { command: 'node --test tests/models/consensus/recovery/model.test.mjs', stdout: 'final-tests.stdout.txt',
  capturedExit: Number((await readFile(path.join(here, 'final-tests.exit.txt'), 'utf8')).trim()),
  count: Number(/tests (\d+)/.exec(testStdout)?.[1]), passed: Number(/pass (\d+)/.exec(testStdout)?.[1]), failed: Number(/fail (\d+)/.exec(testStdout)?.[1]) };
if (tests.capturedExit !== 0 || tests.count !== 28 || tests.passed !== 28 || tests.failed !== 0) throw new Error('Unexpected final test result');
const legacyReport = JSON.parse(await readFile(path.join(root, 'docs/progress/evidence/consensus-model-2026-10-12/final-v011-single-view.json'), 'utf8'));
const legacyChecks = [];
for (const source of legacyReport.sourceHashes.filter((item) => item.path.startsWith('tests/models/consensus/'))) {
  const body = (await readFile(path.join(root, source.path), 'utf8')).replace(/\r\n/g, '\n');
  const actual = createHash('sha256').update(body).digest('hex');
  if (actual !== source.sha256) throw new Error(`Existing SafetyCore changed: ${source.path}`);
  legacyChecks.push({ ...source, actualSha256: actual, result: 'passed' });
}
const summary = { generatedAt: new Date().toISOString(), tool: { name: 'Node.js', version: process.version },
  batch: 'F1-RECOVERY-20261012', overallStatus: 'partial; bounded local checks complete, view0/1 main exploration interrupted; full F1 remains not_run',
  sourceHashes: JSON.parse(await readFile(path.join(here, 'final-main-explore.json'), 'utf8')).model.sourceHashes,
  sourceFreshness: { result: 'passed', comparisons: sourceChecks.length, report: 'source-hash-check.json' }, tests,
  existingSafetyCoreSourceRetention: { result: 'passed', comparisons: legacyChecks.length, checks: legacyChecks, validation: 'read-only source hashes; previous model not rerun' },
  processObservation: JSON.parse(await readFile(path.join(here, 'processes.json'), 'utf8')),
  format: { stdout: 'final-format.stdout.txt', capturedExit: Number((await readFile(path.join(here, 'final-format.exit.txt'), 'utf8')).trim()) },
  reports,
  ownership: { model: 'android_statusbar agent; new tests/models/consensus/recovery files only', evidence: 'android_statusbar agent except independent review.md',
    contract: 'nuget_metadata agent', integration: 'root agent; no existing SafetyCore source changed' },
  exclusions: JSON.parse(await readFile(path.join(here, 'final-main-explore.json'), 'utf8')).model.exclusions,
};
await writeFile(path.join(here, 'source-hash-check.json'), JSON.stringify({ result: 'passed', comparisons: sourceChecks.length, checks: sourceChecks }, null, 2) + '\n');
await writeFile(path.join(here, 'run-summary.json'), JSON.stringify(summary, null, 2) + '\n');
process.stdout.write(JSON.stringify({ result: 'passed', comparisons: sourceChecks.length, tests, reports: reports.map(({ file, capturedExit, result }) => ({ file, capturedExit, result })) }, null, 2) + '\n');
