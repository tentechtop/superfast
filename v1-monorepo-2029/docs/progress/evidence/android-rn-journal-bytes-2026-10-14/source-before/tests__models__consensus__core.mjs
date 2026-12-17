// Standalone finite model. This file imports no node/business implementation.
export const MODEL_VERSION = '0.1.0';
export const MUTATIONS = Object.freeze({
  'one-phase-final': 'I05',
  'quorum-ge': 'I04',
  'count-duplicates': 'I04',
  'sign-before-persist': 'I03',
  'timeout-clear-lock': 'I07',
  'old-vote-after-exit': 'I06',
});
export const CONTEXT = Object.freeze({
  network: 'MODEL-NETWORK',
  genesis: 'MODEL-GENESIS',
  height: 1,
  rules: 'MODEL-RULES',
  set: 'MODEL-SET',
  parent: 'MODEL-VERIFIED-PARENT',
});

export function makeConfig(input, maxView = 2, mutation = null) {
  if (!Number.isInteger(maxView) || maxView < 0 || maxView > 2) {
    throw new Error('This model supports maxView=0..2 only.');
  }
  if (input.weights.length !== 4) throw new Error('This slice requires four members.');
  const weights = input.weights.map((value) => {
    if (!/^[1-9][0-9]*$/.test(String(value))) throw new Error('Weights must be positive integers.');
    return BigInt(value);
  });
  const byzantine = new Set(input.byzantine);
  if ([...byzantine].some((id) => !Number.isInteger(id) || id < 1 || id > 4)) {
    throw new Error('Unknown Byzantine member.');
  }
  const total = weights.reduce((sum, weight) => sum + weight, 0n);
  const faulty = [...byzantine].reduce((sum, id) => sum + weights[id - 1], 0n);
  if (3n * faulty >= total) throw new Error('Normal configuration requires 3F<W.');
  if (mutation !== null && !Object.hasOwn(MUTATIONS, mutation))
    throw new Error('Unknown mutation.');
  const honest = [1, 2, 3, 4].filter((id) => !byzantine.has(id));
  const maskWeights = Array.from({ length: 16 }, (_, mask) =>
    weights.reduce((sum, weight, index) => sum + ((mask & (1 << index)) !== 0 ? weight : 0n), 0n),
  );
  return {
    id: input.id,
    weights,
    byzantine,
    honest,
    total,
    faulty,
    maxView,
    mutation,
    maskWeights,
    byzantineMask: [...byzantine].reduce((mask, id) => mask | (1 << (id - 1)), 0),
  };
}

export function exactWeight(config, signerIds) {
  const unique = new Set(signerIds);
  if ([...unique].some((id) => !Number.isInteger(id) || id < 1 || id > config.weights.length)) {
    return null;
  }
  return [...unique].reduce((sum, id) => sum + config.weights[id - 1], 0n);
}

export function strictQuorum(config, signerIds) {
  const weight = exactWeight(config, signerIds);
  return weight !== null && 3n * weight > 2n * config.total;
}

export function statement(phase, view, block, context = CONTEXT) {
  const base = { context, phase, view, block };
  if (phase === 'COMMIT') base.qc1Id = qc1Id(view, block, context);
  return base;
}

// An injective typed tuple, not a production hash or F2 encoding.
export function qc1Id(view, block, context = CONTEXT) {
  return JSON.stringify([
    context.network,
    context.genesis,
    context.height,
    context.rules,
    context.set,
    context.parent,
    'PREPARE',
    view,
    block,
  ]);
}

function sameContext(left, right) {
  return Object.keys(CONTEXT).every((key) => left?.[key] === right?.[key]);
}

export function verifyCertificate(config, proof, expected) {
  if (!sameContext(proof?.statement?.context, expected.context)) return false;
  if (
    proof.statement.phase !== expected.phase ||
    proof.statement.view !== expected.view ||
    proof.statement.block !== expected.block
  )
    return false;
  if (expected.phase === 'COMMIT' && proof.statement.qc1Id !== expected.qc1Id) return false;
  // Each signature atom binds the full proposition and canonical member ID.
  if (!Array.isArray(proof.signatures) || proof.signatures.length === 0) return false;
  if (proof.signatures.some((atom) => JSON.stringify(atom.statement) !== JSON.stringify(expected)))
    return false;
  return strictQuorum(
    config,
    proof.signatures.map((atom) => atom.signer),
  );
}

