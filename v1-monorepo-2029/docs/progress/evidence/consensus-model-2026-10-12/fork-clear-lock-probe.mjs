import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  describeState,
  initialState,
  makeConfig,
  transitions,
  violation,
} from '../../../../tests/models/consensus/core.mjs';

// A bounded black-box trace of the standalone model, never a real node/ledger.
// The broken run deliberately continues the already detected I07 event to
// demonstrate its downstream I01 consequence. Normal exploration stops at I07.
if (process.argv.length !== 2) throw new Error('This fixed evidence probe takes no arguments.');
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');
const started = performance.now();
const first = (nodes, view, block) => nodes.flatMap((node) => [
  { type: 'PersistVote1Intent', node, view, block },
  { type: 'SignVote1', node, view, block },
]);
const second = (nodes, view, block) => nodes.flatMap((node) => [
  { type: 'LearnQC1', node, view, block },
  { type: 'PersistVote2Intent', node, view, block },
  { type: 'SignVote2', node, view, block },
]);
const requestedActions = [
  { type: 'LeaderPropose', view: 0, block: 1 },
  ...first([1, 2], 0, 1),
  { type: 'BuildQC1', view: 0, block: 1 },
  ...second([1, 2], 0, 1),
  { type: 'BuildQC2', view: 0, block: 1 },
  { type: 'VerifyFinal', node: 2, view: 0, block: 1 },
  { type: 'CommitAbstract', node: 2, block: 1 },
  ...[1, 3].flatMap((node) => [
    { type: 'PersistExit', node, target: 1 },
    { type: 'SignExit', node, target: 1 },
  ]),
  { type: 'BuildTC', target: 1 },
  ...[1, 3].map((node) => ({ type: 'EnterView', node, target: 1 })),
  { type: 'LeaderPropose', node: 3, view: 1, block: 2 },
  ...first([1, 3], 1, 2),
  { type: 'BuildQC1', view: 1, block: 2 },
  ...second([1, 3], 1, 2),
  { type: 'BuildQC2', view: 1, block: 2 },
  { type: 'VerifyFinal', node: 1, view: 1, block: 2 },
];
assert.equal(requestedActions.length, 36);

function replay(mutation) {
  const config = makeConfig({
    id: 'C01',
    weights: ['1', '1', '1', '1'],
    byzantine: [4],
  }, 2, mutation);
  let state = initialState(config);
  const initial = describeState(config, state);
  const enabledActions = [];
  const violations = [];
  for (let index = 0; index < requestedActions.length; index += 1) {
    const requested = requestedActions[index];
    const selected = [...transitions(config, state)].find(({ action }) =>
      Object.entries(requested).every(([key, value]) => action[key] === value),
    );
    if (!selected) {
      return {
        mutation,
        result: 'requested_action_disabled',
        disabledAt: index + 1,
        disabledAction: requested,
        initialState: initial,
        enabledActions,
        violations,
        finalState: describeState(config, state),
      };
    }
    const error = violation(config, state, selected.state, selected.action);
    enabledActions.push(selected.action);
    if (error) {
      violations.push({
        step: index + 1,
        error,
        action: selected.action,
        before: describeState(config, state),
        after: describeState(config, selected.state),
      });
      if (mutation !== 'timeout-clear-lock' || !['I07', 'I01'].includes(error.invariant)) {
        throw new Error(`Unexpected invariant failure: ${JSON.stringify(error)}`);
      }
    }
    state = selected.state;
  }
  return {
    mutation,
    result: 'enabled_trace_replayed',
    initialState: initial,
    enabledActions,
    violations,
    finalState: describeState(config, state),
  };
}

const normal = replay(null);
const broken = replay('timeout-clear-lock');
assert.equal(normal.disabledAt, 24);
assert.deepEqual(normal.disabledAction, {
  type: 'PersistVote1Intent', node: 1, view: 1, block: 2,
});
assert.equal(normal.violations.length, 0);
assert.equal(normal.finalState.nodes.find((node) => node.id === 1).lock.block, 'A');
assert.equal(broken.enabledActions.length, 36);
assert.deepEqual(broken.violations.map(({ step, error }) => [step, error.invariant]), [
  [16, 'I07'], [36, 'I01'],
]);
assert.equal(broken.finalState.nodes.find((node) => node.id === 1).final, 'B');
assert.equal(broken.finalState.nodes.find((node) => node.id === 2).final, 'A');

const sourcePaths = [
  ...['core.mjs', 'checker.mjs', 'scenarios.mjs', 'run.mjs', 'model.test.mjs', 'configs.json', 'README.md']
    .map((name) => `tests/models/consensus/${name}`),
  'docs/protocol-freeze/consensus-state-machine.md',
  'docs/protocol-freeze/consensus-model-spec.md',
  'docs/progress/evidence/consensus-model-2026-10-12/fork-clear-lock-probe.mjs',
];
const report = {
  schemaVersion: 1,
  result: 'expected_model_fork_and_normal_refusal_replayed',
  tool: { name: 'Node.js bounded enabled-action probe', version: process.version },
  recordedAt: new Date().toISOString(),
  command: [process.execPath, ...process.argv.slice(1)],
  elapsedMs: performance.now() - started,
  sourceHashMode: 'SHA256 of UTF-8 source normalized to LF',
  sourceHashes: sourcePaths.map((path) => ({
    path,
    sha256: createHash('sha256')
      .update(readFileSync(resolve(root, path), 'utf8').replaceAll('\r\n', '\n'))
      .digest('hex'),
  })),
  scope: 'C01 fixed H=1, A/B, views 0..1 within standalone SafetyCore; no real chain, keys, ledger or general safety proof',
  exploration: 'not_run; one fixed trace and its normal counterpart, not an exhaustive mutation space',
  continuation: 'Broken trace deliberately continues the expected I07 lock-clear violation at step 16 to find I01 at step 36. The six default mutation probes still stop at their first matching invariant.',
  requestedActions,
  broken,
  normal,
};
const output = resolve(here, 'fork-clear-lock.json');
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  result: report.result,
  output,
  actualEnabledBrokenActions: broken.enabledActions.length,
  brokenViolations: broken.violations.map(({ step, error }) => ({ step, invariant: error.invariant })),
  normalDisabledAt: normal.disabledAt,
  normalDisabledAction: normal.disabledAction,
}, null, 2));
