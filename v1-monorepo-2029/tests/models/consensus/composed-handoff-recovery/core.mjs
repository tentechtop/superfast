// Offline consumer of the unchanged public Recovery and Handoff transitions.
// The two recovery slots are explicitly alpha-renamed fixed-height abstractions,
// not a configurable native signer or a proof of F2 seven-field wire encoding.
import * as R from '../recovery/core.mjs';
import * as H from '../handoff/core.mjs';
import { violations as recoveryViolations } from '../recovery/checker.mjs';
import { violations as handoffViolations } from '../handoff/checker.mjs';

export const VERSION = '0.1.0';
export const MUTATIONS = ['missing-admission-gate', 'missing-recovery-completion'];
export const CHAIN_ID = '8000000000000000000000000000000000000000000000000000000000000029';
const copy = (value) => structuredClone(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function makeConfig(input = {}) {
  const c = {
    role: 'retained',
    supportedR2: true,
    dataProfile: 'complete',
    mutation: null,
    ...input,
  };
  if (!['retained', 'exiting'].includes(c.role)) throw new Error('one old honest subject required');
  if (c.mutation !== null && !MUTATIONS.includes(c.mutation)) throw new Error('unknown mutation');
  c.recovery = R.makeConfig({ world: 'A', maxView: 1, maxCrashes: 1, maxSends: 2 });
  c.handoff = H.makeConfig({
    fixture: 'OVERLAP',
    role: c.role,
    maxView: 1,
    maxCrashes: 1,
    supportedR2: c.supportedR2,
    dataProfile: c.dataProfile,
    catalog: 'minimal',
  });
  return c;
}
export function context(config, height) {
  const f = H.fixture(config.handoff);
  return {
    networkID: 'test-network',
    chainID: CHAIN_ID,
    genesisHash: 'G0',
    height,
    rulesDigest: height === 1 ? 'R1' : 'R2',
    setDigest: height === 1 ? f.oldId : f.nextId,
    parentHash: height === 1 ? 'B0' : f.blockHash,
  };
}
export function mapping(config) {
  const f = H.fixture(config.handoff);
  return {
    trustedH0: {
      networkID: 'test-network',
      chainID: CHAIN_ID,
      genesisHash: 'G0',
      height: 0,
      hash: 'B0',
    },
    subject: config.handoff.key,
    recoveryKey: R.KEY_ID,
    recoveryLegacyContext: R.CONTEXT,
    slots: [1, 2].map((height) => ({
      slot: `r${height}`,
      context: context(config, height),
      legacyWorldA: height === 1 ? f.blockHash : 'H2-candidate',
      legacyWorldB: 'unbound-rejected',
      assumption:
        'separate per-height alpha-renaming;legacy context/key unchanged,not seven-field authentication',
    })),
    finalInput: {
      handoffCatalog: 'valid-v1',
      recoveryCertificate: 'verified-FinalProof-A',
      assumption:
        'typed valid H1 proof supplied externally;Recovery does not form QC;SafetyCore not called',
    },
  };
}
export function initialState(config) {
  return {
    r1: R.initialState(),
    r2: R.initialState(),
    h: H.initialState(config.handoff),
    bindings: mapping(config),
    epoch: 0,
    serial: 0,
    pendingTokens: { r1: null, r2: null, h: null },
    captured: [],
    signHistory: [],
    applyHistory: [],
    sendHistory: [],
    callbackHistory: [],
    admissions: [],
  };
}
const hazard = (s) => !!(s.r1.knownHazard || s.r2.knownHazard || s.h.mode === 'halted');
const dataComplete = (s) => s.h.data.history && s.h.data.block && s.h.data.execution;
function completeRecovery(s) {
  return (
    s.r1.mode === 'ready' &&
    !s.r1.pending &&
    s.r1.local &&
    ['final', 'intent', 'state', 'receipt', 'complete', 'applied'].every(
      (k) => s.r1.disk[k] === 1 && s.r1.local[k] === 1,
    )
  );
}
function completeHandoff(s) {
  return (
    !s.h.pending &&
    s.h.caller &&
    ['intent', 'applied', 'receipt', 'complete', 'historyR1'].every(
      (k) => s.h.disk[k] && s.h.caller[k],
    ) &&
    s.h.disk.head === 1 &&
    s.h.caller.head === 1
  );
}
function admission(s, c) {
  return (
    !hazard(s) &&
    s.r1.mode === 'ready' &&
    !s.r1.pending &&
    dataComplete(s) &&
    completeHandoff(s) &&
    s.h.enabledH2 &&
    s.h.supportedR2 &&
    s.h.mode === 'running' &&
    s.h.disk.transition === 'expected' &&
    s.h.caller.transition === 'expected' &&
    (c.mutation === 'missing-recovery-completion' || completeRecovery(s))
  );
}
const member = (c, height) =>
  (height === 1 ? H.fixture(c.handoff).old : H.fixture(c.handoff).next).find(
    (m) => m.key === c.handoff.key,
  );
const eligible = (s, height, view) =>
  s.h.outputs.some((o) => o.height === height && o.view === view);
function allowed(s, c, slot, a) {
  if (slot !== 'h' && a.type === 'BeginWrite' && a.kind === 'intent' && a.block !== 1) return false;
  if (slot === 'h') {
    if (a.type === 'VerifyFinal') return a.proof === 'valid-v1';
    if (a.type === 'BeginWrite' && a.kind === 'commitIntent')
      return (
        s.r1.mode === 'ready' && !s.r1.pending && s.r1.disk.final === 1 && s.r1.local.final === 1
      );
    if ((a.type === 'BeginWrite' && a.kind === 'apply') || a.type === 'PublishApplied')
      return c.mutation === 'missing-recovery-completion' || completeRecovery(s);
    if (a.type === 'EnableH2')
      return (
        !hazard(s) &&
        s.r1.mode === 'ready' &&
        !s.r1.pending &&
        (c.mutation === 'missing-recovery-completion' || completeRecovery(s))
      );
    if (a.type === 'EmitVoteEligibility')
      return (
        !hazard(s) &&
        (a.height === 2 ? admission(s, c) : s.r1.mode === 'ready' && s.r1.local.entry === a.view)
      );
    return true;
  }
  if (a.type === 'ObserveHazard') return true;
  if (slot === 'r2') {
    if (
      a.type === 'PublishApplied' ||
      (a.type === 'BeginWrite' && ['finalIntent', 'apply'].includes(a.kind))
    )
      return false;
    if (c.mutation === 'missing-admission-gate') return true;
    if (!admission(s, c) || !member(c, 2)) return false;
    if (a.type === 'BeginWrite' && a.kind === 'intent') return eligible(s, 2, a.view);
    return true;
  }
  if (a.type === 'Enable') return !hazard(s);
  if (a.type === 'Sign' || (a.type === 'BeginWrite' && a.kind === 'intent')) {
    if (hazard(s) || s.h.enabledH2 || s.h.proofVerified || s.h.disk.proof) return false;
    const view = a.type === 'Sign' ? R.atom(a.atom).view : a.view;
    return view === undefined || eligible(s, 1, view);
  }
  if (a.type === 'BeginWrite' && a.kind === 'finalIntent')
    return !!(s.h.proofVerified || s.h.disk.proof);
  if (a.type === 'BeginWrite' && a.kind === 'apply')
    return s.h.executionVerified && dataComplete(s);
  if (a.type === 'PublishApplied') return completeHandoff(s);
  return true;
}
export function actions(s, c) {
  const r1 = R.actions(s.r1, c.recovery),
    r2 = R.actions(s.r2, c.recovery),
    h = H.actions(s.h, c.handoff);
  const lists = { r1, r2, h },
    out = [];
  for (const type of ['Crash', 'Restart'])
    if (Object.values(lists).every((list) => list.some((a) => a.type === type)))
      out.push({ slot: 'host', type });
  for (const [slot, list] of Object.entries(lists))
    for (const action of list) {
      if (['Crash', 'Restart'].includes(action.type) || !allowed(s, c, slot, action)) continue;
      const height =
        slot === 'r2' ||
        (slot === 'h' &&
          ['EnableH2', 'EmitVoteEligibility'].includes(action.type) &&
          action.height !== 1)
          ? 2
          : 1;
      out.push({
        slot,
        context: context(c, height),
        action,
        ...(action.type === 'ReceiveAck' ? { token: copy(s.pendingTokens[slot]) } : {}),
      });
    }
  return out;
}
export function select(s, c, slot, match) {
  const a = actions(s, c).find(
    (e) =>
      e.slot === slot &&
      (slot === 'host'
        ? e.type === match.type
        : Object.entries(match).every(([k, v]) => same(e.action[k], v))),
  );
  if (!a) throw new Error(`Disabled composed edge ${slot}:${JSON.stringify(match)}`);
  return a;
}
export function step(s, envelope, c) {
  if (!actions(s, c).some((a) => same(a, envelope)))
    throw new Error('disabled or foreign complete-context envelope');
  const n = copy(s),
    edges = [];
  if (envelope.slot === 'host') {
    for (const slot of ['r1', 'r2', 'h']) {
      const api = slot === 'h' ? H : R,
        cfg = slot === 'h' ? c.handoff : c.recovery;
      const edge = api.select(s[slot], cfg, { type: envelope.type });
      n[slot] = api.transition(s[slot], edge, cfg);
      edges.push({ slot, edge });
    }
    if (envelope.type === 'Crash') {
      n.epoch++;
      n.pendingTokens = { r1: null, r2: null, h: null };
    }
  } else {
    const { slot, action: edge } = envelope,
      api = slot === 'h' ? H : R;
    n[slot] = api.transition(s[slot], edge, slot === 'h' ? c.handoff : c.recovery);
    edges.push({ slot, edge });
    if (edge.type === 'BeginWrite') {
      const token = {
        epoch: s.epoch,
        serial: ++n.serial,
        slot,
        kind: edge.kind,
        context: copy(envelope.context),
      };
      n.pendingTokens[slot] = token;
      n.captured.push(copy(token));
    }
    if (edge.type === 'ReceiveAck') {
      n.callbackHistory.push({ token: copy(envelope.token), accepted: true });
      n.pendingTokens[slot] = null;
    }
    if (edge.type === 'Sign')
      n.signHistory.push({
        slot,
        context: copy(envelope.context),
        subject: c.handoff.key,
        legacyAtom: R.atom(edge.atom),
        weight: member(c, slot === 'r2' ? 2 : 1)?.weight ?? null,
        epoch: s.epoch,
      });
    if (edge.type === 'Send')
      n.sendHistory.push({
        slot,
        context: copy(envelope.context),
        atom: edge.atom,
        bytes: edge.bytes,
        resend: edge.resend,
        epoch: s.epoch,
      });
    if (edge.type === 'FlushCommit' && s[slot].pending.kind === 'apply')
      n.applyHistory.push({
        projection: slot,
        height: 1,
        block: H.fixture(c.handoff).blockHash,
        epoch: s.epoch,
      });
    if (slot === 'h' && edge.type === 'EnableH2')
      n.admissions.push({ context: context(c, 2), epoch: s.epoch });
  }
  const faults = [];
  for (const { slot, edge } of edges) {
    const found =
      slot === 'h'
        ? handoffViolations(n.h, c.handoff, s.h, edge)
        : recoveryViolations(n[slot], s[slot], edge);
    faults.push(...found.map((f) => ({ ...f, id: `${slot}/${f.id}` })));
  }
  faults.push(...violations(n, s, envelope, c));
  return { state: n, edges, violations: faults };
}
// External late callback queue. Never invents an old module ACK or restores a stale instance.
export function deliverCallback(s, token, c) {
  const a = actions(s, c).find(
    (e) => e.slot === token.slot && e.action?.type === 'ReceiveAck' && same(e.token, token),
  );
  if (a && token.epoch === s.epoch) return { ...step(s, a, c), accepted: true };
  const n = copy(s);
  n.callbackHistory.push({ token: copy(token), accepted: false });
  return { state: n, edges: [], violations: violations(n, s, null, c), accepted: false };
}
// Direct observer facts. It does not call admission()/allowed() or use observer
// history to enable a signer. A and Handoff effects are two projections of H1,
// never two economic applications; each must retain its own single flush fact.
export function violations(n, p, envelope, c) {
  const out = [],
    fail = (id, detail) => out.push({ id, detail });
  if (!same(n.bindings, mapping(c)))
    fail('C00', 'complete trusted context/subject binding changed');
  for (const field of [
    'signHistory',
    'applyHistory',
    'sendHistory',
    'callbackHistory',
    'admissions',
  ])
    if (!same(n[field].slice(0, p[field].length), p[field]))
      fail('C04', `${field} lost irreversible prefix`);
  for (const event of n.callbackHistory.slice(p.callbackHistory.length))
    if (event.accepted) {
      const token = event.token,
        before = p[token.slot];
      if (
        token.epoch !== p.epoch ||
        !same(token, p.pendingTokens[token.slot]) ||
        !before?.pending?.flushed ||
        before.pending.kind !== token.kind ||
        n[token.slot].pending !== null
      )
        fail('C09', 'accepted callback is not the current flushed request/instance');
    }
  for (const projection of ['r1', 'h']) {
    const count = n.applyHistory.filter((a) => a.projection === projection).length;
    if (count > 1 || count !== n[projection].effects)
      fail('C05', `${projection} duplicate/lost apply effect`);
  }
  if (envelope?.slot === 'r2' && envelope.action.type === 'Sign') {
    const hd = p.h.disk,
      hc = p.h.caller,
      rd = p.r1.disk,
      rl = p.r1.local;
    if (
      !p.h.enabledH2 ||
      p.h.mode !== 'running' ||
      !p.h.supportedR2 ||
      p.h.pending ||
      !hc ||
      hd.transition !== 'expected' ||
      hc.transition !== 'expected' ||
      !hd.proof ||
      !hc.proof ||
      hd.head !== 1 ||
      hc.head !== 1 ||
      !['intent', 'applied', 'receipt', 'complete', 'historyR1'].every((k) => hd[k] && hc[k]) ||
      !p.h.data.history ||
      !p.h.data.block ||
      !p.h.data.execution
    )
      fail('C01', 'actual H2 Sign without confirmed historical application/transition/support');
    if (
      p.r1.mode !== 'ready' ||
      p.r1.pending ||
      !rl ||
      !['final', 'intent', 'state', 'receipt', 'complete', 'applied'].every(
        (k) => rd[k] === 1 && rl[k] === 1,
      )
    )
      fail('C02', 'actual H2 Sign before Recovery H1 completion/recheck');
    if (p.r1.knownHazard || p.r2.knownHazard || p.h.mode === 'halted')
      fail('C03', 'other ready component bypassed known HALT');
    const m = H.fixture(c.handoff).next.find((v) => v.key === c.handoff.key);
    if (!m || n.signHistory.at(-1).weight !== m.weight)
      fail('C06', 'exited member or wrong new weight signed');
  }
  if (envelope?.slot === 'r1' && envelope.action.type === 'Sign' && p.h.enabledH2)
    fail('C07', 'new old-height signature after H2 admission');
  if (envelope?.action?.type === 'Sign') {
    const height = envelope.slot === 'r2' ? 2 : 1;
    if (!same(envelope.context, context(c, height)))
      fail('C00', 'signature lost a complete context field');
    if (n.signHistory.at(-1).legacyAtom.block === 'B')
      fail('C08', 'signature for unbound abstract candidate');
  }
  return out;
}
export const stateKey = (s) => JSON.stringify(s);