const slot = (config, honestIndex, view) => honestIndex * (config.maxView + 1) + view;
const proposition = (view, block) => view * 2 + block - 1;
const lockView = (lock) => (lock === 0 ? -1 : Math.floor((lock - 1) / 2));
const lockBlock = (lock) => (lock === 0 ? 0 : ((lock - 1) % 2) + 1);
const bit = (view, block) => 1 << proposition(view, block);
const idsFromMask = (mask) => [1, 2, 3, 4].filter((id) => (mask & (1 << (id - 1))) !== 0);

export function initialState(config) {
  const count = config.honest.length;
  const slots = count * (config.maxView + 1);
  return {
    view: Array(count).fill(0),
    floor: Array(count).fill(0),
    exit: Array(count).fill(0),
    lock: Array(count).fill(0),
    j1: Array(slots).fill(0),
    s1: Array(slots).fill(0),
    justify: Array(slots).fill(0),
    j2: Array(slots).fill(0),
    s2: Array(slots).fill(0),
    exitJournal: Array(count).fill(0),
    exitSigned: Array(count).fill(0),
    proposal: Array(config.maxView + 1).fill(0),
    proposalJustify: Array(config.maxView + 1).fill(0),
    final: Array(count).fill(0),
    applied: Array(count).fill(0),
    halted: Array(count).fill(0),
    bound: Array(count).fill(0),
    qc1: 0,
    qc2: 0,
    tc: 0,
  };
}

const ARRAY_FIELDS = Object.keys(
  initialState(makeConfig({ id: 'key', weights: ['1', '1', '1', '1'], byzantine: [4] })),
).filter((field) => !['qc1', 'qc2', 'tc'].includes(field));

// No history pruning, node permutation, lock/EXIT or first/second-phase collapse.
export function stateKey(state) {
  return String.fromCharCode(
    ...ARRAY_FIELDS.flatMap((field) => state[field]),
    state.qc1,
    state.qc2,
    state.tc,
  );
}

function edge(state, action, edits = []) {
  const next = { ...state };
  const copied = new Set();
  for (const [field, index, value] of edits) {
    if (index === null) next[field] = value;
    else {
      if (!copied.has(field)) {
        next[field] = state[field].slice();
        copied.add(field);
      }
      next[field][index] = value;
    }
  }
  return { state: next, action };
}

function voteMask(config, state, phase, view, block) {
  let mask = config.byzantineMask;
  for (let node = 0; node < config.honest.length; node += 1) {
    if (state[phase][slot(config, node, view)] === block) mask |= 1 << (config.honest[node] - 1);
  }
  return mask;
}

function exitMask(config, state, target) {
  let mask = config.byzantineMask;
  for (let node = 0; node < config.honest.length; node += 1) {
    if ((state.exitSigned[node] & (1 << (target - 1))) !== 0)
      mask |= 1 << (config.honest[node] - 1);
  }
  return mask;
}

function buildProof(config, mask) {
  const unique = idsFromMask(mask);
  if (config.mutation === 'count-duplicates') {
    // Raw repeated authenticated packets, each mapped to the same member ID.
    const raw = Array(3).fill(unique[0]);
    const weight = raw.reduce((sum, id) => sum + config.weights[id - 1], 0n);
    return 3n * weight > 2n * config.total ? raw : null;
  }
  const weight = config.maskWeights[mask];
  const accepts =
    config.mutation === 'quorum-ge'
      ? 3n * weight >= 2n * config.total
      : 3n * weight > 2n * config.total;
  return accepts ? unique : null;
}

function active(state, node, view) {
  return (
    !state.halted[node] &&
    !state.bound[node] &&
    !state.final[node] &&
    state.view[node] === view &&
    state.exit[node] <= view
  );
}

export function safe1(state, node, view, block, justify) {
  if (justify !== 0) {
    if (
      (state.qc1 & (1 << (justify - 1))) === 0 ||
      lockView(justify) >= view ||
      lockBlock(justify) !== block
    )
      return false;
  }
  const lock = state.lock[node];
  return (
    lock === 0 || lockBlock(lock) === block || (justify !== 0 && lockView(justify) > lockView(lock))
  );
}

