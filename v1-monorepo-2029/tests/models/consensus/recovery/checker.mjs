import { performance } from 'node:perf_hooks';
import {
  actions,
  atom,
  blockId,
  contains,
  CONTEXT,
  initialState,
  lockBlock,
  lockView,
  stateKey,
  transition,
} from './core.mjs';

// These observers inspect durable facts and irreversible history independently;
// they never call the sign/verification guards and never enable a node signer.
export function violations(state, previous = null, action = null) {
  const result = [];
  const fail = (id, detail) => result.push({ id, detail });
  const d = state.disk;
  if (d.context !== CONTEXT) fail('R01', 'Durable image context mismatch');
  for (let pair = 0; pair < 4; pair += 1) {
    const offset = pair * 2;
    if (contains(state.signed, offset) && contains(state.signed, offset + 1))
      fail('R02', `Same key/context/view/phase signed A and B: pair ${pair}`);
  }
  const r = state.required;
  for (let index = 0; index < 4; index += 1)
    if (r.journal[index] && d.journal[index] !== r.journal[index])
      fail('R04', `Acknowledged journal lost at slot ${index}`);
  if (d.floor < r.floor || d.exit < r.exit || (d.exitJournal & r.exitJournal) !== r.exitJournal)
    fail('R06', 'Acknowledged floor/EXIT promise lost');
  if (
    lockView(d.lock) < lockView(r.lock) ||
    (lockView(d.lock) === lockView(r.lock) && lockBlock(d.lock) !== lockBlock(r.lock))
  )
    fail('R05', 'Acknowledged safety lock lost/regressed');
  if ((d.outbox & r.outbox) !== r.outbox)
    fail('R07', 'Acknowledged original signature outbox lost');
  for (const field of ['final', 'intent', 'state', 'receipt', 'complete', 'applied'])
    if (r[field] && d[field] !== r[field])
      fail('R08', `Acknowledged final/application promise lost: ${field}`);
  if (previous) {
    if ((state.signed & previous.signed) !== previous.signed)
      fail('R07', 'Real signed history vanished');
    if (state.sent.some((count, index) => count < previous.sent[index]))
      fail('R07', 'External sent history vanished');
    if (
      state.effects < previous.effects ||
      (previous.published && state.published !== previous.published)
    )
      fail('R08', 'External application/publication history vanished');
    if (action?.type === 'Sign') {
      const a = atom(action.atom);
      const l = previous.local;
      const phaseSlot = a.phase === 'EXIT' ? -1 : 2 * a.view + (a.phase === 'COMMIT' ? 1 : 0);
      const acknowledged =
        a.phase === 'EXIT'
          ? l &&
            l.exitJournal & (1 << (a.target - 1)) &&
            previous.disk.exitJournal & (1 << (a.target - 1))
          : l &&
            l.journal[phaseSlot] === blockId(a.block) &&
            previous.disk.journal[phaseSlot] === blockId(a.block);
      if (!acknowledged || previous.pending)
        fail('R03', 'Actual signature before complete durable intent ACK');
      if (previous.mode !== 'ready' || previous.knownHazard)
        fail('R10', 'Signer enabled without verified recovery/exclusive ownership');
      if (
        a.phase !== 'EXIT' &&
        l &&
        (a.view !== l.entry || a.view < l.floor || a.view < l.exit || l.final)
      )
        fail('R06', 'New old-view/finalized vote produced');
      if (
        a.phase === 'COMMIT' &&
        (lockBlock(previous.disk.lock) !== blockId(a.block) ||
          lockView(previous.disk.lock) < a.view)
      )
        fail('R05', 'Second-phase real signature has no durable matching lock');
      if (a.phase === 'PREPARE' && l && l.lock && lockBlock(l.lock) !== blockId(a.block)) {
        // justify encoding is certificate lockId-1; decode without guard reuse.
        const justifiedView = l.justify[a.view] < 0 ? -1 : Math.floor(l.justify[a.view] / 2);
        if (justifiedView <= lockView(l.lock))
          fail('R05', 'First-phase signing bypassed current higher lock');
      }
    }
    if (action?.type === 'Send' && !contains(previous.disk.outbox, action.atom))
      fail('R07', 'Sending without saved original signature bytes');
    if (action?.type === 'PublishApplied' && (previous.pending || !previous.local?.complete))
      fail('R08', 'Published before complete applied image confirmed to caller');
  }
  for (let index = 0; index < 10; index += 1) {
    if (contains(d.outbox, index) && !contains(state.signed, index))
      fail('R07', 'Outbox invented signature');
    if (state.sent[index] && !contains(state.signed, index))
      fail('R07', 'External send invented signature');
  }
  const fields = [d.state, d.receipt, d.complete, d.applied];
  if (fields.some((field) => field !== fields[0]))
    fail('R08', 'Partially committed state/receipt/completion/applied');
  if (d.complete && (d.complete !== d.intent || d.complete !== d.final))
    fail('R08', 'Commit identity differs from FinalProof/intent');
  if (state.effects > 1) fail('R09', 'Same height applied more than once');
  if (state.effects > 0 && !d.complete)
    fail('R08', 'Irreversible applied effect lost its complete durable image');
  if (
    state.published &&
    (d.applied !== state.published || d.receipt !== state.published || !d.complete)
  )
    fail('R08', 'Published applied snapshot is not fully durable');
  if (state.knownHazard && ['ready', 'verified'].includes(state.mode))
    fail('R10', 'Known rollback/clone signal did not halt');
  return result;
}
export function explore(config, budget = {}) {
  const limit = { maxStates: 100000, maxMs: 30000, maxDepth: null, ...budget };
  const started = performance.now();
  const first = initialState();
  const seen = new Set([stateKey(first)]);
  const stack = [{ state: first, trace: [], edges: actions(first, config), cursor: 0 }];
  let transitions = 0;
  let depth = 0;
  let interrupted = null;
  let counterexample = null;
  const coverage = {
    signed: 0,
    sent: 0,
    resent: 0,
    enteredView1: false,
    exited: false,
    applied: false,
    published: false,
    restartedReady: false,
    crashCuts: {},
  };
  while (stack.length) {
    if (performance.now() - started >= limit.maxMs) {
      interrupted = 'time_budget';
      break;
    }
    const frame = stack.at(-1);
    if (frame.cursor >= frame.edges.length) {
      stack.pop();
      continue;
    }
    const action = frame.edges[frame.cursor++];
    const next = transition(frame.state, action, config);
    transitions += 1;
    const trace = [...frame.trace, action];
    depth = Math.max(depth, trace.length);
    coverage.signed |= next.signed;
    next.sent.forEach((count, index) => {
      if (count) coverage.sent |= 1 << index;
      if (count > 1) coverage.resent |= 1 << index;
    });
    coverage.enteredView1 ||= next.disk.entry === 1;
    coverage.exited ||= next.disk.exit > 0;
    coverage.applied ||= next.effects > 0;
    coverage.published ||= next.published > 0;
    coverage.restartedReady ||= next.crashes > 0 && next.mode === 'ready';
    if (action.type === 'Crash') {
      const label = frame.state.pending
        ? `${frame.state.pending.kind}:${frame.state.pending.flushed ? 'flushed-before-ack' : 'begun-before-flush'}`
        : frame.state.mode;
      coverage.crashCuts[label] = (coverage.crashCuts[label] ?? 0) + 1;
    }
    const found = violations(next, frame.state, action);
    if (found.length) {
      counterexample = { violations: found, trace, finalState: next };
      break;
    }
    const key = stateKey(next);
    if (seen.has(key)) continue;
    if (seen.size >= limit.maxStates) {
      interrupted = 'state_budget';
      break;
    }
    if (limit.maxDepth !== null && trace.length >= limit.maxDepth) {
      interrupted = 'depth_budget';
      break;
    }
    seen.add(key);
    stack.push({ state: next, trace, edges: actions(next, config), cursor: 0 });
  }
  return {
    result: counterexample ? 'failed' : interrupted ? 'interrupted' : 'passed',
    completeWithinBounds: !counterexample && !interrupted,
    configuration: config,
    budgets: limit,
    states: seen.size,
    transitions,
    depth,
    elapsedMs: Math.round(performance.now() - started),
    interruption: interrupted,
    nonvacuity: coverage,
    counterexample,
  };
}
