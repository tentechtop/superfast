import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  CONTEXT,
  MUTATIONS,
  exactWeight,
  initialState,
  makeConfig,
  qc1Id,
  safe1,
  stateKey,
  statement,
  strictQuorum,
  transitions,
  verifyCertificate,
} from './core.mjs';
import { explore } from './checker.mjs';
import { mutationProbe, nonvacuity, replay, replayState } from './scenarios.mjs';

const matrix = JSON.parse(await readFile(new URL('./configs.json', import.meta.url), 'utf8'));
const config = (id = 'C01', maxView = 2, mutation = null) =>
  makeConfig(
    matrix.configurations.find((entry) => entry.id === id),
    maxView,
    mutation,
  );

test('configuration rejects invalid weights, members, bound and Byzantine assumption', () => {
  for (const weights of [
    ['0', '1', '1', '1'],
    ['1.5', '1', '1', '1'],
    ['-1', '1', '1', '1'],
  ])
    assert.throws(() => makeConfig({ weights, byzantine: [4] }));
  assert.throws(() => makeConfig({ weights: ['2', '2', '1', '1'], byzantine: [3, 4] }), /3F<W/);
  assert.throws(() => makeConfig({ weights: ['1', '1', '1', '1'], byzantine: [5] }));
  assert.throws(() => config('C01', 3));
});

test('exact integer weighted quorum rejects 2/3 and repeated/aliased member IDs', () => {
  const unequal = config('C02');
  assert.equal(strictQuorum(unequal, [2, 3, 4]), false);
  assert.equal(strictQuorum(unequal, [1, 2]), true);
  const boundary = config('C04');
  assert.equal(exactWeight(boundary, [1, 2]), 4n);
  assert.equal(strictQuorum(boundary, [1, 2]), false);
  assert.equal(strictQuorum(boundary, [1, 2, 3]), true);
  assert.equal(strictQuorum(boundary, [4, 4, 4, 4, 4, 4]), false);
  assert.equal(strictQuorum(boundary, [1, 'alias-of-1', 2]), false);
  const huge = makeConfig({
    weights: ['9007199254740993', '9007199254740993', '9007199254740993', '1'],
    byzantine: [4],
  });
  assert.equal(huge.total, 27021597764222980n);
  assert.equal(exactWeight(huge, [1, 2, 4]), 18014398509481987n);
});

test('typed proof validation rejects incorrect context/phase/view/id and raw duplicate packets', () => {
  const cfg = config();
  const proposition = statement('PREPARE', 0, 1);
  const proof = {
    statement: proposition,
    signatures: [1, 2, 4].map((signer) => ({ signer, statement: proposition })),
  };
  assert.equal(verifyCertificate(cfg, proof, proposition), true);
  const duplicates = {
    statement: proposition,
    signatures: [4, 4, 4].map((signer) => ({
      signer,
      alias: 'another-packet',
      statement: proposition,
    })),
  };
  assert.equal(verifyCertificate(cfg, duplicates, proposition), false);
  for (const key of Object.keys(CONTEXT)) {
    const bad = statement('PREPARE', 0, 1, { ...CONTEXT, [key]: 'WRONG' });
    assert.equal(
      verifyCertificate(
        cfg,
        { statement: bad, signatures: [1, 2, 4].map((signer) => ({ signer, statement: bad })) },
        proposition,
      ),
      false,
    );
  }
  assert.equal(verifyCertificate(cfg, proof, statement('PREPARE', 1, 1)), false);
  assert.equal(verifyCertificate(cfg, proof, statement('COMMIT', 0, 1)), false);
  const second = statement('COMMIT', 0, 1);
  const wrongId = { ...second, qc1Id: 'wrong-subset-dependent-id' };
  assert.equal(
    verifyCertificate(
      cfg,
      {
        statement: wrongId,
        signatures: [1, 2, 4].map((signer) => ({ signer, statement: wrongId })),
      },
      second,
    ),
    false,
  );
  const alternateSubset = {
    statement: proposition,
    signatures: [1, 3, 4].map((signer) => ({ signer, statement: proposition })),
  };
  assert.equal(verifyCertificate(cfg, alternateSubset, proposition), true);
  assert.notEqual(qc1Id(0, 1), qc1Id(1, 1));
});

test('v0.1.1: future QC1 does not raise a receiver lock before legal entry', () => {
  const cfg = config();
  const late = nonvacuity(cfg).witnesses[2];
  const end = late.actions.findIndex((action) => action.type === 'BuildQC1' && action.view === 2);
  const state = replayState(cfg, late.actions.slice(0, end + 1));
  assert.equal(state.view[0], 0);
  assert.equal(state.lock[0], 1); // A at view zero, not future view two.
  assert.equal(
    [...transitions(cfg, state)].some(
      ({ action }) => action.type === 'LearnQC1' && action.node === 1 && action.view === 2,
    ),
    false,
  );
});

