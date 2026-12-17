import {
  actions,
  atomId,
  blockId,
  contains,
  initialState,
  makeConfig,
  select,
  signatureBytes,
  transition,
} from './core.mjs';
import { violations } from './checker.mjs';

export function replay(config, matches, { continueAfterFailure = false } = {}) {
  let state = initialState();
  const trace = [];
  const failures = [];
  for (const match of matches) {
    const action = select(state, config, match);
    const previous = state;
    state = transition(state, action, config);
    trace.push(action);
    const found = violations(state, previous, action);
    if (found.length) {
      failures.push({ step: trace.length, violations: found });
      if (!continueAfterFailure) break;
    }
  }
  return { trace, failures, finalState: state };
}
export const boot = [{ type: 'VerifyHistory' }, { type: 'Enable' }];
export const restart = [{ type: 'Crash' }, { type: 'Restart' }, ...boot];
export const write = (match) => [
  { type: 'BeginWrite', ...match },
  { type: 'FlushCommit' },
  { type: 'ReceiveAck' },
];
export const prepare = (block = 1, view = 0) =>
  write({ kind: 'intent', phase: 'PREPARE', view, block, justify: -1 });
export const commit = (block = 1, view = 0) =>
  write({ kind: 'intent', phase: 'COMMIT', view, block });
export const exit = (target = 1) => write({ kind: 'exit', target });
export const enter = write({ kind: 'entry', view: 1 });
export const finalIntent = (block = 1) => write({ kind: 'finalIntent', block });
export const apply = write({ kind: 'apply' });
export const sign = (phase, view, block) => ({ type: 'Sign', atom: atomId(phase, view, block) });
export const save = (phase, view, block) =>
  write({ kind: 'outbox', atom: atomId(phase, view, block) });
export const send = (phase, view, block) => ({ type: 'Send', atom: atomId(phase, view, block) });