function* proposals(config, state, view) {
  const leader = (((1 % 4) + (view % 4)) % 4) + 1;
  if (config.byzantine.has(leader)) {
    for (const block of [1, 2]) {
      yield { block, justify: 0 };
      for (let previous = 0; previous < view; previous += 1) {
        if ((state.qc1 & bit(previous, block)) !== 0)
          yield { block, justify: proposition(previous, block) + 1 };
      }
    }
  } else if (state.proposal[view] !== 0) {
    yield { block: state.proposal[view], justify: state.proposalJustify[view] };
  }
}

function lockEdits(state, node, qc) {
  if (lockView(qc) > lockView(state.lock[node])) return [['lock', node, qc]];
  if (lockView(qc) === lockView(state.lock[node]) && lockBlock(qc) !== lockBlock(state.lock[node]))
    return [['halted', node, 1]];
  return [];
}

// The scheduler chooses any enabled edge. No fairness, clock, or delivery bound.
export function* transitions(config, state) {
  const count = config.honest.length;
  // Byzantine atoms for both blocks, phases, all bounded views and EXIT targets
  // are available initially. The adversary may reveal any subset at any time.
  for (let view = 0; view <= config.maxView; view += 1) {
    for (const block of [1, 2]) {
      const flag = bit(view, block);
      if ((state.qc1 & flag) === 0) {
        const rawSigners = buildProof(config, voteMask(config, state, 's1', view, block));
        if (rawSigners)
          yield edge(state, { type: 'BuildQC1', view, block, rawSigners }, [
            ['qc1', null, state.qc1 | flag],
          ]);
      }
      if ((state.qc1 & flag) !== 0 && (state.qc2 & flag) === 0) {
        const rawSigners = buildProof(config, voteMask(config, state, 's2', view, block));
        if (rawSigners)
          yield edge(
            state,
            { type: 'BuildQC2', view, block, rawSigners, qc1Id: qc1Id(view, block) },
            [['qc2', null, state.qc2 | flag]],
          );
      }
      for (let node = 0; node < count; node += 1) {
        if (state.halted[node]) continue;
        const finalSource = config.mutation === 'one-phase-final' ? state.qc1 : state.qc2;
        if ((finalSource & flag) !== 0 && state.final[node] === 0) {
          yield edge(state, { type: 'VerifyFinal', node: config.honest[node], view, block }, [
            ['final', node, block],
            ...lockEdits(state, node, proposition(view, block) + 1),
          ]);
        }
        if (
          (state.qc1 & flag) !== 0 &&
          view <= state.view[node] &&
          (!state.final[node] || state.final[node] === block)
        ) {
          const edits = lockEdits(state, node, proposition(view, block) + 1);
          if (edits.length)
            yield edge(state, { type: 'LearnQC1', node: config.honest[node], view, block }, edits);
        }
      }
    }
  }
  for (let node = 0; node < count; node += 1) {
    if (state.final[node] !== 0 && state.applied[node] === 0) {
      yield edge(
        state,
        { type: 'CommitAbstract', node: config.honest[node], block: state.final[node] },
        [['applied', node, state.final[node]]],
      );
    }
  }
  for (let view = 0; view <= config.maxView; view += 1) {
    const leaderId = (((1 % 4) + (view % 4)) % 4) + 1;
    const leader = config.honest.indexOf(leaderId);
    if (
      leader >= 0 &&
      active(state, leader, view) &&
      state.proposal[view] === 0 &&
      lockView(state.lock[leader]) < view
    ) {
      const justify = state.lock[leader];
      for (const block of justify === 0 ? [1, 2] : [lockBlock(justify)]) {
        // Slow/fast timing gate deliberately over-approximated as open.
        yield edge(state, { type: 'LeaderPropose', node: leaderId, view, block, justify }, [
          ['proposal', view, block],
          ['proposalJustify', view, justify],
        ]);
      }
    }
    for (let node = 0; node < count; node += 1) {
      const index = slot(config, node, view);
      if (active(state, node, view)) {
        for (const proposal of proposals(config, state, view)) {
          const { block, justify } = proposal;
          if (
            state.j1[index] === 0 &&
            (state.j2[index] === 0 || state.j2[index] === block) &&
            safe1(state, node, view, block, justify)
          ) {
            if (config.mutation === 'sign-before-persist' && state.s1[index] === 0) {
              yield edge(
                state,
                { type: 'SignVote1', node: config.honest[node], view, block, justify },
                [['s1', index, block]],
              );
            }
            yield edge(
              state,
              { type: 'PersistVote1Intent', node: config.honest[node], view, block, justify },
              [
                ['j1', index, block],
                ['justify', index, justify],
                ...(justify === 0 ? [] : lockEdits(state, node, justify)),
              ],
            );
          }
        }
        const block = lockBlock(state.lock[node]);
        if (
          lockView(state.lock[node]) === view &&
          (state.qc1 & bit(view, block)) !== 0 &&
          state.j2[index] === 0 &&
          (state.j1[index] === 0 || state.j1[index] === block)
        ) {
          yield edge(
            state,
            { type: 'PersistVote2Intent', node: config.honest[node], view, block },
            [['j2', index, block]],
          );
        }
      }
      const maySign =
        active(state, node, view) ||
        (config.mutation === 'old-vote-after-exit' && !state.final[node] && !state.halted[node]);
      if (
        maySign &&
        state.j1[index] !== 0 &&
        state.s1[index] === 0 &&
        safe1(state, node, view, state.j1[index], state.justify[index])
      ) {
        yield edge(
          state,
          {
            type: 'SignVote1',
            node: config.honest[node],
            view,
            block: state.j1[index],
            justify: state.justify[index],
          },
          [['s1', index, state.j1[index]]],
        );
      }
      if (
        maySign &&
        state.j2[index] !== 0 &&
        state.s2[index] === 0 &&
        lockBlock(state.lock[node]) === state.j2[index] &&
        lockView(state.lock[node]) >= view
      ) {
        yield edge(
          state,
          { type: 'SignVote2', node: config.honest[node], view, block: state.j2[index] },
          [['s2', index, state.j2[index]]],
        );
      }
    }
  }
  for (let target = 1; target <= config.maxView + 1; target += 1) {
    const targetBit = 1 << (target - 1);
    const mask = exitMask(config, state, target);
    if ((state.tc & targetBit) === 0 && 3n * config.maskWeights[mask] > 2n * config.total) {
      yield edge(state, { type: 'BuildTC', target, rawSigners: idsFromMask(mask) }, [
        ['tc', null, state.tc | targetBit],
      ]);
    }
    for (let node = 0; node < count; node += 1) {
      if (state.halted[node] || state.final[node]) continue;
      const selfTimeout = target === state.view[node] + 1;
      const amplified = 3n * config.maskWeights[mask] > config.total;
      if (target > state.exit[node] && (selfTimeout || amplified)) {
        const edits = [
          ['exit', node, target],
          ['exitJournal', node, state.exitJournal[node] | targetBit],
        ];
        if (target > config.maxView) edits.push(['bound', node, 1]);
        if (config.mutation === 'timeout-clear-lock') edits.push(['lock', node, 0]);
        yield edge(
          state,
          {
            type: 'PersistExit',
            node: config.honest[node],
            target,
            trigger: selfTimeout ? 'timeout' : 'amplification',
          },
          edits,
        );
      }
      if (
        (state.exitJournal[node] & targetBit) !== 0 &&
        (state.exitSigned[node] & targetBit) === 0 &&
        state.exitSigned[node] < targetBit
      ) {
        yield edge(state, { type: 'SignExit', node: config.honest[node], target }, [
          ['exitSigned', node, state.exitSigned[node] | targetBit],
        ]);
      }
      if ((state.tc & targetBit) !== 0 && target > state.view[node] && target > state.floor[node]) {
        yield edge(
          state,
          {
            type: target > config.maxView ? 'BoundReached' : 'EnterView',
            node: config.honest[node],
            target,
          },
          [
            ['floor', node, target],
            ['exit', node, Math.max(target, state.exit[node])],
            ...(target > config.maxView ? [['bound', node, 1]] : [['view', node, target]]),
          ],
        );
      }
    }
  }
}

