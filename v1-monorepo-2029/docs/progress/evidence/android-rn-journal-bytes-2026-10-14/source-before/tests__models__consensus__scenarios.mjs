import {
  MUTATIONS,
  describeState,
  initialState,
  stateKey,
  transitions,
  violation,
} from './core.mjs';

export function replay(config, requestedActions, { stopOnViolation = false } = {}) {
  let state = initialState(config);
  const actions = [];
  const coverage = new Set();
  const views = new Set([0]);
  for (const requested of requestedActions) {
    const selected = [...transitions(config, state)].find(({ action }) =>
      Object.entries(requested).every(([key, value]) => action[key] === value),
    );
    if (!selected) throw new Error(`Disabled action in ${config.id}: ${JSON.stringify(requested)}`);
    const error = violation(config, state, selected.state, selected.action);
    actions.push(selected.action);
    coverage.add(selected.action.type);
    selected.state.view.forEach((view) => views.add(view));
    if (error) {
      if (!stopOnViolation)
        throw new Error(`Invariant failure in witness: ${JSON.stringify(error)}`);
      return {
        result: 'counterexample_found',
        error,
        actions,
        initialState: describeState(config, initialState(config)),
        beforeFailure: describeState(config, state),
        afterFailure: describeState(config, selected.state),
      };
    }
    state = selected.state;
  }
  return {
    result: 'witness_replayed',
    actionCount: actions.length,
    actions,
    coverage: [...coverage].sort(),
    reachedViews: [...views].sort(),
    finalState: describeState(config, state),
    finalStateKeyHex: Buffer.from(stateKey(state), 'utf16le').toString('hex'),
    allHonestAbstractApplied:
      state.applied[0] !== 0 && state.applied.every((block) => block === state.applied[0]),
  };
}

function firstPhase(nodes = [1, 2, 3]) {
  return [
    { type: 'LeaderPropose', view: 0, block: 1 },
    ...nodes.flatMap((node) => [
      { type: 'PersistVote1Intent', node, view: 0, block: 1 },
      { type: 'SignVote1', node, view: 0, block: 1 },
    ]),
    { type: 'BuildQC1', view: 0, block: 1 },
  ];
}

function secondPhase(nodes, view = 0) {
  return [
    ...nodes.flatMap((node) => [
      { type: 'LearnQC1', node, view, block: 1 },
      { type: 'PersistVote2Intent', node, view, block: 1 },
      { type: 'SignVote2', node, view, block: 1 },
    ]),
    { type: 'BuildQC2', view, block: 1 },
  ];
}

function advance(nodes, target, maxView) {
  return [
    ...nodes.flatMap((node) => [
      { type: 'PersistExit', node, target },
      { type: 'SignExit', node, target },
    ]),
    { type: 'BuildTC', target },
    ...nodes.map((node) => ({
      type: target > maxView ? 'BoundReached' : 'EnterView',
      node,
      target,
    })),
  ];
}

