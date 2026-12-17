import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  actions,
  admitFinal,
  admitQC,
  fixture,
  initialState,
  makeConfig,
  MUTATIONS,
  proofCatalog,
  select,
  transition,
} from './core.mjs';
import { explore, proofViolations } from './checker.mjs';
import {
  appliedPrefix,
  apply,
  enable,
  final,
  inputMatrix,
  intent,
  mutationProbe,
  nonvacuity,
  overlapWeightMutation,
  persistTransition,
  publish,
  readyPrefix,
  recover,
  replay,
  verifyExecution,
  verifyTransition,
  vote,
} from './scenarios.mjs';

test('35 nonempty admission/recovery/sync/upgrade witnesses including 15 crash gaps', () => {
  const report = nonvacuity();
  assert.equal(report.result, 'passed');
  assert.equal(report.witnessCount, 35);
  assert.equal(report.results.filter((r) => r.name.startsWith('crash-cut:')).length, 15);
});
for (const mutation of MUTATIONS)
  test(`enabled mutation counterexample: ${mutation}`, () => {
    const report = mutationProbe(mutation);
    assert.equal(report.result, 'passed');
    assert.ok(
      report.failures.some((failure) =>
        failure.violations.some((v) => v.id === report.expectedAssertion),
      ),
    );
    if (['early-h2', 'volatile-transition', 'ignore-unsupported', 'leader-list'].includes(mutation))
      assert.ok(report.finalState.outputs.some((out) => out.height === 2));
  });
test('shared old keys below old quorum do not acquire old authority from new weights', () => {
  const config = makeConfig({ fixture: 'OVERLAP' });
  const p = proofCatalog(config).find((p) => p.id === 'new-weights-old-signers').proof;
  assert.equal(admitFinal(config, p), false);
  assert.equal(
    admitFinal(makeConfig({ fixture: 'OVERLAP', mutation: 'new-set-for-old-proof' }), p),
    true,
  );
  assert.equal(overlapWeightMutation().result, 'passed');
});
test('268 typed raw inputs match independent mathematical/domain facts', () => {
  const report = inputMatrix();
  assert.equal(report.inputCount, 268);
  assert.equal(report.result, 'passed');
});
test('exact Y4/W6 is rejected despite self-reported weight; Y5 is accepted', () => {
  const config = makeConfig({ fixture: 'BOUNDARY' });
  const low = proofCatalog(config).find((p) => p.id === 'exact-two-thirds').proof;
  const high = proofCatalog(config).find((p) => p.id === 'valid-v0').proof;
  assert.equal(admitQC(config, low.qc1, 0, 'PREPARE'), false);
  assert.equal(admitQC(config, low.qc2, 0, 'COMMIT'), false);
  assert.equal(admitFinal(config, high), true);
  assert.ok(proofViolations(config, low).some((v) => v.id === 'I04'));
});
test('actual QC admission uses exact preset integer weights above 2^53', () => {
  const config = makeConfig({ fixture: 'C06_BIG' });
  const f = fixture(config);
  const p = proofCatalog(config).find((p) => p.id === 'valid-v0').proof;
  const selected = p.qc1.votes.reduce(
    (sum, v) => sum + BigInt(f.old.find((m) => m.key === v.keyId).weight),
    0n,
  );
  const total = f.old.reduce((sum, m) => sum + BigInt(m.weight), 0n);
  assert.equal(selected, 63050394783186951n);
  assert.equal(total, 90071992547409930n);
  assert.ok(total > BigInt(Number.MAX_SAFE_INTEGER));
  assert.equal(admitQC(config, p.qc1, 0, 'PREPARE'), true);
  assert.equal(admitQC(config, p.qc2, 0, 'COMMIT'), true);
  assert.deepEqual(proofViolations(config, p), []);
});
test('raw duplicate and alias key inputs cannot inflate old stake', () => {
  const config = makeConfig();
  for (const name of ['duplicate-key', 'key-alias'])
    assert.equal(admitFinal(config, proofCatalog(config).find((p) => p.id === name).proof), false);
});
test('both phases, view, block and logical qc1ID are matched', () => {
  const config = makeConfig();
  for (const name of [
    'qc2-only',
    'qc1-only',
    'different-view',
    'different-block',
    'wrong-qc1-id',
    'wrong-phase',
  ])
    assert.equal(admitFinal(config, proofCatalog(config).find((p) => p.id === name).proof), false);
});
test('network/genesis/rules/set/height/parent/signature domains stay isolated', () => {
  const config = makeConfig();
  for (const name of [
    'wrong-network',
    'wrong-genesis',
    'wrong-rules',
    'wrong-setId',
    'wrong-height',
    'wrong-parent',
    'mixed-domains',
    'forged-typed-signature',
  ])
    assert.equal(admitFinal(config, proofCatalog(config).find((p) => p.id === name).proof), false);
});
test('toy malformed API inputs reject without throwing; not a F2 wire parser claim', () => {
  const config = makeConfig();
  const base = proofCatalog(config).find((p) => p.id === 'valid-v0').proof;
  for (const qc of [
    null,
    {},
    { ...base.qc1, votes: null },
    { ...base.qc1, votes: [] },
    { ...base.qc1, votes: [null] },
    { ...base.qc1, votes: [{ ...base.qc1.votes[0], domain: null }] },
  ])
    assert.equal(admitQC(config, qc, 0, 'PREPARE'), false);
  const missing = structuredClone(base);
  delete missing.executedEndState;
  assert.equal(admitFinal(config, missing), false);
  assert.ok(proofViolations(config, missing).length > 0);
  assert.equal(admitFinal(config, null), false);
});
test('typed validity requires literal true in admission and independent facts', () => {
  const config = makeConfig();
  const base = proofCatalog(config).find((p) => p.id === 'valid-v0').proof;
  for (const value of [1, 'true']) {
    const block = structuredClone(base);
    block.block.typedBlockValid = value;
    assert.equal(admitFinal(config, block), false);
    assert.ok(proofViolations(config, block).some((v) => v.id === 'I10'));
    const signature = structuredClone(base);
    signature.qc1.votes[0].typedSignatureValid = value;
    assert.equal(admitFinal(config, signature), false);
    assert.ok(proofViolations(config, signature).some((v) => v.id === 'I11'));
  }
});
for (const corruption of ['missing-proof', 'bad-receipt', 'unknown-proof'])
  test(`synthetic corrupt image recovery halts: ${corruption}`, () => {
    const config = makeConfig();
    const s = initialState(config);
    s.mode = 'recovering';
    s.disk = {
      proof:
        corruption === 'missing-proof'
          ? null
          : corruption === 'unknown-proof'
            ? 'unknown-proof-id'
            : 'valid-v0',
      intent: true,
      applied: true,
      receipt: corruption !== 'bad-receipt',
      complete: true,
      historyR1: true,
      transition: 'expected',
      head: 1,
    };
    s.caller = structuredClone(s.disk);
    const after = transition(s, select(s, config, { type: 'RestartVerify' }), config);
    assert.equal(after.mode, 'halted');
    assert.equal(
      actions(after, config).some((a) =>
        ['EnableH2', 'EmitVoteEligibility', 'PublishApplied'].includes(a.type),
      ),
      false,
    );
  });