// Independent assertions consume both the pre-state and the actual event.
// Assertions do not use the mutated certificate admission predicate.
export function violation(config, before, after, action) {
  const finals = new Set(after.final.filter(Boolean));
  if (finals.size > 1)
    return { invariant: 'I01', message: 'Two honest receivers accepted conflicting final blocks.' };
  for (let node = 0; node < config.honest.length; node += 1) {
    for (let view = 0; view <= config.maxView; view += 1) {
      const index = slot(config, node, view);
      if (after.s1[index] && after.s2[index] && after.s1[index] !== after.s2[index])
        return { invariant: 'I02', message: 'Honest first/second phase signed different blocks.' };
    }
    if (
      after.floor[node] < before.floor[node] ||
      after.exit[node] < before.exit[node] ||
      after.view[node] < before.view[node]
    )
      return { invariant: 'I06', message: 'View or EXIT floor regressed.' };
    if (after.applied[node] && after.applied[node] !== after.final[node])
      return {
        invariant: 'ABSTRACT-COMMIT',
        message: 'Abstract applied block does not match accepted final proof.',
      };
    if (lockView(after.lock[node]) < lockView(before.lock[node]))
      return {
        invariant: action.type === 'PersistExit' || action.type === 'EnterView' ? 'I07' : 'I06',
        message: 'Lock regressed or was cleared by handover/timeout.',
      };
  }
  if (action.type.startsWith('SignVote')) {
    const node = config.honest.indexOf(action.node);
    const index = slot(config, node, action.view);
    const first = action.type === 'SignVote1';
    if (before[first ? 'j1' : 'j2'][index] !== action.block)
      return { invariant: 'I03', message: 'Signature preceded its matching durable intention.' };
    if (
      !first &&
      (lockBlock(before.lock[node]) !== action.block || lockView(before.lock[node]) < action.view)
    )
      return { invariant: 'I03', message: 'Second signature preceded its durable matching lock.' };
    if (action.view < before.exit[node] || action.view < before.floor[node] || before.bound[node])
      return {
        invariant: 'I06',
        message: 'New vote was signed below a persisted EXIT/view floor.',
      };
    if (first && !safe1(before, node, action.view, action.block, action.justify))
      return { invariant: 'I07', message: 'First signature violated Safe1 at signing time.' };
  }
  if (action.type === 'SignExit') {
    const node = config.honest.indexOf(action.node);
    if (
      (before.exitJournal[node] & (1 << (action.target - 1))) === 0 ||
      before.exit[node] < action.target
    )
      return { invariant: 'I03', message: 'EXIT was not durable before signing.' };
  }
  if (action.type === 'BuildQC1' || action.type === 'BuildQC2' || action.type === 'BuildTC') {
    if (!strictQuorum(config, action.rawSigners))
      return {
        invariant: 'I04',
        message: 'Accepted certificate failed strict unique-member weighted quorum.',
        rawSigners: action.rawSigners,
      };
  }
  if (action.type === 'VerifyFinal') {
    const flag = bit(action.view, action.block);
    if ((before.qc1 & flag) === 0 || (before.qc2 & flag) === 0)
      return {
        invariant: 'I05',
        message: 'Final accepted without both matching phase certificates.',
      };
  }
  return null;
}

