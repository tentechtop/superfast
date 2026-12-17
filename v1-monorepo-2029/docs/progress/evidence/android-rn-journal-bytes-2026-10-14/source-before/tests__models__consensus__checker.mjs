import { describeState, initialState, stateKey, transitions, violation } from './core.mjs';

export function explore(config, { maxStates = 100000, maxMs = 30000, maxDepth = null } = {}) {
  const start = performance.now();
  const initial = initialState(config);
  const visited = new Set([stateKey(initial)]);
  const stack = [
    { state: initial, iterator: transitions(config, initial), action: null, depth: 0 },
  ];
  const actionCoverage = new Map();
  const reachedViews = new Set([0]);
  let transitionCount = 0;
  let maxReachedDepth = 0;
  let depthCutoffs = 0;
  let terminalStates = 0;
  let reason = null;
  let counterexample = null;
  while (stack.length > 0) {
    if (visited.size >= maxStates) {
      reason = 'state_budget';
      break;
    }
    if (performance.now() - start >= maxMs) {
      reason = 'time_budget';
      break;
    }
    const frame = stack.at(-1);
    const next = frame.iterator.next();
    if (next.done) {
      if (!frame.hasEdge) terminalStates += 1;
      stack.pop();
      continue;
    }
    frame.hasEdge = true;
    const candidate = next.value;
    transitionCount += 1;
    actionCoverage.set(candidate.action.type, (actionCoverage.get(candidate.action.type) ?? 0) + 1);
    candidate.state.view.forEach((view) => reachedViews.add(view));
    const error = violation(config, frame.state, candidate.state, candidate.action);
    if (error) {
      counterexample = {
        error,
        actions: [...stack.slice(1).map((entry) => entry.action), candidate.action],
        initialState: describeState(config, initial),
        beforeFailure: describeState(config, frame.state),
        afterFailure: describeState(config, candidate.state),
      };
      break;
    }
    const key = stateKey(candidate.state);
    if (visited.has(key)) continue;
    if (maxDepth !== null && frame.depth >= maxDepth) {
      depthCutoffs += 1;
      continue;
    }
    visited.add(key);
    const depth = frame.depth + 1;
    maxReachedDepth = Math.max(maxReachedDepth, depth);
    stack.push({
      state: candidate.state,
      iterator: transitions(config, candidate.state),
      action: candidate.action,
      depth,
    });
  }
  if (depthCutoffs > 0 && reason === null && counterexample === null) reason = 'depth_budget';
  return {
    result: counterexample
      ? 'counterexample_found'
      : reason
        ? 'interrupted'
        : 'passed_within_bounds',
    completeWithinBounds: counterexample === null && reason === null,
    interruptionReason: reason,
    configuration: {
      id: config.id,
      weights: config.weights.map(String),
      byzantine: [...config.byzantine],
      height: 1,
      blocks: ['A', 'B'],
      views: `0..${config.maxView}`,
      byzantineWeight: String(config.faulty),
      totalWeight: String(config.total),
      mutation: config.mutation,
    },
    limits: { maxStates, maxMs, maxDepth },
    uniqueStateCount: visited.size,
    examinedTransitionCount: transitionCount,
    maxReachedDepth,
    unexploredDepthFrontier: stack.length,
    depthCutoffs,
    terminalStates,
    elapsedMs: Math.round(performance.now() - start),
    reachedViews: [...reachedViews].sort(),
    actionCoverage: Object.fromEntries([...actionCoverage].sort()),
    counterexample,
  };
}
