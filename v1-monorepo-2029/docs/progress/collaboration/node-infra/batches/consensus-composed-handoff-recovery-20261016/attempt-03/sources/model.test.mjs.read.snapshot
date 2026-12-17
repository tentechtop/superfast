// Assertion suite invoked once by run.mjs. No legacy test runners are executed.
import assert from 'node:assert/strict';
import * as R from '../recovery/core.mjs';
import { actions, select, step, makeConfig, initialState, stateKey, context } from './core.mjs';
import {
  recorder,
  take,
  write,
  prelude,
  offered,
  drive,
  successful,
  replayPrefix,
  late,
  crashCutMatrix,
  counterexample,
} from './scenarios.mjs';

export function runChecks(table) {
  const matrices = [],
    cases = [],
    counterexamples = [];
  for (const name of ['retained', 'exiting']) {
    const matrix = crashCutMatrix(makeConfig(table[name]), table.budget);
    matrices.push({ name, ...matrix });
    if (matrix.result === 'interrupted')
      return { result: 'interrupted', matrices, cases, counterexamples };
  }
  const check = (name, body) => {
    try {
      const evidence = body();
      cases.push({ name, result: 'passed', evidence });
    } catch (error) {
      cases.push({
        name,
        result: 'failed',
        error: { name: error.name, message: error.message, stack: error.stack },
      });
    }
  };
  const normal = makeConfig(table.retained),
    base = matrices[0].records[0];
  const indexBeforeH2Sign = base.trace.findIndex(
    (t) => t.envelope.slot === 'r2' && t.envelope.action.type === 'Sign',
  );
  const ready = () => replayPrefix(normal, base.trace.slice(0, indexBeforeH2Sign));
  check(
    'complete canonical crash-cut matrices and nonempty changed-weight/exiting witnesses',
    () => {
      for (const m of matrices) {
        assert.equal(m.result, 'passed');
        assert.equal(m.graphExhausted, false);
        assert(m.cuts.length > 20);
        assert(m.records.every((r) => r.result === 'passed' && r.signatures >= 3));
        for (const phase of ['finalIntent', 'commitIntent', 'apply', 'transition'])
          for (const cut of ['begin-before-flush', 'flush-before-ack'])
            assert(
              m.cuts.some((c) => c.label.includes(`${phase}/${cut}`)),
              `${m.name}:${phase}/${cut}`,
            );
        assert(m.cuts.every((c) => c.oldCallbackRejected));
      }
      const s = base.finalState;
      assert(
        s.signHistory.some(
          (e) => e.slot === 'r1' && e.legacyAtom.phase === 'COMMIT' && e.weight === '4',
        ),
      );
      assert(s.signHistory.some((e) => e.slot === 'r2' && e.weight === '1'));
      assert.equal(s.r1.disk.entry, 1);
      assert.equal(s.r1.disk.exit, 1);
      assert(s.r1.disk.lock > 0);
      assert(s.sendHistory.some((e) => e.resend && e.slot === 'r1'));
      assert(matrices[1].records.every((r) => r.newHeightSignatures === 0));
      return matrices.map((m) => ({
        name: m.name,
        replays: m.records.length,
        cuts: m.cuts.length,
        maxDepth: m.maxDepth,
        totalSteps: m.totalSteps,
      }));
    },
  );
  check(
    'unknown recovery and known HALT cannot be overridden by ready Handoff or second slot',
    () => {
      const run = ready();
      take(run, 'host', { type: 'Crash' });
      take(run, 'host', { type: 'Restart' });
      take(run, 'h', { type: 'RestartVerify' });
      assert.equal(run.state.h.mode, 'running');
      assert.equal(run.state.r1.mode, 'recovering');
      assert(!offered(run, 'h', { type: 'EnableH2' }));
      assert(!offered(run, 'r2', { type: 'VerifyHistory' }));
      take(run, 'r1', { type: 'VerifyHistory' });
      take(run, 'r1', { type: 'Enable' });
      take(run, 'r1', { type: 'ObserveHazard', hazard: 'known-rollback' });
      assert.equal(run.state.r1.mode, 'halted');
      assert(!offered(run, 'h', { type: 'EnableH2' }));
      assert(!offered(run, 'r2', { type: 'VerifyHistory' }));
      const other = ready();
      take(other, 'r1', { type: 'ObserveHazard', hazard: 'clone-signal' });
      assert(R.actions(other.state.r2, normal.recovery).some((a) => a.type === 'Sign'));
      assert(!offered(other, 'r2', { type: 'Sign', atom: 0 }));
      assert.equal(other.violations.length, 0);
      assert.equal(run.violations.length, 0);
      return {
        unknownBlocksEnable: true,
        knownRollback: true,
        cloneSignal: true,
        otherSlotReallyOfferedSign: true,
      };
    },
  );
  check(
    'unsupported rules retain applied H1;install still requires actual recheck before H2',
    () => {
      const config = makeConfig(table.unsupported),
        run = prelude(config);
      assert.equal(drive(run), 'stopped');
      assert.equal(run.state.h.mode, 'unsupported');
      assert.equal(run.state.r1.effects, 1);
      assert.equal(run.state.h.effects, 1);
      assert(run.state.h.published);
      assert(!offered(run, 'r2', { type: 'VerifyHistory' }));
      take(run, 'h', { type: 'InstallR2' });
      assert.equal(run.state.h.mode, 'recovering');
      assert(!offered(run, 'r2', { type: 'VerifyHistory' }));
      drive(run);
      assert(successful(run));
      return {
        effects: [run.state.r1.effects, run.state.h.effects],
        upgradedAfterRecheck: true,
        steps: run.trace.length,
      };
    },
  );
  check('missing local data and one flushed-but-unconfirmed projection cannot enable H2', () => {
    const profiles = ['missing-history', 'missing-block', 'missing-execution'];
    for (const dataProfile of profiles) {
      const c = makeConfig({ dataProfile }),
        r = recorder(c);
      take(r, 'r1', { type: 'VerifyHistory' });
      take(r, 'r1', { type: 'Enable' });
      assert(!offered(r, 'h', { type: 'VerifyExecution' }));
      assert(!offered(r, 'r2', { type: 'VerifyHistory' }));
      if (dataProfile === 'missing-execution') {
        take(r, 'h', { type: 'VerifyFinal', proof: 'valid-v1' });
        write(r, 'r1', 'finalIntent');
        assert(!offered(r, 'r1', { type: 'BeginWrite', kind: 'apply' }));
        assert(!offered(r, 'h', { type: 'EnableH2' }));
      }
      assert.equal(r.violations.length, 0);
    }
    const found = [];
    for (const slot of ['r1', 'h']) {
      const i = base.trace.findIndex(
        (t) =>
          t.envelope.slot === slot &&
          t.envelope.action.type === 'FlushCommit' &&
          t.envelope.action.kind === 'apply',
      );
      // Flush actions carry kind in the real old edge, not an invented annotation.
      assert(i >= 0);
      const r = replayPrefix(normal, base.trace.slice(0, i + 1));
      assert(r.state[slot].pending.flushed);
      assert(!offered(r, 'h', { type: 'EnableH2' }));
      assert(!offered(r, 'r2', { type: 'VerifyHistory' }));
      found.push({ slot, cut: i + 1 });
    }
    return {
      missingProfiles: profiles,
      unacknowledgedApplyCuts: found,
      tornPhysicalImage: 'not modeled;old atomic image assumption retained',
    };
  });
  check('complete-context envelope rejects all seven mismatches and unbound candidate', () => {
    const r = ready(),
      actual = select(r.state, normal, 'r2', { type: 'Sign', atom: 0 }),
      before = stateKey(r.state);
    const fields = Object.keys(context(normal, 2));
    assert.equal(fields.length, 7);
    for (const field of fields) {
      const changed = structuredClone(actual);
      changed.context[field] =
        field === 'height'
          ? 1
          : field === 'chainID'
            ? '0000000000000000000000000000000000000000000000000000000000000029'
            : 'foreign';
      assert.throws(() => step(r.state, changed, normal), /foreign complete-context/);
    }
    const six = structuredClone(actual);
    delete six.context.chainID;
    assert.throws(() => step(r.state, six, normal), /foreign complete-context/);
    assert.equal(stateKey(r.state), before);
    const early = recorder(normal);
    take(early, 'r1', { type: 'VerifyHistory' });
    take(early, 'r1', { type: 'Enable' });
    take(early, 'h', { type: 'VerifyExecution' });
    take(early, 'h', { type: 'EmitVoteEligibility', height: 1, view: 0 });
    assert(
      R.actions(early.state.r1, normal.recovery).some(
        (a) => a.type === 'BeginWrite' && a.kind === 'intent' && a.block === 2,
      ),
    );
    assert(
      offered(early, 'r1', {
        type: 'BeginWrite',
        kind: 'intent',
        phase: 'PREPARE',
        view: 0,
        block: 1,
      }),
    );
    assert(
      !offered(early, 'r1', {
        type: 'BeginWrite',
        kind: 'intent',
        phase: 'PREPARE',
        view: 0,
        block: 2,
      }),
    );
    return {
      fields,
      chainHighBitChecked: true,
      sixFieldRejected: true,
      unboundBRejected: true,
      wireValidation: false,
    };
  });
  check(
    'stale H1 ACK cannot settle H2 write;current ACK requires flush;old Sign rejected but old bytes may resend',
    () => {
      const i = base.trace.findIndex(
        (t) =>
          t.envelope.slot === 'r2' &&
          t.envelope.action.type === 'BeginWrite' &&
          t.envelope.action.kind === 'intent',
      );
      const r = replayPrefix(normal, base.trace.slice(0, i + 1)),
        old = r.state.captured.find((t) => t.slot === 'r1');
      const current = structuredClone(r.state.pendingTokens.r2),
        before = structuredClone(r.state.r2);
      assert.equal(late(r, old).accepted, false);
      assert.deepEqual(r.state.r2, before);
      assert.deepEqual(r.state.pendingTokens.r2, current);
      assert.equal(late(r, current).accepted, false);
      take(r, 'r2', { type: 'FlushCommit' });
      assert.equal(late(r, current).accepted, true);
      assert.equal(r.state.r2.pending, null);
      assert.equal(r.state.r2.local.journal[0], 1);
      drive(r);
      assert(successful(r));
      const signCount = r.state.signHistory.length;
      assert(!offered(r, 'r1', { type: 'Sign', atom: 0 }));
      assert(!offered(r, 'r1', { type: 'Sign', atom: 2 }));
      assert.throws(
        () =>
          step(
            r.state,
            { slot: 'r1', context: context(normal, 1), action: { type: 'Sign', atom: 0 } },
            normal,
          ),
        /disabled/,
      );
      // COMMIT v0 original outbox has only one prior send; legal after H2 admission.
      take(r, 'r1', { type: 'Send', atom: 2 });
      assert.equal(r.state.signHistory.length, signCount);
      assert(r.state.sendHistory.at(-1).resend);
      assert.equal(r.violations.length, 0);
      return {
        oldHeightAckRejected: true,
        currentAckAfterFlush: true,
        oldVoteSignRejected: true,
        oldBytesResendWithoutNewSign: true,
      };
    },
  );
  check(
    'two cross-component mutations produce actual bad Sign traces;correct consumer rejects same prefixes',
    () => {
      for (const mutation of ['missing-admission-gate', 'missing-recovery-completion']) {
        const bad = counterexample(mutation);
        counterexamples.push(bad);
        assert.equal(bad.result, 'counterexample');
        const expected = mutation === 'missing-admission-gate' ? 'C01' : 'C02';
        assert(bad.violations.some((v) => v.id === expected));
        assert(bad.newHeightSignatures > 0);
        const fixed = recorder(normal);
        let rejected = null;
        for (let i = 0; i < bad.trace.length; i++) {
          const e = bad.trace[i].envelope;
          if (!offered(fixed, e.slot, e.action)) {
            rejected = { step: i + 1, slot: e.slot, action: e.action };
            break;
          }
          take(fixed, e.slot, e.action);
        }
        assert(rejected);
        assert.equal(fixed.violations.length, 0);
        bad.correctConsumerRejectedAt = rejected;
      }
      return counterexamples.map((b) => ({
        mutation: b.name,
        steps: b.steps,
        violations: b.violations,
        rejectedAt: b.correctConsumerRejectedAt,
      }));
    },
  );
  check(
    'step/replay/time budgets preserve interrupted traces including a final-replay deadline overrun',
    () => {
      const finalCutCount = matrices[0].cuts.length;
      let elapsed = 0,
        completed = 0;
      const clock = (phase) => {
        if (phase === 'after-replay' && ++completed === finalCutCount)
          elapsed = table.budget.maxMs + 1;
        return elapsed;
      };
      const finalOverrun = crashCutMatrix(normal, table.budget, clock);
      assert.equal(finalOverrun.result, 'interrupted');
      assert.equal(finalOverrun.reason, 'time_budget_after_replay');
      assert.equal(finalOverrun.cuts.length, finalCutCount);
      assert.equal(finalOverrun.records.length, finalCutCount + 1);
      assert(finalOverrun.records.at(-1).trace.length > 0);
      const steps = crashCutMatrix(normal, { ...table.budget, maxStepsPerReplay: 1 });
      assert.equal(steps.result, 'interrupted');
      assert.equal(steps.reason, 'interrupted_step_budget');
      assert(steps.records[0].trace.length > 0);
      const replays = crashCutMatrix(normal, { ...table.budget, maxReplays: 1 });
      assert.equal(replays.result, 'interrupted');
      assert.equal(replays.records.length, 1);
      return {
        finalDeadline: {
          result: finalOverrun.result,
          reason: finalOverrun.reason,
          completedCuts: finalOverrun.cuts.length,
          clock:
            'controlled monotonic clock crosses deadline only after last replay;not a performance measurement',
          lastTrace: finalOverrun.records.at(-1).trace,
          finalState: finalOverrun.records.at(-1).finalState,
        },
        stepBudget: { result: steps.result, reason: steps.reason, retained: steps.records[0] },
        replayBudget: {
          result: replays.result,
          reason: replays.reason,
          retained: replays.records[0],
        },
      };
    },
  );
  return {
    result:
      matrices.every((m) => m.result === 'passed') && cases.every((c) => c.result === 'passed')
        ? 'passed'
        : 'failed',
    matrices,
    cases,
    counterexamples,
  };
}
