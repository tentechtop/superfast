import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { runChecks } from './model.test.mjs';
const output = process.argv[2];
if (!output)
  throw new Error(
    'usage: node tests/models/consensus/composed-handoff-recovery/run.mjs NEW_OUTPUT_DIRECTORY',
  );
const directory = resolve(output);
mkdirSync(directory, { recursive: true });
const config = JSON.parse(readFileSync(new URL('./configs.json', import.meta.url), 'utf8'));
const started = performance.now();
const report = {
  runtime: {
    execPath: process.execPath,
    version: process.version,
    platform: process.platform,
    arch: process.arch,
    argv: process.argv,
  },
  startedAt: new Date().toISOString(),
  ...runChecks(config),
  elapsedMs: performance.now() - started,
  scope:
    'offline two-component scheduled composition;no SafetyCore,wire,real IO/crypto/node/P2P/finality/professional approval',
  fullProtocolFrozen: false,
  fundsEnabled: false,
  milestoneCompleted: false,
};
writeFileSync(join(directory, 'results.json'), JSON.stringify(report, null, 2) + '\n', {
  flag: 'wx',
});
console.log(
  JSON.stringify(
    {
      result: report.result,
      runtime: report.runtime,
      matrices: report.matrices.map(
        ({ name, result, records, cuts, maxDepth, totalSteps, elapsedMs, reason }) => ({
          name,
          result,
          replays: records.length,
          cuts: cuts?.length,
          maxDepth,
          totalSteps,
          elapsedMs,
          reason,
        }),
      ),
      cases: report.cases.map(({ name, result, error }) => ({ name, result, error })),
      counterexamples: report.counterexamples.map(
        ({ name, steps, violations, correctConsumerRejectedAt }) => ({
          name,
          steps,
          violations,
          correctConsumerRejectedAt,
        }),
      ),
      elapsedMs: report.elapsedMs,
    },
    null,
    2,
  ),
);
process.exitCode = report.result === 'passed' ? 0 : report.result === 'interrupted' ? 2 : 1;
