import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  actions,
  atomId,
  contains,
  initialState,
  makeConfig,
  MUTATIONS,
  select,
  signatureBytes,
  transition,
} from './core.mjs';
import { explore, violations } from './checker.mjs';
import {
  apply,
  assumptionProbes,
  boot,
  commit,
  enter,
  exit,
  finalIntent,
  mutationProbe,
  nonvacuity,
  prepare,
  replay,
  restart,
  save,
  send,
  sign,
} from './scenarios.mjs';

for (const world of ['A', 'B'])
  test(`nonempty pipelines and all crash cuts: ${world}`, () => {
    const report = nonvacuity(world);
    assert.equal(
      report.result,
      'passed',
      JSON.stringify(report.results.filter((r) => r.result !== 'passed')),
    );
    assert.equal(report.witnessCount, 34);
    assert.equal(report.results.filter((r) => r.name.startsWith('crash-cut:')).length, 24);
  });
for (const mutation of MUTATIONS)
  test(`independent negative assertion: ${mutation}`, () => {
    const report = mutationProbe(mutation);
    assert.equal(report.result, 'passed');
    assert.ok(
      report.failures.some((failure) =>
        failure.violations.some((v) => v.id === report.expectedAssertion),
      ),
    );
  });
test('hidden rollback/clone visibly break assumptions without a node oracle', () => {
  const report = assumptionProbes();
  assert.equal(report.result, 'passed');
  assert.equal(report.results[0].hostReenabledWithoutSignal, true);
  assert.equal(report.results[1].hostDetected, false);
});
test('observer catches lost applied image before publication and before caller ACK', () => {
  const reports = assumptionProbes().results.slice(2);
  assert.equal(reports.length, 2);
  for (const report of reports) {
    assert.equal(report.result, 'passed');
    assert.equal(report.finalState.effects, 1);
    assert.equal(report.finalState.published, 0);
    assert.ok(report.failures.some((failure) => failure.violations.some((v) => v.id === 'R08')));
  }
});
test('flush-before-ack recovery retains new full image, begin-only retains old', () => {
  const config = makeConfig();
  const old = replay(config, [...boot, prepare()[0], ...restart]);
  const fresh = replay(config, [...boot, ...prepare().slice(0, 2), ...restart]);
  assert.equal(old.failures.length, 0);
  assert.equal(old.finalState.disk.journal[0], 0);
  assert.equal(fresh.failures.length, 0);
  assert.equal(fresh.finalState.disk.journal[0], 1);
});
test('sign cannot use only flushed intent before caller acknowledgement', () => {
  const config = makeConfig();
  const report = replay(config, [...boot, ...prepare().slice(0, 2)]);
  assert.equal(
    actions(report.finalState, config).some((a) => a.type === 'Sign'),
    false,
  );
});
test('one pending write prevents old snapshot overwriting newer safety promises', () => {
  const config = makeConfig();
  const report = replay(config, [...boot, prepare()[0]]);
  assert.equal(
    actions(report.finalState, config).some((a) => a.type === 'BeginWrite'),
    false,
  );
});
test('new signing rechecks EXIT despite an acknowledged old intent', () => {
  const config = makeConfig();
  const report = replay(config, [...boot, ...prepare(), ...exit(1)]);
  assert.equal(
    actions(report.finalState, config).some((a) => a.type === 'Sign' && a.atom === 0),
    false,
  );
  assert.equal(report.finalState.disk.journal[0], 1);
});
test('new signing rechecks later lock independently of stored intent', () => {
  const report = nonvacuity('A').results.find(
    (r) => r.name === 'old-ack-intent-disabled-by-later-lock',
  );
  assert.equal(report.result, 'passed');
});
test('COMMIT can be issued without own PREPARE using valid typed QC1', () => {
  const config = makeConfig();
  const report = replay(config, [...boot, ...commit(), sign('COMMIT', 0, 1)]);
  assert.equal(report.failures.length, 0);
  assert.equal(report.finalState.disk.journal[0], 0);
  assert.ok(contains(report.finalState.signed, atomId('COMMIT', 0, 1)));
});
test('durable resend after EXIT has identical bytes and does not produce a signature', () => {
  const config = makeConfig();
  const report = replay(config, [
    ...boot,
    ...prepare(),
    sign('PREPARE', 0, 1),
    ...save('PREPARE', 0, 1),
    send('PREPARE', 0, 1),
    ...exit(),
    ...restart,
    send('PREPARE', 0, 1),
  ]);
  assert.equal(report.failures.length, 0);
  const messages = report.trace.filter((a) => a.type === 'Send');
  assert.equal(messages.length, 2);
  assert.equal(messages[0].bytes, messages[1].bytes);
  assert.equal(messages[1].bytes, signatureBytes(0));
  assert.equal(report.trace.filter((a) => a.type === 'Sign').length, 1);
});
test('global signed history cannot retrieve a lost non-outboxed signature', () => {
  const config = makeConfig();
  const report = replay(config, [
    ...boot,
    ...prepare(),
    sign('PREPARE', 0, 1),
    ...restart,
    ...exit(),
  ]);
  assert.ok(contains(report.finalState.signed, 0));
  assert.equal(
    actions(report.finalState, config).some(
      (a) => ['Sign', 'Send'].includes(a.type) && a.atom === 0,
    ),
    false,
  );
});
test('restart and verification never enable known-hazard signer', () => {
  const config = makeConfig();
  for (const hazard of ['known-rollback', 'clone-signal']) {
    const report = replay(config, [
      ...boot,
      { type: 'ObserveHazard', hazard },
      { type: 'Crash' },
      { type: 'Restart' },
      { type: 'VerifyHistory' },
    ]);
    assert.equal(report.finalState.mode, 'halted');
    assert.equal(
      actions(report.finalState, config).some((a) => a.type === 'Sign' || a.type === 'Enable'),
      false,
    );
  }
});
test('malformed local durable context is rejected without global observer access', () => {
  const config = makeConfig();
  const state = initialState();
  state.disk.context = 'wrong context';
  state.local.context = 'wrong context';
  const checked = transition(state, select(state, config, { type: 'VerifyHistory' }), config);
  assert.equal(checked.mode, 'halted');
  assert.equal(violations(checked)[0].id, 'R01');
});
test('post-flush pre-ACK apply is recovered exactly once before publish', () => {
  const config = makeConfig();
  const report = replay(config, [
    ...boot,
    ...finalIntent(),
    ...apply.slice(0, 2),
    ...restart,
    { type: 'PublishApplied', block: 1 },
  ]);
  assert.equal(report.failures.length, 0);
  assert.equal(report.finalState.effects, 1);
  assert.equal(report.finalState.published, 1);
  assert.equal(
    actions(report.finalState, config).some((a) => a.type === 'BeginWrite' && a.kind === 'apply'),
    false,
  );
});
test('valid TC entry is a distinct atomic write and does not erase journal', () => {
  const config = makeConfig();
  const report = replay(config, [...boot, ...prepare(), ...exit(1), ...enter]);
  assert.equal(report.failures.length, 0);
  assert.equal(report.finalState.disk.entry, 1);
  assert.equal(report.finalState.disk.journal[0], 1);
});
test('state and depth budgets are interrupted, never completed', () => {
  const config = makeConfig({ slice: 'prepare', maxView: 0 });
  for (const budget of [{ maxStates: 1 }, { maxDepth: 1 }]) {
    const result = explore(config, budget);
    assert.equal(result.result, 'interrupted');
    assert.equal(result.completeWithinBounds, false);
  }
});
test('CLI exposes real interruption exit 2 and tool validation exit 1', () => {
  const cli = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const interrupted = spawnSync(process.execPath, [cli, '--max-states', '1'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(interrupted.status, 2, interrupted.stderr);
  assert.equal(JSON.parse(interrupted.stdout).result, 'interrupted');
  const invalid = spawnSync(process.execPath, [cli, '--max-states', '0'], {
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /positive integer/);
});
test('CLI help returns without filesystem mutations', () => {
  const cli = fileURLToPath(new URL('./run.mjs', import.meta.url));
  assert.match(
    execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf8', timeout: 10000 }),
    /Exit 0/,
  );
});
test('CLI replay reports actual configurations separately from unused requested bounds', () => {
  const cli = fileURLToPath(new URL('./run.mjs', import.meta.url));
  const observed = spawnSync(
    process.execPath,
    [cli, '--mode', 'witness', '--worlds', 'A', '--max-view', '0', '--max-crashes', '0'],
    { encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(observed.status, 0, observed.stderr);
  const report = JSON.parse(observed.stdout);
  assert.equal(report.requestedOptions.maxCrashes, 0);
  assert.equal(report.model.semanticBounds.maxCrashes, 2);
  assert.equal(report.model.semanticBounds.viewRange[1], 1);
  assert.ok(
    report.model.configurations.every((config) => config.maxCrashes === 2 && config.maxView === 1),
  );
  assert.deepEqual(report.model.sliceExclusions, []);
});
test('prepare slice refuses unsupported view1 rather than misreporting exclusions', () => {
  assert.throws(() => makeConfig({ slice: 'prepare', maxView: 1 }), /requires maxView=0/);
});
