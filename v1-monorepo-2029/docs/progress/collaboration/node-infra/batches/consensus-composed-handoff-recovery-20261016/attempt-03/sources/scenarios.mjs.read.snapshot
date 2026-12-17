import { performance } from 'node:perf_hooks';
import * as R from '../recovery/core.mjs';
import {
  actions,
  select,
  step,
  initialState,
  makeConfig,
  stateKey,
  deliverCallback,
} from './core.mjs';

export function recorder(config, state = initialState(config), limit = null) {
  return { config, state, trace: [], violations: [], seen: new Set([stateKey(state)]), limit };
}
class ReplayInterrupted extends Error {
  constructor(reason, run) {
    super(reason);
    this.reason = reason;
    this.run = run;
  }
}
function checkLimit(run) {
  if (run.limit?.expired()) throw new ReplayInterrupted('interrupted_time_budget', run);
  if (run.limit && run.trace.length >= run.limit.maxSteps)
    throw new ReplayInterrupted('interrupted_step_budget', run);
}
export function take(run, slot, match) {
  checkLimit(run);
  const envelope = select(run.state, run.config, slot, match);
  const record = step(run.state, envelope, run.config);
  run.trace.push({ envelope, edges: record.edges });
  run.state = record.state;
  run.violations.push(...record.violations);
  run.seen.add(stateKey(run.state));
  return record;
}
export function write(run, slot, kind, fields = {}) {
  take(run, slot, { type: 'BeginWrite', kind, ...fields });
  take(run, slot, { type: 'FlushCommit' });
  take(run, slot, { type: 'ReceiveAck' });
}
export function prelude(config, limit = null) {
  const run = recorder(config, initialState(config), limit);
  take(run, 'r1', { type: 'VerifyHistory' });
  take(run, 'r1', { type: 'Enable' });
  take(run, 'h', { type: 'VerifyExecution' });
  take(run, 'h', { type: 'EmitVoteEligibility', height: 1, view: 0 });
  for (const phase of ['PREPARE', 'COMMIT']) {
    write(run, 'r1', 'intent', { phase, view: 0, block: 1 });
    const atom = R.atomId(phase, 0, 1);
    take(run, 'r1', { type: 'Sign', atom });
    write(run, 'r1', 'outbox', { atom });
    take(run, 'r1', { type: 'Send', atom });
  }
  write(run, 'r1', 'exit', { target: 1 });
  const exit = R.atomId('EXIT', 1);
  take(run, 'r1', { type: 'Sign', atom: exit });
  write(run, 'r1', 'outbox', { atom: exit });
  take(run, 'r1', { type: 'Send', atom: exit });
  write(run, 'r1', 'entry', { view: 1 });
  // Protocol-allowed old durable bytes are resent after EXIT, without new Sign.
  take(run, 'r1', { type: 'Send', atom: R.atomId('PREPARE', 0, 1) });
  return run;
}
export const offered = (run, slot, match) =>
  actions(run.state, run.config).some(
    (e) =>
      e.slot === slot &&
      (slot === 'host'
        ? e.type === match.type
        : Object.entries(match).every(
            ([k, v]) => JSON.stringify(e.action[k]) === JSON.stringify(v),
          )),
  );