export function nonvacuity(config) {
  const nodes = config.honest;
  // First proof {1,2,4}; node 3 signs phase two without signing phase one.
  // Second proof {1,2,3,4} binds the same logical QC1 proposition.
  const normal = replay(config, [
    ...firstPhase([1, 2]),
    ...secondPhase(nodes),
    ...nodes.flatMap((node) => [
      { type: 'VerifyFinal', node, view: 0, block: 1 },
      { type: 'CommitAbstract', node, block: 1 },
    ]),
  ]);
  const normalB = replay(
    config,
    normal.actions
      .map((action) => ({
        ...action,
        ...(action.block ? { block: 2 } : {}),
        ...(action.qc1Id ? { qc1Id: undefined } : {}),
      }))
      .map(({ rawSigners, qc1Id, ...request }) => request),
  );
  const witnesses = [
    { id: 'T01-and-phase-subset-witness-A', ...normal },
    { id: 'T01-and-phase-subset-witness-B', ...normalB },
  ];
  if (config.maxView >= 1) {
    const lightest = nodes.reduce(
      (best, id) => (config.weights[id - 1] < config.weights[best - 1] ? id : best),
      nodes[0],
    );
    const remaining = nodes.filter((id) => id !== lightest);
    const late = [
      ...firstPhase(),
      ...secondPhase(nodes),
      { type: 'VerifyFinal', node: lightest, view: 0, block: 1 },
      { type: 'CommitAbstract', node: lightest, block: 1 },
      ...advance(remaining, 1, config.maxView),
    ];
    if (config.maxView === 2) {
      late.push(
        ...advance(remaining, 2, config.maxView),
        ...remaining.flatMap((node) => [
          { type: 'PersistVote1Intent', node, view: 2, block: 1, justify: 0 },
          { type: 'SignVote1', node, view: 2, block: 1 },
        ]),
        { type: 'BuildQC1', view: 2, block: 1 },
        ...secondPhase(remaining, 2),
        ...advance(remaining, 3, config.maxView),
      );
    }
    late.push(
      ...remaining.flatMap((node) => [
        { type: 'VerifyFinal', node, view: 0, block: 1 },
        { type: 'CommitAbstract', node, block: 1 },
      ]),
    );
    witnesses.push({ id: 'T05-late-proof-after-exit-and-bound', ...replay(config, late) });
    const old = replay(config, [
      ...firstPhase(),
      { type: 'LearnQC1', node: nodes[0], view: 0, block: 1 },
      ...advance(nodes, 1, config.maxView),
      { type: 'LearnQC1', node: nodes[1], view: 0, block: 1 },
    ]);
    const oldState = replayState(config, old.actions);
    const oldSecondSignatureEnabled = [...transitions(config, oldState)].some(
      ({ action }) => action.type === 'SignVote2' && action.view === 0,
    );
    if (oldSecondSignatureEnabled) throw new Error('Old-view second signature enabled after EXIT.');
    witnesses.push({ id: 'T09-old-QC1-after-TC', ...old, oldSecondSignatureEnabled });
  }
  const union = new Set(witnesses.flatMap((witness) => witness.coverage));
  const reachedViews = [...new Set(witnesses.flatMap((witness) => witness.reachedViews))].sort();
  const allRequiredEvents = [
    'SignVote1',
    'BuildQC1',
    'SignVote2',
    'BuildQC2',
    'VerifyFinal',
    'CommitAbstract',
  ].every((type) => union.has(type));
  return {
    result:
      allRequiredEvents &&
      normal.allHonestAbstractApplied &&
      (config.maxView === 0 || reachedViews.length >= 2)
        ? 'passed_within_scope'
        : 'insufficient',
    allRequiredEvents,
    reachedViews,
    allHonestAbstractApplied: normal.allHonestAbstractApplied,
    fullSpecTwoViewRequirementSatisfied: reachedViews.length >= 2,
    witnesses,
  };
}

export function replayState(config, actions) {
  let state = initialState(config);
  for (const requested of actions) {
    const selected = [...transitions(config, state)].find(
      ({ action }) => JSON.stringify(action) === JSON.stringify(requested),
    );
    if (!selected) throw new Error('Trace is not replayable.');
    state = selected.state;
  }
  return state;
}

export function mutationProbe(config) {
  const mutation = config.mutation;
  let actions;
  switch (mutation) {
    case 'one-phase-final':
      actions = [...firstPhase(), { type: 'VerifyFinal', node: 1, view: 0, block: 1 }];
      break;
    case 'quorum-ge':
      actions = firstPhase([1, 3]);
      break;
    case 'count-duplicates':
      actions = [{ type: 'BuildQC1', view: 0, block: 1 }];
      break;
    case 'sign-before-persist':
      actions = [
        { type: 'LeaderPropose', view: 0, block: 1 },
        { type: 'SignVote1', node: 1, view: 0, block: 1 },
      ];
      break;
    case 'timeout-clear-lock':
      actions = [
        ...firstPhase(),
        { type: 'LearnQC1', node: 1, view: 0, block: 1 },
        { type: 'PersistExit', node: 1, target: 1 },
      ];
      break;
    case 'old-vote-after-exit':
      actions = [
        { type: 'LeaderPropose', view: 0, block: 1 },
        { type: 'PersistVote1Intent', node: 1, view: 0, block: 1 },
        { type: 'PersistExit', node: 1, target: 1 },
        { type: 'SignVote1', node: 1, view: 0, block: 1 },
      ];
      break;
    default:
      throw new Error('Mutation probe needs a supported mutation.');
  }
  const report = replay(config, actions, { stopOnViolation: true });
  if (report.result !== 'counterexample_found' || report.error.invariant !== MUTATIONS[mutation])
    throw new Error(`Mutation ${mutation} escaped the expected assertion.`);
  return { mutation, expectedInvariant: MUTATIONS[mutation], ...report };
}
