import {
  actions,
  admitFinal,
  initialState,
  makeConfig,
  MUTATIONS,
  proofCatalog,
  select,
  TABLES,
  transition,
} from './core.mjs';
import { proofViolations, violations } from './checker.mjs';

export function replay(config, matches, { continueAfterFailure = false } = {}) {
  let state = initialState(config);
  const trace = [],
    failures = [];
  for (const match of matches) {
    const action = select(state, config, match);
    const before = state;
    state = transition(state, action, config);
    trace.push(action);
    const found = violations(state, config, before, action);
    if (found.length) {
      failures.push({ step: trace.length, violations: found });
      if (!continueAfterFailure) break;
    }
  }
  return { trace, failures, finalState: state };
}
export const write = (kind) => [
  { type: 'BeginWrite', kind },
  { type: 'FlushCommit' },
  { type: 'ReceiveAck' },
];
export const final = (proof = 'valid-v0') => ({ type: 'VerifyFinal', proof });
export const intent = write('commitIntent');
export const apply = write('apply');
export const verifyExecution = { type: 'VerifyExecution' };
export const verifyTransition = { type: 'VerifyTransition' };
export const persistTransition = write('transition');
export const enable = { type: 'EnableH2' };
export const publish = { type: 'PublishApplied' };
export const recover = [{ type: 'Crash' }, { type: 'Restart' }, { type: 'RestartVerify' }];
export const vote = (height, view = 0) => ({ type: 'EmitVoteEligibility', height, view });
export const appliedPrefix = (proof = 'valid-v0') => [
  final(proof),
  ...intent,
  verifyExecution,
  ...apply,
];
export const readyPrefix = (proof = 'valid-v0') => [
  ...appliedPrefix(proof),
  verifyTransition,
  ...persistTransition,
];
function witness(name, config, matches, condition) {
  const record = replay(config, matches);
  return {
    name,
    configuration: config,
    steps: record.trace.length,
    ...record,
    result:
      !record.failures.length && condition(record.finalState, record.trace) ? 'passed' : 'failed',
  };
}
export function nonvacuity() {
  const results = [];
  for (const fixture of ['C06', 'OVERLAP', 'BOUNDARY']) {
    const config = makeConfig({ fixture, maxCrashes: 2 });
    results.push(
      witness(
        `${fixture}:disjoint-or-new-member-enters-without-new-approval`,
        config,
        [...readyPrefix(), publish, enable, vote(2), vote(2, 1)],
        (s) =>
          s.outputs.length === 2 &&
          s.outputs.every((out) => out.height === 2) &&
          s.effects === 1 &&
          s.published,
      ),
    );
    results.push(
      witness(
        `${fixture}:H1-view1-still-old-proof-and-rules`,
        config,
        [...readyPrefix('valid-v1'), enable, vote(2)],
        (s) =>
          s.accepted.includes('valid-v1') && s.disk.historyR1 && s.disk.transition === 'expected',
      ),
    );
    const exiting = makeConfig({ fixture, role: 'exiting', maxCrashes: 2 });
    results.push(
      witness(
        `${fixture}:exiting-old-member-keeps-H1-denominator-no-H2-output`,
        exiting,
        [verifyExecution, vote(1), vote(1, 1), ...readyPrefix(), publish, enable],
        (s) =>
          s.outputs.length === 2 &&
          s.outputs.every((out) => out.height === 1) &&
          !actions(s, exiting).some((a) => a.type === 'EmitVoteEligibility' && a.height === 2),
      ),
    );
  }
  const retained = makeConfig({ fixture: 'OVERLAP', role: 'retained' });
  results.push(
    witness(
      'OVERLAP:retained-key-historical-weights-change-by-height',
      retained,
      [verifyExecution, vote(1), vote(1, 1), ...readyPrefix(), enable, vote(2), vote(2, 1)],
      (s) =>
        s.outputs.filter((out) => out.height === 1).every((out) => out.weight === '4') &&
        s.outputs.filter((out) => out.height === 2).every((out) => out.weight === '1') &&
        s.outputs.length === 4,
    ),
  );
  const unsupported = makeConfig({ supportedR2: false });
  results.push(
    witness(
      'unsupported-R2-preserves-H1-publishes-then-reverifies-upgrade',
      unsupported,
      [
        ...readyPrefix(),
        { type: 'StopUnsupported' },
        publish,
        { type: 'InstallR2' },
        { type: 'RestartVerify' },
        enable,
        vote(2),
      ],
      (s) =>
        s.disk.applied &&
        s.disk.historyR1 &&
        s.disk.transition === 'expected' &&
        s.supportedR2 &&
        s.published &&
        s.outputs.length === 1,
    ),
  );
  const leader = makeConfig();
  results.push(
    witness(
      'untrusted-leader-list-ignored-in-favor-of-authenticated-end-state',
      leader,
      [...readyPrefix('leader-claim'), enable, vote(2)],
      (s) => s.disk.transition === 'expected' && s.outputs[0].weight === '5',
    ),
  );
  for (const field of ['history', 'block', 'execution']) {
    const config = makeConfig({ supportedR2: false, dataProfile: `missing-${field}` });
    const fetch = {
      type: `Fetch${field === 'history' ? 'TrustedHistory' : field === 'block' ? 'Block' : 'Execution'}`,
    };
    results.push(
      witness(
        `sync-gap:${field}:software-install-does-not-fill-data`,
        config,
        [{ type: 'InstallR2' }, { type: 'RestartVerify' }],
        (s) =>
          !s.data[field] &&
          s.mode === 'syncing' &&
          !actions(s, config).some(
            (a) => a.type === 'EmitVoteEligibility' || a.type === 'EnableH2',
          ),
      ),
    );
    results.push(
      witness(
        `sync-gap:${field}:trusted-fetch-reverify-then-unique-H2-entry`,
        config,
        [
          { type: 'InstallR2' },
          { type: 'RestartVerify' },
          fetch,
          { type: 'RestartVerify' },
          ...readyPrefix(),
          enable,
          vote(2),
        ],
        (s) =>
          s.data[field] &&
          s.outputs.length === 1 &&
          s.disk.applied &&
          s.disk.transition === 'expected',
      ),
    );
  }
  const config = makeConfig({ maxCrashes: 2 });
  const gaps = [
    ['final-proof-before-intent', [final()], (s) => !s.disk.intent && s.accepted.length === 1],
    ['intent-begun-before-flush', [final(), intent[0]], (s) => !s.disk.intent],
    [
      'intent-flushed-before-ack',
      [final(), ...intent.slice(0, 2)],
      (s) => s.disk.intent && s.caller.intent,
    ],
    ['intent-ack-before-execution', [final(), ...intent], (s) => s.disk.intent && !s.disk.applied],
    [
      'execution-verified-before-apply',
      [final(), ...intent, verifyExecution],
      (s) => s.disk.intent && !s.disk.applied,
    ],
    [
      'apply-begun-before-flush',
      [final(), ...intent, verifyExecution, apply[0]],
      (s) => !s.disk.applied && s.effects === 0,
    ],
    [
      'apply-flushed-before-ack',
      [final(), ...intent, verifyExecution, ...apply.slice(0, 2)],
      (s) => s.disk.applied && s.caller.applied && s.effects === 1,
    ],
    [
      'apply-ack-before-publish',
      appliedPrefix(),
      (s) => s.disk.applied && s.effects === 1 && !s.published,
    ],
    [
      'published-before-transition',
      [...appliedPrefix(), publish],
      (s) => s.published && !s.disk.transition,
    ],
    [
      'transition-verified-before-write',
      [...appliedPrefix(), verifyTransition],
      (s) => s.disk.applied && !s.disk.transition && !s.transitionVerified,
    ],
    [
      'transition-begun-before-flush',
      [...appliedPrefix(), verifyTransition, persistTransition[0]],
      (s) => s.disk.applied && !s.disk.transition,
    ],
    [
      'transition-flushed-before-ack',
      [...appliedPrefix(), verifyTransition, ...persistTransition.slice(0, 2)],
      (s) => s.disk.transition === 'expected' && s.caller.transition === 'expected',
    ],
    [
      'transition-ack-before-enable',
      readyPrefix(),
      (s) => s.disk.transition === 'expected' && !s.enabledH2,
    ],
    [
      'H2-enabled-before-output',
      [...readyPrefix(), enable],
      (s) => !s.enabledH2 && !s.outputs.length,
    ],
    [
      'H2-output-before-crash',
      [...readyPrefix(), enable, vote(2)],
      (s) => s.outputs.length === 1 && !s.enabledH2,
    ],
  ];
  for (const [name, prefix, check] of gaps)
    results.push(
      witness(
        `crash-cut:${name}`,
        config,
        [...prefix, ...recover],
        (s) => s.recoveredConfirmed && check(s),
      ),
    );
  results.push(
    witness(
      'flush-unacked-apply-recovers-publishes-and-enters-H2',
      config,
      [
        final(),
        ...intent,
        verifyExecution,
        ...apply.slice(0, 2),
        ...recover,
        publish,
        verifyTransition,
        ...persistTransition,
        enable,
        vote(2),
      ],
      (s) => s.effects === 1 && s.published && s.outputs.length === 1,
    ),
  );
  results.push(
    witness(
      'flush-unacked-transition-recovers-and-enters-H2',
      config,
      [
        ...appliedPrefix(),
        verifyTransition,
        ...persistTransition.slice(0, 2),
        ...recover,
        enable,
        vote(2),
      ],
      (s) => s.effects === 1 && s.disk.transition === 'expected' && s.outputs.length === 1,
    ),
  );
  return {
    result: results.every((r) => r.result === 'passed') ? 'passed' : 'failed',
    witnessCount: results.length,
    results,
  };
}
export function mutationProbe(mutation) {
  const config = makeConfig({ mutation, supportedR2: mutation !== 'ignore-unsupported' });
  const variants = {
    'early-h2': { expected: 'I09', trace: [final(), verifyExecution, enable, vote(2)] },
    'volatile-transition': {
      expected: 'I09',
      trace: [...appliedPrefix(), verifyTransition, enable, vote(2)],
    },
    'new-set-for-old-proof': { expected: 'I09', trace: [final('new-set-signers')] },
    'ignore-unsupported': { expected: 'I10', trace: [...readyPrefix(), enable, vote(2)] },
    'qc2-only': { expected: 'I05', trace: [final('qc2-only')] },
    'leader-list': { expected: 'I09', trace: [...readyPrefix('leader-claim'), enable, vote(2)] },
    'crash-forget-commitment': {
      expected: 'I08',
      trace: [...readyPrefix(), publish, enable, vote(2), { type: 'Crash' }],
    },
  };
  const item = variants[mutation];
  if (!item) throw new Error('Unknown mutation');
  const record = replay(config, item.trace, { continueAfterFailure: true });
  return {
    mutation,
    expectedAssertion: item.expected,
    configuration: config,
    ...record,
    steps: record.trace.length,
    result: record.failures.some((f) => f.violations.some((v) => v.id === item.expected))
      ? 'passed'
      : 'failed',
    interpretation: 'expected enabled-edge counterexample; not normal algorithm success',
  };
}
export function overlapWeightMutation() {
  const config = makeConfig({ fixture: 'OVERLAP', mutation: 'new-set-for-old-proof' });
  const record = replay(config, [final('new-weights-old-signers')], { continueAfterFailure: true });
  return {
    mutation: 'new-set-for-old-proof:overlap',
    expectedAssertion: 'I04',
    configuration: config,
    ...record,
    steps: record.trace.length,
    result: record.failures.some((f) => f.violations.some((v) => v.id === 'I04'))
      ? 'passed'
      : 'failed',
    interpretation:
      'old Y5/W10 rejected normally; mistaken new same-key Y9/W11 accepted by variant',
  };
}
export function inputMatrix() {
  const results = [];
  for (const fixture of Object.keys(TABLES)) {
    const config = makeConfig({ fixture, catalog: 'all' });
    for (const input of proofCatalog(config)) {
      const accepted = admitFinal(config, input.proof);
      const facts = proofViolations(config, input.proof);
      results.push({
        name: `${fixture}:${input.id}`,
        configuration: config,
        rawInput: input.proof,
        expectedValid: input.expectedValid,
        accepted,
        independentViolations: facts,
        result:
          accepted === input.expectedValid && accepted === (facts.length === 0)
            ? 'passed'
            : 'failed',
      });
    }
  }
  return {
    result: results.every((r) => r.result === 'passed') ? 'passed' : 'failed',
    inputCount: results.length,
    results,
    interpretation:
      'finite typed input/weighted/domain matrix; not cryptographic or wire-schema validation',
  };
}
