import { performance } from 'node:perf_hooks';
import {
  actions,
  hashToy,
  initialState,
  proofCatalog,
  stateKey,
  TABLES,
  transition,
} from './core.mjs';

const factCache = new Map();
function facts(config) {
  if (factCache.has(config.fixture)) return factCache.get(config.fixture);
  const old = TABLES[config.fixture].old.map(([key, amount]) => ({ id: key, key, weight: amount }));
  const next = TABLES[config.fixture].next.map(([key, amount]) => ({
    id: key,
    key,
    weight: amount,
  }));
  const oldId = hashToy({ members: old, rule: 'R1' });
  const nextId = hashToy({ members: next, rule: 'R2' });
  const endState = {
    height: 1,
    nextMembers: next,
    nextRules: 'R2',
    effectiveHeight: 2,
    governanceDelay: 0,
  };
  const root = hashToy(endState);
  const block = hashToy({ height: 1, parent: 'B0', rules: 'R1', oldId, endRoot: root });
  const result = { old, next, oldId, nextId, root, block };
  factCache.set(config.fixture, result);
  return result;
}
// Independent direct fact oracle: never calls admitQC/admitFinal/actions as a predicate.
export function proofViolations(config, p) {
  const f = facts(config);
  const result = [];
  const fail = (id, detail) => result.push({ id, detail });
  if (
    !p?.block ||
    p.block.height !== 1 ||
    p.block.parent !== 'B0' ||
    p.block.hash !== f.block ||
    p.block.rules !== 'R1' ||
    p.block.typedBlockValid !== true
  )
    fail('I10', 'H1 complete valid block and trusted H0 parent required');
  if (
    !p?.block ||
    !p.executedEndState ||
    p.block.endStateRoot !== f.root ||
    hashToy(p.executedEndState) !== f.root
  )
    fail('I09', 'Boundary block does not bind expected executed end-state');
  if (!p?.qc1 || !p?.qc2) fail('I05', 'Both full matching QC1 and QC2 are required');
  const view = p?.qc1?.view ?? p?.qc2?.view;
  for (const [name, phase] of [
    ['qc1', 'PREPARE'],
    ['qc2', 'COMMIT'],
  ]) {
    const qc = p?.[name];
    if (!qc) continue;
    const expected = {
      network: 'test-network',
      genesis: 'G0',
      height: 1,
      rules: 'R1',
      setId: f.oldId,
      parent: 'B0',
      view,
      phase,
      blockHash: f.block,
      qc1ID:
        phase === 'COMMIT'
          ? `typed-qc1:${hashToy({ network: 'test-network', genesis: 'G0', height: 1, rules: 'R1', setId: f.oldId, parent: 'B0', view, phase: 'PREPARE', blockHash: f.block })}`
          : null,
    };
    if (Object.entries(expected).some(([key, value]) => qc[key] !== value))
      fail('I11', `${name} has wrong historical context/phase/view/block/qc1ID`);
    if (!Number.isInteger(qc.view) || qc.view < 0 || qc.view > config.maxView)
      fail('I11', 'View outside finite input range');
    if (!Array.isArray(qc.votes)) {
      fail('I04', 'QC raw signature sequence absent');
      continue;
    }
    const unique = new Map();
    let malformed = false;
    for (const v of qc.votes) {
      if (!v || !v.domain) {
        malformed = true;
        continue;
      }
      const member = f.old.find((member) => member.id === v.validatorId && member.key === v.keyId);
      if (!member) {
        fail('I09', 'New/unregistered key counted in old H1');
        malformed = true;
        continue;
      }
      if (unique.has(v.keyId)) {
        fail('I04', 'Duplicate key/alias contributes twice');
        malformed = true;
      }
      unique.set(v.keyId, BigInt(member.weight));
      if (
        v.typedSignatureValid !== true ||
        Object.entries(expected).some(([key, value]) => v.domain[key] !== value)
      )
        fail('I11', 'Raw typed signature invalid or in different domain');
    }
    const total = f.old.reduce((value, member) => value + BigInt(member.weight), 0n);
    const sum = [...unique.values()].reduce((value, amount) => value + amount, 0n);
    if (malformed || total <= 0n || 3n * sum <= 2n * total)
      fail('I04', `Historical strict QC fails: Y=${sum}, W=${total}`);
  }
  if (p?.qc1 && p?.qc2 && (p.qc1.view !== p.qc2.view || p.qc1.blockHash !== p.qc2.blockHash))
    fail('I05', 'Cross-view/block certificates are not a FinalProof');
  return result;
}
export function violations(state, config, previous = null, action = null) {
  const result = [];
  const fail = (id, detail) => result.push({ id, detail });
  const f = facts(config);
  const catalog = proofCatalog(config);
  for (const id of state.accepted) {
    const p = catalog.find((input) => input.id === id)?.proof;
    result.push(...proofViolations(config, p));
  }
  const d = state.disk;
  if (
    [d.applied, d.receipt, d.complete, d.historyR1].some((value) => value !== d.applied) ||
    d.head !== (d.applied ? 1 : 0)
  )
    fail('I08', 'Physical applied image is partial');
  if (d.applied && (!d.intent || !d.proof))
    fail('I08', 'Physical applied H1 lacks commit intent/full FinalProof');
  if (state.effects > 1) fail('I08', 'Boundary block applied more than once');
  if (state.effects > 0 && (!d.applied || !d.complete || !d.proof || !d.intent))
    fail('I08', 'Irreversible application lost its physical complete image');
  for (const field of ['proof', 'intent', 'applied', 'receipt', 'complete', 'historyR1', 'head'])
    if (state.required[field] && d[field] !== state.required[field])
      fail('I08', `Acknowledged commitment lost: ${field}`);
  if (state.required.transition && state.required.transition !== d.transition)
    fail('I09', 'Acknowledged transition lost');
  if (d.transition && (d.transition !== 'expected' || !d.applied || !d.proof || !d.intent))
    fail('I09', 'Durable transition not derived from authenticated applied end-state');
  if (state.transitionVerified && state.transitionVerified !== 'expected')
    fail('I09', 'Leader claim used instead of authenticated derivation');
  if (state.published && (!d.applied || !d.complete || !d.historyR1 || !d.receipt || !d.proof))
    fail('I08', 'Published H1 snapshot not completely durable');
  if (previous) {
    if (
      previous.accepted.some((id) => !state.accepted.includes(id)) ||
      previous.outputs.some(
        (out) => !state.outputs.some((current) => JSON.stringify(current) === JSON.stringify(out)),
      ) ||
      state.effects < previous.effects ||
      (previous.published && !state.published)
    )
      fail('I08', 'Crash withdrew external proof/output/application/publication history');
    if (
      action?.type === 'PublishApplied' &&
      (!previous.caller?.applied ||
        previous.pending ||
        ['crashed', 'recovering', 'syncing', 'halted'].includes(previous.mode))
    )
      fail('I08', 'Publication before caller ACK or successful restart verification');
  }
  if (state.enabledH2) {
    if (
      !d.applied ||
      !d.complete ||
      !d.proof ||
      !d.intent ||
      d.transition !== 'expected' ||
      !state.caller?.applied ||
      state.caller.transition !== d.transition ||
      state.pending
    )
      fail('I09', 'H2 admission before confirmed applied H1 and durable authenticated transition');
    if (
      !state.supportedR2 ||
      !state.data.history ||
      !state.data.block ||
      !state.data.execution ||
      ['crashed', 'recovering', 'syncing', 'halted'].includes(state.mode)
    )
      fail('I10', 'H2 admission lacks support or trusted complete local history');
  }
  if (action?.type === 'EmitVoteEligibility' && previous) {
    const table = action.height === 1 ? f.old : f.next;
    const member = table.find((member) => member.key === action.key);
    if (!member || member.weight !== action.weight)
      fail('I09', 'Vote eligibility uses wrong historical membership/weight');
    const expectedDomain = {
      network: 'test-network',
      genesis: 'G0',
      height: action.height,
      rules: action.height === 1 ? 'R1' : 'R2',
      setId: action.height === 1 ? f.oldId : f.nextId,
      parent: action.height === 1 ? 'B0' : f.block,
      view: action.view,
      phase: 'PREPARE',
      blockHash: action.height === 1 ? f.block : 'H2-candidate',
    };
    if (Object.entries(expectedDomain).some(([key, value]) => action.domain[key] !== value))
      fail('I11', 'Eligibility emitted in wrong historical domain');
    if (
      !previous.data.history ||
      !previous.data.block ||
      !previous.data.execution ||
      !previous.executionVerified ||
      ['crashed', 'recovering', 'syncing', 'halted'].includes(previous.mode)
    )
      fail('I10', 'Eligibility emitted before local complete-history verification');
    if (
      action.height === 2 &&
      (!previous.enabledH2 ||
        !previous.supportedR2 ||
        !previous.disk.applied ||
        previous.disk.transition !== 'expected' ||
        !previous.caller?.applied ||
        previous.caller.transition !== previous.disk.transition ||
        previous.pending)
    )
      fail('I09', 'H2 output has no applied/transition ACK or recovery confirmation');
  }
  return result;
}
export function explore(config, inputBudget = {}) {
  const budget = { maxStates: 100000, maxMs: 30000, maxDepth: null, ...inputBudget };
  const started = performance.now();
  const first = initialState(config);
  const seen = new Set([stateKey(first)]);
  const stack = [{ state: first, trace: [], edges: actions(first, config), cursor: 0 }];
  let edges = 0,
    depth = 0,
    interruption = null,
    counterexample = null;
  const nonvacuity = {
    oldProofAccepted: false,
    appliedH1: false,
    publishedH1: false,
    transitionConfirmed: false,
    enabledH2: false,
    eligibilityH1: false,
    eligibilityH2: false,
    recoveryConfirmed: false,
    unsupportedStopped: false,
    views: [],
    crashCuts: {},
  };
  while (stack.length) {
    if (performance.now() - started >= budget.maxMs) {
      interruption = 'time_budget';
      break;
    }
    const frame = stack.at(-1);
    if (frame.cursor >= frame.edges.length) {
      stack.pop();
      continue;
    }
    const action = frame.edges[frame.cursor++];
    const next = transition(frame.state, action, config);
    const trace = [...frame.trace, action];
    edges += 1;
    depth = Math.max(depth, trace.length);
    nonvacuity.oldProofAccepted ||= next.accepted.length > 0;
    nonvacuity.appliedH1 ||= next.disk.applied;
    nonvacuity.publishedH1 ||= next.published;
    nonvacuity.transitionConfirmed ||=
      next.disk.transition === 'expected' && next.caller?.transition === 'expected';
    nonvacuity.enabledH2 ||= next.enabledH2;
    nonvacuity.eligibilityH1 ||= next.outputs.some((out) => out.height === 1);
    nonvacuity.eligibilityH2 ||= next.outputs.some((out) => out.height === 2);
    nonvacuity.recoveryConfirmed ||= next.recoveredConfirmed;
    nonvacuity.unsupportedStopped ||= next.mode === 'unsupported';
    for (const out of next.outputs)
      if (!nonvacuity.views.includes(out.view)) nonvacuity.views.push(out.view);
    if (action.type === 'Crash') {
      const label = frame.state.pending
        ? `${frame.state.pending.kind}:${frame.state.pending.flushed ? 'flushed-before-ack' : 'begun-before-flush'}`
        : frame.state.mode;
      nonvacuity.crashCuts[label] = (nonvacuity.crashCuts[label] ?? 0) + 1;
    }
    const failures = violations(next, config, frame.state, action);
    if (failures.length) {
      counterexample = { trace, failures, finalState: next };
      break;
    }
    const key = stateKey(next);
    if (seen.has(key)) continue;
    if (seen.size >= budget.maxStates) {
      interruption = 'state_budget';
      break;
    }
    if (budget.maxDepth !== null && trace.length >= budget.maxDepth) {
      interruption = 'depth_budget';
      break;
    }
    seen.add(key);
    stack.push({ state: next, trace, edges: actions(next, config), cursor: 0 });
  }
  return {
    result: counterexample ? 'failed' : interruption ? 'interrupted' : 'passed',
    completeWithinBounds: !counterexample && !interruption,
    configuration: config,
    budgets: budget,
    states: seen.size,
    transitions: edges,
    depth,
    elapsedMs: Math.round(performance.now() - started),
    interruption,
    nonvacuity,
    counterexample,
  };
}