test('v0.1.1: a persisted first intent cannot sign after a new conflicting lock', () => {
  const cfg = config();
  const requested = [];
  for (const target of [1, 2]) {
    for (const node of [1, 2, 3])
      requested.push({ type: 'PersistExit', node, target }, { type: 'SignExit', node, target });
    requested.push({ type: 'BuildTC', target });
    for (const node of [1, 2, 3]) requested.push({ type: 'EnterView', node, target });
  }
  requested.push({ type: 'PersistVote1Intent', node: 1, view: 2, block: 1, justify: 0 });
  for (const node of [2, 3])
    requested.push(
      { type: 'PersistVote1Intent', node, view: 2, block: 2, justify: 0 },
      { type: 'SignVote1', node, view: 2, block: 2 },
    );
  requested.push(
    { type: 'BuildQC1', view: 2, block: 2 },
    { type: 'LearnQC1', node: 1, view: 2, block: 2 },
  );
  const trace = replay(cfg, requested);
  const state = replayState(cfg, trace.actions);
  assert.equal(state.j1[2], 1); // The original A intention is retained.
  assert.equal(state.s1[2], 0);
  assert.equal(
    [...transitions(cfg, state)].some(
      ({ action }) => action.type === 'SignVote1' && action.node === 1 && action.view === 2,
    ),
    false,
  );
});

test('Safe1 rejects BASE lock change and requires strictly higher matching justification', () => {
  const state = initialState(config());
  state.lock[0] = 1; // A, view 0.
  assert.equal(safe1(state, 0, 1, 2, 0), false);
  assert.equal(safe1(state, 0, 1, 1, 0), true);
  state.qc1 = (1 << 1) | (1 << 3); // B, view 0 and view 1.
  assert.equal(safe1(state, 0, 1, 2, 2), false);
  assert.equal(safe1(state, 0, 2, 2, 4), true);
  assert.equal(safe1(state, 0, 1, 2, 4), false);
});

test('state deduplication includes all signed/journal/QC/lock/EXIT/proposal histories', () => {
  const state = initialState(config());
  const original = stateKey(state);
  for (const [key, value] of Object.entries(state)) {
    const changed = structuredClone(state);
    if (Array.isArray(value)) changed[key][0] = 1;
    else changed[key] = 1;
    assert.notEqual(stateKey(changed), original, key);
  }
});

for (const { id } of matrix.configurations) {
  test(`${id}: actual nonvacuity traces cover both blocks, views, EXIT, late proof, phase-two-only signer and abstract commits`, () => {
    const cfg = config(id);
    const report = nonvacuity(cfg);
    assert.equal(report.result, 'passed_within_scope');
    assert.deepEqual(report.reachedViews, [0, 1, 2]);
    assert.equal(report.allHonestAbstractApplied, true);
    for (const witness of report.witnesses)
      assert.doesNotThrow(() => replayState(cfg, witness.actions));
    const normal = report.witnesses[0];
    const phaseOneSigners = normal.actions
      .filter((action) => action.type === 'SignVote1')
      .map((action) => action.node);
    assert.equal(phaseOneSigners.includes(3), false);
    assert.equal(
      normal.actions.some((action) => action.type === 'SignVote2' && action.node === 3),
      true,
    );
    assert.equal(
      report.witnesses[2].finalState.nodes.some((node) => node.boundReached),
      true,
    );
    const late = report.witnesses[3];
    assert.equal(late.oldSecondSignatureEnabled, false);
    const after = replayState(cfg, late.actions);
    assert.equal(
      [...transitions(cfg, after)].some(
        ({ action }) => action.type === 'SignVote2' && action.view === 0,
      ),
      false,
    );
  });
}

for (const [mutation, invariant] of Object.entries(MUTATIONS)) {
  test(`mutation ${mutation}: reachable trace triggers ${invariant}`, () => {
    const cfg = config(mutation === 'quorum-ge' ? 'C04' : 'C01', 2, mutation);
    const report = mutationProbe(cfg);
    assert.equal(report.result, 'counterexample_found');
    assert.equal(report.error.invariant, invariant);
    assert.equal(
      replay(
        cfg,
        report.actions.map(({ rawSigners, qc1Id, ...action }) => action),
        { stopOnViolation: true },
      ).error.invariant,
      invariant,
    );
  });
}

test('state/depth interruption cannot be represented as completed or passed', () => {
  const report = explore(config('C01'), { maxStates: 1, maxMs: 10000 });
  assert.equal(report.result, 'interrupted');
  assert.equal(report.completeWithinBounds, false);
  assert.equal(report.interruptionReason, 'state_budget');
  const depth = explore(config('C01', 0), { maxStates: 100000, maxMs: 10000, maxDepth: 1 });
  assert.equal(depth.result, 'interrupted');
  assert.equal(depth.interruptionReason, 'depth_budget');
  assert.equal(depth.completeWithinBounds, false);
});