// One disclosed deterministic delivery/disk schedule, not all enabled interleavings.
// It only chooses existing composed edges; components are never assigned ready/applied.
export function nextProgress(run) {
  const s = run.state;
  const choose = (slot, match) => (offered(run, slot, match) ? { slot, match } : null);
  if (s.r1.mode === 'crashed') return choose('host', { type: 'Restart' });
  for (const slot of ['r1', 'h', 'r2'])
    if (s[slot].pending)
      return choose(slot, { type: s[slot].pending.flushed ? 'ReceiveAck' : 'FlushCommit' });
  if (s.r1.mode === 'recovering') return choose('r1', { type: 'VerifyHistory' });
  if (s.r1.mode === 'verified') return choose('r1', { type: 'Enable' });
  if (['recovering', 'syncing'].includes(s.h.mode)) return choose('h', { type: 'RestartVerify' });
  if (s.r1.mode !== 'ready' || s.r1.knownHazard || s.r2.knownHazard) return null;
  if (!s.h.executionVerified) return choose('h', { type: 'VerifyExecution' });
  if (!s.h.proofVerified && !s.h.disk.proof)
    return choose('h', { type: 'VerifyFinal', proof: 'valid-v1' });
  if (!s.r1.disk.final) return choose('r1', { type: 'BeginWrite', kind: 'finalIntent' });
  if (!s.h.disk.intent) return choose('h', { type: 'BeginWrite', kind: 'commitIntent' });
  if (!s.r1.disk.complete) return choose('r1', { type: 'BeginWrite', kind: 'apply' });
  if (!s.h.disk.applied) return choose('h', { type: 'BeginWrite', kind: 'apply' });
  if (!s.r1.published) return choose('r1', { type: 'PublishApplied' });
  if (!s.h.published) return choose('h', { type: 'PublishApplied' });
  if (!s.h.disk.transition)
    return choose(
      'h',
      s.h.transitionVerified
        ? { type: 'BeginWrite', kind: 'transition' }
        : { type: 'VerifyTransition' },
    );
  if (!s.h.enabledH2)
    return choose('h', { type: s.h.supportedR2 ? 'EnableH2' : 'StopUnsupported' });
  if (run.config.role === 'exiting') return null;
  if (s.r2.mode === 'recovering') return choose('r2', { type: 'VerifyHistory' });
  if (s.r2.mode === 'verified') return choose('r2', { type: 'Enable' });
  if (!s.h.outputs.some((o) => o.height === 2 && o.view === 0))
    return choose('h', { type: 'EmitVoteEligibility', height: 2, view: 0 });
  if (!s.r2.local.journal[0])
    return choose('r2', {
      type: 'BeginWrite',
      kind: 'intent',
      phase: 'PREPARE',
      view: 0,
      block: 1,
    });
  const atom = R.atomId('PREPARE', 0, 1);
  if (!R.contains(s.r2.disk.outbox, atom)) {
    if (!R.contains(s.r2.cache, atom)) return choose('r2', { type: 'Sign', atom });
    return choose('r2', { type: 'BeginWrite', kind: 'outbox', atom });
  }
  if (s.r2.sent[atom] < 1) return choose('r2', { type: 'Send', atom });
  return null;
}
export function drive(run, maxSteps = 256, expired = () => false) {
  let previous = null;
  for (let count = 0; count < maxSteps; count++) {
    if (expired()) return 'interrupted_time_budget';
    if (run.violations.length) return 'counterexample';
    if (run.trace.length >= maxSteps) return 'interrupted_step_budget';
    const next = nextProgress(run);
    if (!next) return 'stopped';
    const key = stateKey(run.state);
    if (key === previous) return 'stutter';
    previous = key;
    take(run, next.slot, next.match);
  }
  return 'interrupted_step_budget';
}
export function successful(run) {
  const s = run.state;
  return (
    !run.violations.length &&
    s.r1.effects === 1 &&
    s.h.effects === 1 &&
    s.r1.published === 1 &&
    s.h.published &&
    s.h.enabledH2 &&
    s.r1.mode === 'ready' &&
    (run.config.role === 'exiting'
      ? !s.signHistory.some((e) => e.slot === 'r2')
      : s.r2.mode === 'ready' && s.r2.sent[R.atomId('PREPARE', 0, 1)] > 0)
  );
}
export function replayPrefix(config, trace, limit = null) {
  const run = recorder(config, initialState(config), limit);
  for (const item of trace)
    take(
      run,
      item.envelope.slot,
      item.envelope.slot === 'host' ? { type: item.envelope.type } : item.envelope.action,
    );
  return run;
}
export function late(run, token) {
  checkLimit(run);
  const r = deliverCallback(run.state, token, run.config);
  run.state = r.state;
  run.trace.push({ lateCallback: token, accepted: r.accepted, edges: r.edges });
  run.violations.push(...r.violations);
  run.seen.add(stateKey(run.state));
  return r;
}
function summary(name, run, result) {
  return {
    name,
    result,
    configuration: run.config,
    steps: run.trace.length,
    observedStates: run.seen.size,
    violations: run.violations,
    signatures: run.state.signHistory.length,
    newHeightSignatures: run.state.signHistory.filter((e) => e.slot === 'r2').length,
    applicationProjections: run.state.applyHistory,
    callbacks: run.state.callbackHistory,
    trace: run.trace,
    finalState: run.state,
  };
}
export function crashCutMatrix(config, budget, now = () => performance.now()) {
  const started = now('start'),
    expired = () => now('drive') - started >= budget.maxMs;
  const limit = { maxSteps: budget.maxStepsPerReplay, expired };
  let seed;
  try {
    seed = prelude(config, limit);
  } catch (error) {
    if (!(error instanceof ReplayInterrupted)) throw error;
    return {
      result: 'interrupted',
      reason: error.reason,
      records: [summary('prelude', error.run, 'interrupted')],
      budget,
    };
  }
  const baseline = recorder(config);
  baseline.state = structuredClone(seed.state);
  baseline.trace = structuredClone(seed.trace);
  baseline.seen = new Set(seed.seen);
  baseline.violations = structuredClone(seed.violations);
  const end = drive(baseline, budget.maxStepsPerReplay, expired);
  if (end.startsWith('interrupted'))
    return {
      result: 'interrupted',
      reason: end,
      records: [summary('baseline', baseline, 'interrupted')],
      budget,
    };
  if (!successful(baseline))
    return { result: 'failed', records: [summary('baseline', baseline, 'failed')], budget };
  const records = [summary('baseline', baseline, 'passed')],
    cuts = [],
    allSeen = new Set(baseline.seen);
  if (now('after-baseline') - started >= budget.maxMs)
    return { result: 'interrupted', reason: 'time_budget_after_baseline', records, cuts, budget };
  // Every cut in this concrete cross-height schedule, including both endpoints.
  for (let cut = seed.trace.length; cut <= baseline.trace.length; cut++) {
    if (records.length >= budget.maxReplays || now('before-replay') - started >= budget.maxMs)
      return { result: 'interrupted', reason: 'replay_or_time_budget', records, cuts, budget };
    let run;
    try {
      run = replayPrefix(config, baseline.trace.slice(0, cut), limit);
    } catch (error) {
      if (!(error instanceof ReplayInterrupted)) throw error;
      return {
        result: 'interrupted',
        reason: error.reason,
        records: [...records, summary(`crash-cut-${cut}`, error.run, 'interrupted')],
        cuts,
        budget,
      };
    }
    const before = run.state;
    const label = Object.entries({ r1: before.r1, h: before.h, r2: before.r2 })
      .map(
        ([slot, s]) =>
          `${slot}:${s.pending ? `${s.pending.kind}/${s.pending.flushed ? 'flush-before-ack' : 'begin-before-flush'}` : s.mode}`,
      )
      .join('|');
    const token = before.captured.at(-1);
    try {
      take(run, 'host', { type: 'Crash' });
      take(run, 'host', { type: 'Restart' });
      if (token && late(run, token).accepted) throw new Error('old generation callback accepted');
    } catch (error) {
      if (!(error instanceof ReplayInterrupted)) throw error;
      return {
        result: 'interrupted',
        reason: error.reason,
        records: [...records, summary(`crash-cut-${cut}`, error.run, 'interrupted')],
        cuts,
        budget,
      };
    }
    // drive uses the same explicit check without throwing, preserving its partial replay.
    run.limit = null;
    const result = drive(run, budget.maxStepsPerReplay, expired);
    if (result.startsWith('interrupted'))
      return {
        result: 'interrupted',
        reason: result,
        records: [...records, summary(`crash-cut-${cut}`, run, 'interrupted')],
        cuts,
        budget,
      };
    const passed = successful(run);
    for (const key of run.seen) allSeen.add(key);
    cuts.push({
      cut,
      label,
      oldCallbackRejected: !!token,
      newHeightAdmitted: run.state.h.enabledH2,
    });
    records.push(summary(`crash-cut-${cut}`, run, passed ? 'passed' : 'failed'));
    if (!passed) return { result: 'failed', records, cuts, budget };
    if (now('after-replay') - started >= budget.maxMs)
      return { result: 'interrupted', reason: 'time_budget_after_replay', records, cuts, budget };
  }
  const seen = new Set(records.flatMap((r) => [stateKey(r.finalState)]));
  const elapsedMs = now('finish') - started;
  if (elapsedMs >= budget.maxMs)
    return { result: 'interrupted', reason: 'time_budget_before_success', records, cuts, budget };
  return {
    result: 'passed',
    kind: 'complete finite scheduled replay matrix',
    graphExhausted: false,
    scheduleRestriction:
      'one canonical delivery/write ordering;one global crash at each cross-height boundary,not all component interleavings',
    elapsedMs,
    budget,
    records,
    cuts,
    distinctTerminalStates: seen.size,
    observedDistinctStates: allSeen.size,
    maxDepth: Math.max(...records.map((r) => r.steps)),
    totalSteps: records.reduce((a, r) => a + r.steps, 0),
  };
}
export function counterexample(mutation) {
  const config = makeConfig({ mutation }),
    run = recorder(config);
  if (mutation === 'missing-recovery-completion') {
    take(run, 'r1', { type: 'VerifyHistory' });
    take(run, 'r1', { type: 'Enable' });
    take(run, 'h', { type: 'VerifyExecution' });
    take(run, 'h', { type: 'VerifyFinal', proof: 'valid-v1' });
    write(run, 'r1', 'finalIntent');
    write(run, 'h', 'commitIntent');
    write(run, 'h', 'apply');
    take(run, 'h', { type: 'VerifyTransition' });
    write(run, 'h', 'transition');
    take(run, 'h', { type: 'EnableH2' });
    take(run, 'r2', { type: 'VerifyHistory' });
    take(run, 'r2', { type: 'Enable' });
    take(run, 'h', { type: 'EmitVoteEligibility', height: 2, view: 0 });
  } else {
    take(run, 'r2', { type: 'VerifyHistory' });
    take(run, 'r2', { type: 'Enable' });
  }
  write(run, 'r2', 'intent', { phase: 'PREPARE', view: 0, block: 1 });
  take(run, 'r2', { type: 'Sign', atom: 0 });
  return summary(mutation, run, run.violations.length ? 'counterexample' : 'failed_to_detect');
}
