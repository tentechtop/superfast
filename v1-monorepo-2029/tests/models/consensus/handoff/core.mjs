// Independent handoff/admission abstraction. No business/SafetyCore/Recovery imports.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const MODEL_VERSION = '0.1.0';
function freezeDeep(value) {
  for (const nested of Object.values(value))
    if (nested && typeof nested === 'object') freezeDeep(nested);
  return Object.freeze(value);
}
export const TABLES = freezeDeep(
  JSON.parse(readFileSync(new URL('./configs.json', import.meta.url), 'utf8')),
);
for (const table of Object.values(TABLES))
  for (const members of [table.old, table.next]) {
    if (
      !members.length ||
      new Set(members.map(([key]) => key)).size !== members.length ||
      members.some(([key, weight]) => !key || !/^[1-9][0-9]*$/.test(weight))
    )
      throw new Error('Invalid fixed fixture snapshot');
  }
const fixtureCache = new Map();
const catalogCache = new Map();
export const MUTATIONS = [
  'early-h2',
  'volatile-transition',
  'new-set-for-old-proof',
  'ignore-unsupported',
  'qc2-only',
  'leader-list',
  'crash-forget-commitment',
];
export const hashToy = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const snapshot = (entries) => entries.map(([key, weight]) => ({ id: key, key, weight }));
export function makeConfig(input = {}) {
  const config = {
    fixture: 'C06',
    role: 'newcomer',
    maxView: 1,
    maxCrashes: 1,
    supportedR2: true,
    dataProfile: 'complete',
    catalog: 'minimal',
    mutation: null,
    ...input,
  };
  if (!TABLES[config.fixture]) throw new Error('Unknown fixture');
  if (!['newcomer', 'retained', 'exiting'].includes(config.role)) throw new Error('Unknown role');
  if (![0, 1].includes(config.maxView)) throw new Error('maxView must be 0/1');
  if (!Number.isInteger(config.maxCrashes) || config.maxCrashes < 0 || config.maxCrashes > 3)
    throw new Error('maxCrashes must be 0..3');
  if (typeof config.supportedR2 !== 'boolean') throw new Error('supportedR2 must be boolean');
  if (
    !['complete', 'missing-history', 'missing-block', 'missing-execution'].includes(
      config.dataProfile,
    )
  )
    throw new Error('Unknown data profile');
  if (!['minimal', 'all'].includes(config.catalog)) throw new Error('Unknown catalog');
  if (config.mutation !== null && !MUTATIONS.includes(config.mutation))
    throw new Error('Unknown mutation');
  const oldKeys = TABLES[config.fixture].old.map(([key]) => key);
  const nextKeys = TABLES[config.fixture].next.map(([key]) => key);
  const key =
    config.role === 'newcomer'
      ? nextKeys.find((key) => !oldKeys.includes(key))
      : config.role === 'exiting'
        ? oldKeys.find((key) => !nextKeys.includes(key))
        : nextKeys.find((key) => oldKeys.includes(key));
  if (!key) throw new Error(`No ${config.role} key in ${config.fixture}`);
  return { ...config, key };
}
export function fixture(config) {
  if (fixtureCache.has(config.fixture)) return fixtureCache.get(config.fixture);
  const old = snapshot(TABLES[config.fixture].old);
  const next = snapshot(TABLES[config.fixture].next);
  const oldId = hashToy({ members: old, rule: 'R1' });
  const nextId = hashToy({ members: next, rule: 'R2' });
  const endState = {
    height: 1,
    nextMembers: next,
    nextRules: 'R2',
    effectiveHeight: 2,
    governanceDelay: 0,
  };
  const endRoot = hashToy(endState);
  const blockHash = hashToy({ height: 1, parent: 'B0', rules: 'R1', oldId, endRoot });
  const leaderMembers = next.map((member, index) => ({
    ...member,
    weight: index === 0 ? '1000' : member.weight,
  }));
  const leaderId = hashToy({ members: leaderMembers, rule: 'R2' });
  const f = freezeDeep({
    old,
    next,
    oldId,
    nextId,
    endState,
    endRoot,
    blockHash,
    leaderMembers,
    leaderId,
  });
  fixtureCache.set(config.fixture, f);
  return f;
}
export function context(config, height, view, phase, blockHash = null) {
  const f = fixture(config);
  return {
    network: 'test-network',
    genesis: 'G0',
    height,
    rules: height === 1 ? 'R1' : 'R2',
    setId: height === 1 ? f.oldId : f.nextId,
    parent: height === 1 ? 'B0' : f.blockHash,
    view,
    phase,
    blockHash: blockHash ?? (height === 1 ? f.blockHash : 'H2-candidate'),
  };
}
export function logicalQC1(config, view) {
  return `typed-qc1:${hashToy(context(config, 1, view, 'PREPARE'))}`;
}
const clone = (value) => structuredClone(value);
function vote(config, member, view, phase) {
  return {
    validatorId: member.id,
    keyId: member.key,
    declaredWeight: '999999999999999999999',
    domain: {
      ...context(config, 1, view, phase),
      qc1ID: phase === 'COMMIT' ? logicalQC1(config, view) : null,
    },
    typedSignatureValid: true,
  };
}
function certificate(config, members, view, phase) {
  return {
    ...context(config, 1, view, phase),
    qc1ID: phase === 'COMMIT' ? logicalQC1(config, view) : null,
    votes: members.map((member) => vote(config, member, view, phase)),
  };
}
function proof(config, q1Members, q2Members, view) {
  const f = fixture(config);
  return {
    block: {
      height: 1,
      hash: f.blockHash,
      parent: 'B0',
      rules: 'R1',
      endStateRoot: f.endRoot,
      typedBlockValid: true,
    },
    qc1: certificate(config, q1Members, view, 'PREPARE'),
    qc2: certificate(config, q2Members, view, 'COMMIT'),
    executedEndState: clone(f.endState),
    leaderClaim: { members: clone(f.next), rules: 'R2', effectiveHeight: 2 },
  };
}
function quorumSubsets(members) {
  const total = members.reduce((sum, member) => sum + BigInt(member.weight), 0n);
  const results = [];
  for (let mask = 1; mask < 1 << members.length; mask += 1) {
    const subset = members.filter((_, index) => mask & (1 << index));
    const sum = subset.reduce((sum, member) => sum + BigInt(member.weight), 0n);
    if (3n * sum > 2n * total) results.push({ mask, subset });
  }
  return results;
}
export function proofCatalog(config) {
  const cacheKey = `${config.fixture}/${config.maxView}/${config.catalog}`;
  if (catalogCache.has(cacheKey)) return catalogCache.get(cacheKey);
  const f = fixture(config);
  const quorums = quorumSubsets(f.old);
  const canonical = proof(config, quorums[0].subset, quorums.at(-1).subset, 0);
  const result = [{ id: 'valid-v0', proof: canonical, expectedValid: true }];
  if (config.maxView === 1)
    result.push({
      id: 'valid-v1',
      proof: proof(config, quorums[0].subset, quorums.at(-1).subset, 1),
      expectedValid: true,
    });
  if (config.catalog === 'all') {
    for (let view = 0; view <= config.maxView; view += 1)
      for (const q1 of quorums)
        for (const q2 of quorums)
          result.push({
            id: `quorums-v${view}-${q1.mask}-${q2.mask}`,
            proof: proof(config, q1.subset, q2.subset, view),
            expectedValid: true,
          });
  }
  const altered = (id, change, expectedValid = false) => {
    const p = clone(canonical);
    change(p);
    result.push({ id, proof: p, expectedValid });
  };
  altered(
    'leader-claim',
    (p) => {
      p.leaderClaim.members = clone(f.leaderMembers);
    },
    true,
  );
  altered('new-set-signers', (p) => {
    p.qc1 = certificate(config, f.next, 0, 'PREPARE');
    p.qc2 = certificate(config, f.next, 0, 'COMMIT');
  });
  altered('new-weights-old-signers', (p) => {
    const selected = f.old.filter((member) => member.key === 'a1' || member.key === 'a2');
    p.qc1 = certificate(config, selected, 0, 'PREPARE');
    p.qc2 = certificate(config, selected, 0, 'COMMIT');
  });
  altered(
    config.fixture === 'BOUNDARY' ? 'exact-two-thirds' : 'two-first-members',
    (p) => {
      p.qc1 = certificate(config, f.old.slice(0, 2), 0, 'PREPARE');
      p.qc2 = certificate(config, f.old.slice(0, 2), 0, 'COMMIT');
    },
    config.fixture !== 'BOUNDARY',
  );
  altered('duplicate-key', (p) => {
    p.qc1.votes.push(clone(p.qc1.votes[0]));
  });
  altered('key-alias', (p) => {
    p.qc1.votes[0].validatorId = 'unregistered-alias';
  });
  altered('qc2-only', (p) => {
    p.qc1 = null;
  });
  altered('qc1-only', (p) => {
    p.qc2 = null;
  });
  altered('wrong-parent', (p) => {
    p.block.parent = 'untrusted-other-parent';
  });
  altered('wrong-end-root', (p) => {
    p.block.endStateRoot = 'leader-self-reported-root';
  });
  altered('wrong-end-state', (p) => {
    p.executedEndState.nextMembers = clone(f.leaderMembers);
  });
  altered('different-view', (p) => {
    p.qc2 = certificate(config, quorums.at(-1).subset, 1, 'COMMIT');
  });
  altered('different-block', (p) => {
    p.qc2.blockHash = 'other-block';
    p.qc2.votes.forEach((v) => {
      v.domain.blockHash = 'other-block';
    });
  });
  altered('wrong-qc1-id', (p) => {
    p.qc2.qc1ID = 'unrelated-qc1';
    p.qc2.votes.forEach((v) => {
      v.domain.qc1ID = 'unrelated-qc1';
    });
  });
  altered('wrong-phase', (p) => {
    p.qc2.phase = 'PREPARE';
    p.qc2.votes.forEach((v) => {
      v.domain.phase = 'PREPARE';
    });
  });
  for (const [field, wrong] of [
    ['network', 'foreign-network'],
    ['genesis', 'foreign-genesis'],
    ['height', 2],
    ['rules', 'R2'],
    ['setId', f.nextId],
    ['parent', 'other-parent'],
  ])
    altered(`wrong-${field}`, (p) => {
      p.qc1[field] = wrong;
      p.qc1.votes.forEach((v) => {
        v.domain[field] = wrong;
      });
    });
  altered('mixed-domains', (p) => {
    p.qc1.votes[0].domain.rules = 'R2';
  });
  altered('forged-typed-signature', (p) => {
    p.qc1.votes[0].typedSignatureValid = false;
  });
  freezeDeep(result);
  catalogCache.set(cacheKey, result);
  return result;
}
// The admission function is deliberately separate from the independent checker.
export function admitQC(config, qc, view, phase) {
  if (!qc || typeof qc !== 'object' || !Array.isArray(qc.votes) || qc.votes.length === 0)
    return false;
  const expected = {
    ...context(config, 1, view, phase),
    qc1ID: phase === 'COMMIT' ? logicalQC1(config, view) : null,
  };
  if (Object.entries(expected).some(([key, value]) => qc[key] !== value)) return false;
  const members =
    config.mutation === 'new-set-for-old-proof' ? fixture(config).next : fixture(config).old;
  const total = members.reduce((sum, member) => sum + BigInt(member.weight), 0n);
  const seen = new Set();
  let signedWeight = 0n;
  for (const v of qc.votes) {
    if (!v || typeof v !== 'object' || !v.domain || typeof v.domain !== 'object') return false;
    const member = members.find((member) => member.id === v.validatorId && member.key === v.keyId);
    if (
      !member ||
      v.typedSignatureValid !== true ||
      seen.has(v.keyId) ||
      Object.entries(expected).some(([key, value]) => v.domain[key] !== value)
    )
      return false;
    seen.add(v.keyId);
    signedWeight += BigInt(member.weight);
  }
  return 3n * signedWeight > 2n * total;
}
export function admitFinal(config, p) {
  const f = fixture(config);
  if (
    p?.block?.typedBlockValid !== true ||
    !p.executedEndState ||
    typeof p.executedEndState !== 'object' ||
    p.block.height !== 1 ||
    p.block.parent !== 'B0' ||
    p.block.rules !== 'R1' ||
    p.block.hash !== f.blockHash ||
    p.block.endStateRoot !== f.endRoot ||
    hashToy(p.executedEndState) !== f.endRoot
  )
    return false;
  const view = p.qc2?.view;
  if (
    !Number.isInteger(view) ||
    view < 0 ||
    view > config.maxView ||
    !admitQC(config, p.qc2, view, 'COMMIT')
  )
    return false;
  return config.mutation === 'qc2-only' || admitQC(config, p.qc1, view, 'PREPARE');
}
const emptyDisk = () => ({
  proof: null,
  intent: false,
  applied: false,
  receipt: false,
  complete: false,
  historyR1: false,
  transition: null,
  head: 0,
});
export function initialState(config) {
  return {
    mode: 'running',
    disk: emptyDisk(),
    caller: emptyDisk(),
    pending: null,
    required: emptyDisk(),
    proofVerified: null,
    executionVerified: false,
    transitionVerified: null,
    enabledH2: false,
    recoveredConfirmed: false,
    data: {
      history: config.dataProfile !== 'missing-history',
      block: config.dataProfile !== 'missing-block',
      execution: config.dataProfile !== 'missing-execution',
    },
    supportedR2: config.supportedR2,
    accepted: [],
    outputs: [],
    effects: 0,
    published: false,
    crashes: 0,
  };
}
function localProof(state) {
  return state.proofVerified ?? state.disk.proof;
}
function begin(state, kind, change) {
  const image = clone(state.caller);
  change(image);
  return { type: 'BeginWrite', kind, image };
}
const dataComplete = (state) => state.data.history && state.data.block && state.data.execution;
function appliedConfirmed(state) {
  return state.disk.applied && state.caller.applied && state.disk.complete && state.caller.complete;
}
function transitionConfirmed(state) {
  return state.disk.transition && state.caller.transition === state.disk.transition;
}
export function actions(state, config) {
  const result = [];
  const f = fixture(config);
  const catalog = proofCatalog(config);
  if (state.mode === 'crashed') return [{ type: 'Restart' }];
  if (state.crashes < config.maxCrashes) result.push({ type: 'Crash' });
  for (const field of ['history', 'block', 'execution'])
    if (!state.data[field])
      result.push({
        type: `Fetch${field === 'history' ? 'TrustedHistory' : field === 'block' ? 'Block' : 'Execution'}`,
      });
  if (!state.supportedR2) result.push({ type: 'InstallR2' });
  if (state.mode === 'recovering' || state.mode === 'syncing') {
    result.push({ type: 'RestartVerify' });
    return result;
  }
  if (state.mode === 'halted') return result;
  if (state.pending) {
    result.push({
      type: state.pending.flushed ? 'ReceiveAck' : 'FlushCommit',
      kind: state.pending.kind,
    });
    return result;
  }
  // Rechecking an already verified typed execution result is an observational stutter.
  if (dataComplete(state)) result.push({ type: 'VerifyExecution' });
  if (!localProof(state) && state.data.history && state.data.block)
    for (const input of catalog) result.push({ type: 'VerifyFinal', proof: input.id });
  if (state.proofVerified && !state.disk.intent)
    result.push(
      begin(state, 'commitIntent', (image) => {
        image.proof = state.proofVerified;
        image.intent = true;
      }),
    );
  if (state.disk.intent && !state.disk.applied && state.executionVerified && dataComplete(state))
    result.push(
      begin(state, 'apply', (image) => {
        image.applied = true;
        image.receipt = true;
        image.complete = true;
        image.historyR1 = true;
        image.head = 1;
      }),
    );
  if (appliedConfirmed(state) && !state.published) result.push({ type: 'PublishApplied' });
  if (
    appliedConfirmed(state) &&
    dataComplete(state) &&
    !state.transitionVerified &&
    !state.disk.transition
  )
    result.push({ type: 'VerifyTransition', source: 'authenticated-end-state' });
  if (state.transitionVerified && !state.disk.transition)
    result.push(
      begin(state, 'transition', (image) => {
        image.transition = state.transitionVerified;
      }),
    );
  const ready = appliedConfirmed(state) && transitionConfirmed(state) && dataComplete(state);
  const looseEarly = config.mutation === 'early-h2' && localProof(state) && state.executionVerified;
  const looseTransition =
    config.mutation === 'volatile-transition' &&
    appliedConfirmed(state) &&
    state.transitionVerified;
  if (!state.enabledH2 && (ready || looseEarly || looseTransition)) {
    if (state.supportedR2 || config.mutation === 'ignore-unsupported')
      result.push({ type: 'EnableH2' });
    else if (state.mode !== 'unsupported') result.push({ type: 'StopUnsupported' });
  }
  for (let height = 1; height <= 2; height += 1) {
    const table =
      height === 1 ? f.old : state.disk.transition === 'leader' ? f.leaderMembers : f.next;
    const member = table.find((member) => member.key === config.key);
    const allowed =
      height === 1
        ? !localProof(state) && dataComplete(state) && state.executionVerified
        : state.enabledH2;
    if (!allowed || !member) continue;
    for (let view = 0; view <= config.maxView; view += 1)
      if (!state.outputs.some((out) => out.height === height && out.view === view))
        result.push({
          type: 'EmitVoteEligibility',
          key: config.key,
          height,
          view,
          weight: member.weight,
          domain: {
            ...context(config, height, view, 'PREPARE'),
            setId:
              height === 2 && state.disk.transition === 'leader'
                ? f.leaderId
                : height === 1
                  ? f.oldId
                  : f.nextId,
          },
        });
  }
  return result;
}
export function transition(state, action, config) {
  if (
    !actions(state, config).some(
      (candidate) => JSON.stringify(candidate) === JSON.stringify(action),
    )
  )
    throw new Error(`Disabled action: ${JSON.stringify(action)}`);
  const next = clone(state);
  switch (action.type) {
    case 'VerifyFinal': {
      const input = proofCatalog(config).find((input) => input.id === action.proof);
      if (admitFinal(config, input.proof)) {
        next.proofVerified = input.id;
        next.accepted.push(input.id);
      }
      break;
    }
    case 'VerifyExecution':
      next.executionVerified = true;
      break;
    case 'BeginWrite':
      next.pending = { ...clone(action), flushed: false };
      break;
    case 'FlushCommit':
      next.disk = clone(next.pending.image);
      next.pending.flushed = true;
      if (next.pending.kind === 'apply') next.effects += 1;
      break;
    case 'ReceiveAck':
      next.caller = clone(next.disk);
      next.required = clone(next.disk);
      next.pending = null;
      break;
    case 'VerifyTransition': {
      const p = proofCatalog(config).find((input) => input.id === localProof(state)).proof;
      next.transitionVerified =
        config.mutation === 'leader-list' &&
        hashToy(p.leaderClaim.members) !== hashToy(fixture(config).next)
          ? 'leader'
          : 'expected';
      break;
    }
    case 'EnableH2':
      next.enabledH2 = true;
      next.mode = 'running';
      break;
    case 'StopUnsupported':
      next.mode = 'unsupported';
      break;
    case 'PublishApplied':
      next.published = true;
      break;
    case 'EmitVoteEligibility':
      next.outputs.push(clone(action));
      break;
    case 'Crash':
      next.mode = 'crashed';
      next.pending = null;
      next.caller = null;
      next.proofVerified = null;
      next.executionVerified = false;
      next.transitionVerified = null;
      next.enabledH2 = false;
      next.recoveredConfirmed = false;
      next.crashes += 1;
      if (config.mutation === 'crash-forget-commitment') next.disk = emptyDisk();
      break;
    case 'Restart':
      next.mode = 'recovering';
      next.caller = clone(next.disk);
      break;
    case 'RestartVerify': {
      const p =
        next.disk.proof &&
        proofCatalog(config).find((input) => input.id === next.disk.proof)?.proof;
      const empty =
        next.disk.proof === null &&
        !next.disk.intent &&
        !next.disk.applied &&
        !next.disk.receipt &&
        !next.disk.complete &&
        !next.disk.historyR1 &&
        next.disk.head === 0 &&
        next.disk.transition === null;
      const validDisk =
        empty ||
        (p &&
          admitFinal(config, p) &&
          next.disk.intent &&
          [next.disk.applied, next.disk.receipt, next.disk.complete, next.disk.historyR1].every(
            (value) => value === next.disk.applied,
          ) &&
          next.disk.head === (next.disk.applied ? 1 : 0) &&
          (!next.disk.transition || (next.disk.applied && next.disk.transition === 'expected')));
      if (!dataComplete(next)) next.mode = 'syncing';
      else if (!validDisk) next.mode = 'halted';
      else {
        next.caller = clone(next.disk);
        next.recoveredConfirmed = true;
        next.proofVerified = next.disk.proof;
        next.executionVerified = true;
        next.mode = next.disk.applied && !next.supportedR2 ? 'unsupported' : 'running';
      }
      break;
    }
    case 'InstallR2':
      next.supportedR2 = true;
      next.enabledH2 = false;
      next.executionVerified = false;
      next.proofVerified = null;
      next.transitionVerified = null;
      next.pending = null;
      next.mode = 'recovering';
      break;
    case 'FetchTrustedHistory':
      next.data.history = true;
      break;
    case 'FetchBlock':
      next.data.block = true;
      break;
    case 'FetchExecution':
      next.data.execution = true;
      break;
    default:
      throw new Error(`Unknown action ${action.type}`);
  }
  return next;
}
export const stateKey = (state) => JSON.stringify(state);
export function select(state, config, match) {
  const chosen = actions(state, config).find((action) =>
    Object.entries(match).every(
      ([key, value]) => JSON.stringify(action[key]) === JSON.stringify(value),
    ),
  );
  if (!chosen) throw new Error(`No enabled action ${JSON.stringify(match)}`);
  return chosen;
}