test('H1 complete proof alone does not expose applied H1 or enable H2', () => {
  const config = makeConfig();
  const report = replay(config, [final(), verifyExecution]);
  assert.equal(report.finalState.disk.head, 0);
  assert.equal(report.finalState.effects, 0);
  assert.equal(
    actions(report.finalState, config).some((a) => ['EnableH2', 'PublishApplied'].includes(a.type)),
    false,
  );
});
test('apply flush without caller ACK cannot publish until successful restart recheck', () => {
  const config = makeConfig();
  const before = replay(config, [final(), ...intent, verifyExecution, ...apply.slice(0, 2)]);
  assert.equal(before.finalState.disk.applied, true);
  assert.equal(before.finalState.caller.applied, false);
  assert.equal(
    actions(before.finalState, config).some((a) => ['EnableH2', 'PublishApplied'].includes(a.type)),
    false,
  );
  const after = replay(config, [
    final(),
    ...intent,
    verifyExecution,
    ...apply.slice(0, 2),
    ...recover,
    publish,
  ]);
  assert.equal(after.failures.length, 0);
  assert.equal(after.finalState.effects, 1);
  assert.equal(after.finalState.published, true);
});
test('unacked transition survives flush/crash and enables only after restart verification', () => {
  const config = makeConfig();
  const prefix = [...appliedPrefix(), verifyTransition, ...persistTransition.slice(0, 2)];
  const before = replay(config, prefix);
  assert.equal(before.finalState.disk.transition, 'expected');
  assert.equal(before.finalState.caller.transition, null);
  assert.equal(
    actions(before.finalState, config).some((a) => a.type === 'EnableH2'),
    false,
  );
  const after = replay(config, [...prefix, ...recover, enable, vote(2)]);
  assert.equal(after.failures.length, 0);
  assert.equal(after.finalState.outputs.length, 1);
});
test('new members do not backfill H1 and exiting members cannot emit H2', () => {
  const fresh = makeConfig();
  const s = replay(fresh, [verifyExecution]).finalState;
  assert.equal(
    actions(s, fresh).some((a) => a.type === 'EmitVoteEligibility' && a.height === 1),
    false,
  );
  const old = makeConfig({ role: 'exiting' });
  const after = replay(old, [verifyExecution, vote(1), ...readyPrefix(), enable]);
  assert.equal(after.failures.length, 0);
  assert.equal(after.finalState.enabledH2, true);
  assert.equal(
    actions(after.finalState, old).some((a) => a.type === 'EmitVoteEligibility' && a.height === 2),
    false,
  );
});
test('same retained key has old and new historical weight in each bounded view', () => {
  const r = nonvacuity().results.find((r) => r.name.startsWith('OVERLAP:retained-key'));
  assert.equal(r.result, 'passed');
  assert.deepEqual(
    r.finalState.outputs.map((out) => out.weight),
    ['4', '4', '1', '1'],
  );
});
test('unsupported R2 preserves applied H1 and installation still requires revalidation', () => {
  const config = makeConfig({ supportedR2: false });
  const before = replay(config, [...readyPrefix(), { type: 'StopUnsupported' }, publish]);
  assert.equal(before.finalState.mode, 'unsupported');
  assert.equal(before.finalState.disk.head, 1);
  let installed = transition(
    before.finalState,
    select(before.finalState, config, { type: 'InstallR2' }),
    config,
  );
  assert.equal(
    actions(installed, config).some((a) => a.type === 'EnableH2'),
    false,
  );
  installed = transition(installed, select(installed, config, { type: 'RestartVerify' }), config);
  assert.equal(
    actions(installed, config).some((a) => a.type === 'EnableH2'),
    true,
  );
});
test('software installation cannot create trusted missing history/execution/block', () => {
  for (const field of ['history', 'block', 'execution']) {
    const config = makeConfig({ supportedR2: false, dataProfile: `missing-${field}` });
    const r = replay(config, [{ type: 'InstallR2' }, { type: 'RestartVerify' }]);
    assert.equal(r.finalState.data[field], false);
    assert.equal(r.finalState.mode, 'syncing');
    assert.equal(
      actions(r.finalState, config).some((a) =>
        ['EnableH2', 'EmitVoteEligibility'].includes(a.type),
      ),
      false,
    );
  }
});
test('leader auxiliary claim never replaces bound executed end-state', () => {
  const config = makeConfig();
  const r = replay(config, [...readyPrefix('leader-claim'), enable, vote(2)]);
  assert.equal(r.failures.length, 0);
  assert.equal(r.finalState.disk.transition, 'expected');
  assert.equal(r.finalState.outputs[0].weight, '5');
});
test('crash retains accepted proof, outputs, application and publication facts', () => {
  const config = makeConfig();
  const r = replay(config, [...readyPrefix(), publish, enable, vote(2), { type: 'Crash' }]);
  assert.equal(r.failures.length, 0);
  assert.equal(r.finalState.accepted.length, 1);
  assert.equal(r.finalState.outputs.length, 1);
  assert.equal(r.finalState.effects, 1);
  assert.equal(r.finalState.published, true);
});
test('state/depth resource limits mean interrupted rather than passed', () => {
  for (const budget of [{ maxStates: 1 }, { maxDepth: 1 }]) {
    const r = explore(makeConfig(), budget);
    assert.equal(r.result, 'interrupted');
    assert.equal(r.completeWithinBounds, false);
  }
});
test('CLI interruption exit and actual replay bounds are truthful', () => {
  const cli = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const small = spawnSync(process.execPath, [cli, '--max-states', '1'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(small.status, 2, small.stderr);
  assert.equal(JSON.parse(small.stdout).completeWithinBounds, false);
  const witness = spawnSync(
    process.execPath,
    [cli, '--mode', 'witness', '--max-view', '0', '--max-crashes', '0'],
    { encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(witness.status, 0, witness.stderr);
  const report = JSON.parse(witness.stdout);
  assert.equal(report.requestedOptions.maxCrashes, 0);
  assert.equal(report.model.semanticBounds.maxCrashes, 2);
  assert.equal(report.model.semanticBounds.maxView, 1);
  const invalid = spawnSync(process.execPath, [cli, '--max-states', '0'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(invalid.status, 1);
});