export function describeState(config, state) {
  return {
    nodes: config.honest.map((id, node) => ({
      id,
      view: state.view[node],
      durableFloor: state.floor[node],
      exitedBelow: state.exit[node],
      lock:
        state.lock[node] === 0
          ? null
          : {
              view: lockView(state.lock[node]),
              block: ['A', 'B'][lockBlock(state.lock[node]) - 1],
            },
      final: state.final[node] === 0 ? null : ['A', 'B'][state.final[node] - 1],
      abstractApplied: state.applied[node] === 0 ? null : ['A', 'B'][state.applied[node] - 1],
      boundReached: Boolean(state.bound[node]),
      halted: Boolean(state.halted[node]),
      firstIntent: state.j1.slice(node * (config.maxView + 1), (node + 1) * (config.maxView + 1)),
      firstSigned: state.s1.slice(node * (config.maxView + 1), (node + 1) * (config.maxView + 1)),
      secondIntent: state.j2.slice(node * (config.maxView + 1), (node + 1) * (config.maxView + 1)),
      secondSigned: state.s2.slice(node * (config.maxView + 1), (node + 1) * (config.maxView + 1)),
      exitJournal: state.exitJournal[node],
      exitSigned: state.exitSigned[node],
    })),
    qc1: state.qc1,
    qc2: state.qc2,
    tc: state.tc,
    proposals: state.proposal,
    proposalJustifications: state.proposalJustify,
  };
}