function runWitness(name, config, matches, assertion) {
  const checked = replay(config, matches);
  const reached = checked.failures.length === 0 && assertion(checked.finalState, checked.trace);
  return {
    name,
    result: reached ? 'passed' : 'failed',
    steps: checked.trace.length,
    configuration: config,
    ...checked,
  };
}
export function nonvacuity(world = 'A') {
  const config = makeConfig({ world, maxCrashes: 2 });
  const b = blockId(world);
  const results = [];
  results.push(
    runWitness(
      'complete-prepare-commit-exit-and-original-resend',
      config,
      [
        ...boot,
        ...prepare(b),
        sign('PREPARE', 0, b),
        ...save('PREPARE', 0, b),
        send('PREPARE', 0, b),
        ...commit(b),
        sign('COMMIT', 0, b),
        ...save('COMMIT', 0, b),
        send('COMMIT', 0, b),
        ...exit(1),
        sign('EXIT', 1),
        ...save('EXIT', 1),
        send('EXIT', 1),
        ...restart,
        send('PREPARE', 0, b),
        send('COMMIT', 0, b),
        send('EXIT', 1),
        ...enter,
        ...prepare(b, 1),
        sign('PREPARE', 1, b),
        ...save('PREPARE', 1, b),
        send('PREPARE', 1, b),
        ...commit(b, 1),
        sign('COMMIT', 1, b),
        ...save('COMMIT', 1, b),
        send('COMMIT', 1, b),
        ...exit(2),
        sign('EXIT', 2),
        ...save('EXIT', 2),
        send('EXIT', 2),
      ],
      (s, trace) =>
        s.disk.entry === 1 &&
        s.disk.exit === 2 &&
        s.sent[atomId('COMMIT', 0, b)] === 2 &&
        trace
          .filter((a) => a.type === 'Send' && a.atom === atomId('PREPARE', 0, b))
          .every((a) => a.bytes === signatureBytes(a.atom)),
    ),
  );
  results.push(
    runWitness(
      'commit-without-own-prepare',
      config,
      [...boot, ...commit(b), sign('COMMIT', 0, b), ...save('COMMIT', 0, b), send('COMMIT', 0, b)],
      (s) => s.disk.journal[0] === 0 && contains(s.signed, atomId('COMMIT', 0, b)),
    ),
  );
  results.push(
    runWitness(
      'full-final-intent-atomic-apply-publish-restart-no-reapply',
      config,
      [...boot, ...finalIntent(b), ...apply, { type: 'PublishApplied', block: b }, ...restart],
      (s) =>
        s.effects === 1 &&
        s.published === b &&
        s.disk.receipt === b &&
        !actions(s, config).some((a) => a.type === 'BeginWrite' && a.kind === 'apply'),
    ),
  );
  results.push(
    runWitness(
      'same-proposition-new-sign-before-exit-is-not-resend',
      config,
      [...boot, ...prepare(b), sign('PREPARE', 0, b), ...restart, sign('PREPARE', 0, b)],
      (s, trace) =>
        contains(s.signed, atomId('PREPARE', 0, b)) &&
        trace.filter((a) => a.type === 'Sign').length === 2 &&
        s.sent.every((n) => n === 0),
    ),
  );
  results.push(
    runWitness(
      'lost-signature-no-global-retrieval-after-exit',
      config,
      [...boot, ...prepare(b), sign('PREPARE', 0, b), ...restart, ...exit(1)],
      (s) =>
        contains(s.signed, atomId('PREPARE', 0, b)) &&
        !contains(s.disk.outbox, atomId('PREPARE', 0, b)) &&
        !actions(s, config).some(
          (a) => ['Sign', 'Send'].includes(a.type) && a.atom === atomId('PREPARE', 0, b),
        ),
    ),
  );
  results.push(
    runWitness(
      'old-ack-intent-disabled-by-later-lock',
      config,
      [...boot, ...prepare(b === 1 ? 2 : 1), ...write({ kind: 'lock', view: 0, block: b })],
      (s) =>
        !actions(s, config).some(
          (a) => a.type === 'Sign' && a.atom === atomId('PREPARE', 0, b === 1 ? 2 : 1),
        ),
    ),
  );
  results.push(
    runWitness(
      'exit-is-not-a-view-entry',
      config,
      [...boot, ...exit(1)],
      (s) => s.disk.entry === 0 && !actions(s, config).some((a) => a.type === 'Sign' && a.atom < 8),
    ),
  );
  for (const hazard of ['known-rollback', 'clone-signal'])
    results.push(
      runWitness(
        `known-${hazard}-halts-across-restart`,
        config,
        [
          ...boot,
          ...prepare(b),
          { type: 'ObserveHazard', hazard },
          { type: 'Crash' },
          { type: 'Restart' },
          { type: 'VerifyHistory' },
        ],
        (s) => s.mode === 'halted' && !actions(s, config).some((a) => a.type === 'Sign'),
      ),
    );

  const gapCases = [
    ['intent-before-begin', [...boot], (s) => s.disk.journal[0] === 0],
    ['intent-begun-before-flush', [...boot, prepare(b)[0]], (s) => s.disk.journal[0] === 0],
    [
      'intent-flushed-before-ack',
      [...boot, ...prepare(b).slice(0, 2)],
      (s) => s.disk.journal[0] === b,
    ],
    [
      'intent-ack-before-sign',
      [...boot, ...prepare(b)],
      (s) => s.disk.journal[0] === b && !s.signed,
    ],
    [
      'sign-before-outbox-begin',
      [...boot, ...prepare(b), sign('PREPARE', 0, b)],
      (s) => !!s.signed && !s.disk.outbox && !s.cache,
    ],
    [
      'outbox-begun-before-flush',
      [...boot, ...prepare(b), sign('PREPARE', 0, b), save('PREPARE', 0, b)[0]],
      (s) => !!s.signed && !s.disk.outbox,
    ],
    [
      'outbox-flushed-before-ack',
      [...boot, ...prepare(b), sign('PREPARE', 0, b), ...save('PREPARE', 0, b).slice(0, 2)],
      (s) => !!s.disk.outbox,
    ],
    [
      'outbox-ack-before-send',
      [...boot, ...prepare(b), sign('PREPARE', 0, b), ...save('PREPARE', 0, b)],
      (s) => !!s.disk.outbox && !s.sent.some(Boolean),
    ],
    [
      'send-before-certificate',
      [
        ...boot,
        ...prepare(b),
        sign('PREPARE', 0, b),
        ...save('PREPARE', 0, b),
        send('PREPARE', 0, b),
      ],
      (s) => s.sent[atomId('PREPARE', 0, b)] === 1,
    ],
    [
      'lock-commit-begun-before-flush',
      [...boot, commit(b)[0]],
      (s) => s.disk.lock === 0 && s.disk.journal[1] === 0,
    ],
    [
      'lock-commit-flushed-before-ack',
      [...boot, ...commit(b).slice(0, 2)],
      (s) => s.disk.lock > 0 && s.disk.journal[1] === b,
    ],
    [
      'lock-commit-ack-before-sign',
      [...boot, ...commit(b)],
      (s) => s.disk.lock > 0 && s.disk.journal[1] === b,
    ],
    [
      'exit-begun-before-flush',
      [...boot, exit(1)[0]],
      (s) => s.disk.exit === 0 && s.disk.exitJournal === 0,
    ],
    [
      'exit-flushed-before-ack',
      [...boot, ...exit(1).slice(0, 2)],
      (s) => s.disk.exit === 1 && s.disk.exitJournal === 1,
    ],
    [
      'exit-ack-before-sign',
      [...boot, ...exit(1)],
      (s) => s.disk.exit === 1 && s.disk.exitJournal === 1,
    ],
    ['entry-begun-before-flush', [...boot, enter[0]], (s) => s.disk.entry === 0],
    [
      'entry-flushed-before-ack',
      [...boot, ...enter.slice(0, 2)],
      (s) => s.disk.entry === 1 && s.disk.floor === 1 && s.disk.exit >= 1,
    ],
    [
      'final-intent-begun-before-flush',
      [...boot, finalIntent(b)[0]],
      (s) => s.disk.final === 0 && s.disk.intent === 0,
    ],
    [
      'final-intent-flushed-before-ack',
      [...boot, ...finalIntent(b).slice(0, 2)],
      (s) => s.disk.final === b && s.disk.intent === b,
    ],
    [
      'final-intent-ack-before-apply',
      [...boot, ...finalIntent(b)],
      (s) => s.disk.intent === b && s.effects === 0,
    ],
    [
      'apply-begun-before-flush',
      [...boot, ...finalIntent(b), apply[0]],
      (s) => s.effects === 0 && s.disk.applied === 0,
    ],
    [
      'apply-flushed-before-ack',
      [...boot, ...finalIntent(b), ...apply.slice(0, 2)],
      (s) => s.effects === 1 && s.disk.applied === b,
    ],
    [
      'apply-ack-before-publish',
      [...boot, ...finalIntent(b), ...apply],
      (s) => s.effects === 1 && s.disk.applied === b && !s.published,
    ],
    [
      'published-before-notification',
      [...boot, ...finalIntent(b), ...apply, { type: 'PublishApplied', block: b }],
      (s) => s.effects === 1 && s.published === b,
    ],
  ];
  for (const [name, prefix, check] of gapCases)
    results.push(
      runWitness(
        `crash-cut:${name}`,
        config,
        [...prefix, ...restart],
        (s) => s.mode === 'ready' && check(s),
      ),
    );
  results.push(
    runWitness(
      'recovery-publishes-complete-image-without-old-caller-ack',
      config,
      [
        ...boot,
        ...finalIntent(b),
        ...apply.slice(0, 2),
        ...restart,
        { type: 'PublishApplied', block: b },
      ],
      (s) => s.effects === 1 && s.published === b && s.disk.complete === b,
    ),
  );
  return {
    result: results.every((r) => r.result === 'passed') ? 'passed' : 'failed',
    witnessCount: results.length,
    results,
  };
}
export function mutationProbe(mutation) {
  const config = makeConfig({ mutation, maxCrashes: 2 });
  const cases = {
    'sign-before-durable': {
      expected: 'R03',
      trace: [...boot, prepare()[0], sign('PREPARE', 0, 1)],
    },
    'restart-clear-journal': {
      expected: 'R04',
      trace: [...boot, ...prepare(), { type: 'Crash' }, { type: 'Restart' }],
    },
    'restart-clear-lock': {
      expected: 'R05',
      trace: [...boot, ...commit(), { type: 'Crash' }, { type: 'Restart' }],
    },
    'restart-clear-exit': {
      expected: 'R06',
      trace: [...boot, ...exit(), { type: 'Crash' }, { type: 'Restart' }],
    },
    'publish-before-commit': {
      expected: 'R08',
      trace: [...boot, ...finalIntent(), { type: 'PublishApplied', block: 1 }],
    },
    'recovery-reapply': {
      expected: 'R09',
      trace: [...boot, ...finalIntent(), ...apply, ...restart, ...apply.slice(0, 2)],
    },
    'send-before-outbox': {
      expected: 'R07',
      trace: [...boot, ...prepare(), sign('PREPARE', 0, 1), send('PREPARE', 0, 1)],
    },
  };
  if (!cases[mutation]) throw new Error('unknown mutation');
  const item = cases[mutation];
  const observed = replay(config, item.trace);
  return {
    mutation,
    expectedAssertion: item.expected,
    result: observed.failures.some((f) => f.violations.some((v) => v.id === item.expected))
      ? 'passed'
      : 'failed',
    interpretation: 'expected actual counterexample, not normal model success',
    configuration: config,
    steps: observed.trace.length,
    ...observed,
  };
}
export function assumptionProbes() {
  const rollback = makeConfig({ assumption: 'hidden-rollback', maxCrashes: 1 });
  // Local restart is allowed: the observer sees rollback, the host has no oracle.
  const r = replay(
    rollback,
    [
      ...boot,
      ...prepare(1),
      sign('PREPARE', 0, 1),
      { type: 'Crash' },
      { type: 'HiddenRollback' },
      { type: 'Restart' },
      ...boot,
      ...prepare(2),
      sign('PREPARE', 0, 2),
    ],
    { continueAfterFailure: true },
  );
  const clone = makeConfig({ assumption: 'hidden-clone', maxCrashes: 1 });
  const c = replay(
    clone,
    [...boot, ...prepare(1), sign('PREPARE', 0, 1), { type: 'Crash' }, { type: 'HiddenClone' }],
    { continueAfterFailure: true },
  );
  const appliedRollback = replay(
    rollback,
    [...boot, ...finalIntent(), ...apply, { type: 'Crash' }, { type: 'HiddenRollback' }],
    { continueAfterFailure: true },
  );
  const flushedRollback = replay(
    rollback,
    [
      ...boot,
      ...finalIntent(),
      ...apply.slice(0, 2),
      { type: 'Crash' },
      { type: 'HiddenRollback' },
    ],
    { continueAfterFailure: true },
  );
  const reports = [
    {
      name: 'hidden-rollback-cannot-be-locally-detected',
      configuration: rollback,
      expectedAssertion: 'R02',
      ...r,
      hostReenabledWithoutSignal: r.finalState.mode === 'ready',
      externallyBrokenAssumptions: ['nonrollback durable storage'],
    },
    {
      name: 'hidden-same-key-clone-cannot-be-locally-detected',
      configuration: clone,
      expectedAssertion: 'R02',
      ...c,
      hostDetected: c.finalState.knownHazard !== null,
      externallyBrokenAssumptions: ['exclusive single-key signer'],
      cloneAbstraction:
        'second host uses an independent empty durable image and signs opposite PREPARE0 for the same key/context; the normal local signer does not execute this action',
    },
    {
      name: 'hidden-rollback-loses-acknowledged-application-before-publish',
      configuration: rollback,
      expectedAssertion: 'R08',
      ...appliedRollback,
      externallyBrokenAssumptions: ['nonrollback durable storage'],
    },
    {
      name: 'hidden-rollback-loses-flushed-application-before-caller-ack',
      configuration: rollback,
      expectedAssertion: 'R08',
      ...flushedRollback,
      externallyBrokenAssumptions: ['nonrollback durable storage'],
    },
  ].map((report) => ({
    ...report,
    result: report.failures.some((f) => f.violations.some((v) => v.id === report.expectedAssertion))
      ? 'passed'
      : 'failed',
    interpretation: 'assumption_break witness; not a production rollback/clone detector',
  }));
  return {
    result: reports.every((r) => r.result === 'passed') ? 'passed' : 'failed',
    results: reports,
  };
}
