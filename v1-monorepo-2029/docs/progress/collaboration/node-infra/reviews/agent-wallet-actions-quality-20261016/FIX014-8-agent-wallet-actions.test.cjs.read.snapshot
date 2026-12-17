const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

// Compile current public TS sources into a fresh owned directory. No native,
// controller, Android, account fixture provider or production binding is loaded.
const output = path.resolve(`.build/agent-wallet-actions-${Date.now()}-${process.pid}`);
fs.mkdirSync(output, { recursive: true });
for (const name of ['agentWalletActions', 'bip39SecretGuard']) {
  const source = `packages/wallet-ui/src/${name}.ts`;
  const transformed = babel.transformFileSync(source, {
    babelrc: false,
    configFile: false,
    presets: ['module:@react-native/babel-preset'],
  });
  fs.writeFileSync(path.join(output, `${name}.js`), transformed.code, { flag: 'wx' });
}
const {
  createAgentWalletActions,
  validateAgentWalletAction,
  restoreAgentWalletAction,
  AgentWalletActionError,
} = require(path.join(output, 'agentWalletActions.js'));
const request = (operation, args = {}, stepId = 'step-1') => ({
  taskId: 'public-task',
  stepId,
  operation,
  arguments: args,
});
const transfer = {
  recipient: '0x' + 'a1'.repeat(20),
  amount: '90071992547409931234567890.000000000000000001',
  asset: 'public-asset',
};
const publicCopy = (value) => JSON.parse(JSON.stringify(value));
const invalid = (action) =>
  assert.throws(
    () => validateAgentWalletAction(action),
    (e) => e instanceof AgentWalletActionError && e.code === 'INVALID_ACTION',
  );

test('context/account return unavailable capabilities, never invented zero balances or empty wallet', async () => {
  const c = createAgentWalletActions({
    navigate() {
      assert.fail('unexpected navigation');
    },
  });
  for (const operation of ['context', 'account']) {
    const action = await c.run(request(operation), () => true);
    assert.equal(action.stage, 'blocked');
    assert.ok(action.missing.includes('wallet_identity'));
    assert.ok(action.missing.includes('trusted_network'));
    assert.ok(action.missing.includes('asset_metadata'));
    if (operation === 'account') assert.ok(action.missing.includes('trusted_account'));
    assert.equal(action.intent, null);
    assert.equal(action.uiTarget, null);
    assert.ok(!JSON.stringify(action).includes('balance'));
    assert.deepEqual(validateAgentWalletAction(publicCopy(action)), action);
  }
});

test('transfer keeps exact unverified decimal intent, blocks absent actual providers and grants no authority', async () => {
  let fundsCalls = 0;
  const c = createAgentWalletActions({
    navigate() {
      assert.fail('unexpected navigation');
    },
    confirm() {
      fundsCalls++;
    },
    consume() {
      fundsCalls++;
    },
    sign() {
      fundsCalls++;
    },
    submit() {
      fundsCalls++;
    },
  });
  const action = await c.run(request('transfer_draft', transfer), () => true);
  assert.equal(action.stage, 'blocked');
  assert.deepEqual(action.intent, transfer);
  assert.deepEqual(action.missing, [
    'wallet_identity',
    'trusted_network',
    'trusted_account',
    'asset_metadata',
    'simulation',
    'native_signing',
    'submission',
    'final_receipt',
  ]);
  assert.deepEqual(
    Object.keys(action).sort(),
    [
      'id',
      'taskId',
      'stepId',
      'operation',
      'stage',
      'title',
      'missing',
      'intent',
      'uiTarget',
    ].sort(),
  );
  assert.equal(fundsCalls, 0);
  assert.equal('confirm' in c, false);
  assert.equal('consume' in c, false);
  assert.equal('sign' in c, false);
  assert.equal('submit' in c, false);
  assert.deepEqual(validateAgentWalletAction(publicCopy(action)), action);
});

test('missing/invalid address and decimal fields request correction without Number rounding or guessing metadata', async () => {
  const c = createAgentWalletActions({ navigate() {} });
  for (const amount of [null, '0', '0.000', '1e18', '-1', '01', 'NaN']) {
    const action = await c.run(request('transfer_draft', { ...transfer, amount }), () => true);
    assert.equal(action.stage, 'needs_input');
    assert.equal(action.intent.amount, null);
    assert.deepEqual(action.missing, ['amount']);
  }
  const action = await c.run(
    request('transfer_draft', {
      recipient: 'not-an-address',
      amount: '0.000000000000000000000001',
      asset: null,
    }),
    () => true,
  );
  assert.equal(action.stage, 'needs_input');
  assert.equal(action.intent.recipient, null);
  assert.equal(action.intent.amount, '0.000000000000000000000001');
  assert.equal(action.intent.asset, null);
  assert.deepEqual(action.missing, ['recipient', 'asset']);
});

test('open tools actually call the supplied UI port; queued acknowledgement never claims screen presented', async () => {
  const calls = [];
  const c = createAgentWalletActions({
    async navigate(target) {
      calls.push(target);
    },
  });
  for (const [operation, target] of [
    ['open_wallet', 'wallet'],
    ['open_records', 'records'],
  ]) {
    const action = await c.run(request(operation), () => true);
    assert.equal(action.stage, 'ready_to_open');
    assert.equal(action.uiTarget, target);
    assert.equal(action.intent, null);
    assert.deepEqual(action.missing, []);
    assert.equal(validateAgentWalletAction(publicCopy(action)).stage, 'ready_to_open');
    const restored = restoreAgentWalletAction(publicCopy(action));
    assert.equal(restored.stage, 'paused');
    assert.equal(restored.title, '任务已暂停');
  }
  assert.deepEqual(calls, ['wallet', 'records']);
});

test('unavailable navigation yields a typed blocked result without leaking the port exception', async () => {
  const c = createAgentWalletActions({
    navigate() {
      throw new Error('private exception text');
    },
  });
  const action = await c.run(request('open_wallet'), () => true);
  assert.equal(action.stage, 'blocked');
  assert.deepEqual(action.missing, ['ui_navigation']);
  assert.equal(action.title, '页面暂不可用');
  assert.ok(!JSON.stringify(action).includes('private exception text'));
  assert.deepEqual(validateAgentWalletAction(publicCopy(action)), action);
});

test('inactive and throwing current callbacks do not reach navigation', async () => {
  let calls = 0;
  const c = createAgentWalletActions({
    navigate() {
      calls++;
    },
  });
  assert.equal((await c.run(request('open_wallet'), () => false)).stage, 'paused');
  assert.equal(
    (
      await c.run(request('open_wallet'), () => {
        throw new Error();
      })
    ).stage,
    'paused',
  );
  assert.equal(calls, 0);
});

test('background/context/timeout/close invalidation rejects late navigation results; reopening cannot restore old result', async () => {
  for (const reason of ['background', 'blur', 'context_changed', 'timeout', 'closed']) {
    let release;
    let calls = 0;
    const c = createAgentWalletActions({
      navigate() {
        calls++;
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    });
    const pending = c.run(request('open_wallet'), () => true);
    c.invalidate(reason);
    release();
    assert.equal((await pending).stage, 'paused');
    assert.equal(calls, 1);
    if (reason === 'closed') {
      assert.equal((await c.run(request('open_wallet'), () => true)).stage, 'paused');
      assert.equal(calls, 1);
    }
  }
});

test('current cancellation after the actual port returns pauses instead of accepting a stale result', async () => {
  let active = true;
  const c = createAgentWalletActions({
    async navigate() {
      active = false;
    },
  });
  const action = await c.run(request('open_records'), () => active);
  assert.equal(action.stage, 'paused');
});

test('each transfer has an independent action; cancel is terminal and resume only rechecks unavailable preparation', async () => {
  let calls = 0;
  const c = createAgentWalletActions({
    navigate() {
      calls++;
    },
  });
  const first = await c.run(request('transfer_draft', transfer, 'step-first'), () => true);
  const second = await c.run(
    request('transfer_draft', { ...transfer, amount: '2' }, 'step-second'),
    () => true,
  );
  assert.notEqual(first.id, second.id);
  const cancelled = c.cancel(first);
  assert.equal(cancelled.stage, 'cancelled');
  assert.deepEqual(await c.resume(cancelled, () => true), cancelled);
  const resumed = await c.resume(second, () => true);
  assert.equal(resumed.stage, 'blocked');
  assert.equal(resumed.id, second.id);
  assert.equal(resumed.intent.amount, '2');
  assert.equal(calls, 0);
});

test('cancel invalidates another outstanding result without reviving either task', async () => {
  let release;
  const c = createAgentWalletActions({
    navigate() {
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  });
  const prior = await c.run(request('account'), () => true);
  const pending = c.run(request('open_wallet'), () => true);
  const cancelled = c.cancel(prior);
  release();
  assert.equal(cancelled.stage, 'cancelled');
  assert.equal((await pending).stage, 'paused');
});

test('strict tool input excludes secret/capability/context fields and secret-looking strings', async () => {
  const c = createAgentWalletActions({ navigate() {} });
  const rejects = [
    request('confirm'),
    request('consume'),
    request('sign'),
    request('submit'),
    request('context', { trusted: true }),
    request('transfer_draft', { ...transfer, nonce: '1' }),
    request('transfer_draft', { ...transfer, permit: {} }),
    request('transfer_draft', { ...transfer, asset: 'sk-publicfixture12345' }),
    request('transfer_draft', { ...transfer, asset: 'private_key: public-test-secret' }),
    request('transfer_draft', { ...transfer, asset: 'abandon '.repeat(12).trim() }),
  ];
  for (const input of rejects)
    await assert.rejects(
      c.run(input, () => true),
      (e) => e instanceof AgentWalletActionError && e.code === 'INVALID_INPUT',
    );
  let getter = 0;
  const args = { ...transfer };
  Object.defineProperty(args, 'asset', {
    enumerable: true,
    get() {
      getter++;
      return 'public';
    },
  });
  await assert.rejects(
    c.run(request('transfer_draft', args), () => true),
    /INVALID_INPUT/,
  );
  assert.equal(getter, 0);
});

test('persisted actions reject invented authority, forged phases and mismatched IDs; old navigation becomes stale', async () => {
  const c = createAgentWalletActions({ navigate() {} });
  const action = await c.run(request('transfer_draft', transfer), () => true);
  for (const patch of [
    { permit: {} },
    { balance: '0' },
    { stage: 'finalized_success' },
    { stage: 'awaiting_confirmation' },
    { stage: 'ready_to_open' },
    { missing: [] },
    { id: 'other-action' },
    { uiTarget: 'wallet' },
    { intent: { ...transfer, seed: 'hidden' } },
    { intent: { ...transfer, amount: '1e18' } },
    { missing: ['native_signing', 'native_signing'] },
  ])
    invalid({ ...publicCopy(action), ...patch });
  const opened = await c.run(request('open_records'), () => true);
  assert.equal(
    validateAgentWalletAction({ ...publicCopy(opened), stage: 'opened' }).stage,
    'opened',
  );
  assert.equal(
    restoreAgentWalletAction({ ...publicCopy(opened), stage: 'opened' }).stage,
    'paused',
  );
  const restored = validateAgentWalletAction(publicCopy(action));
  assert.ok(Object.isFrozen(restored));
  assert.ok(Object.isFrozen(restored.intent));
  assert.ok(Object.isFrozen(restored.missing));
});
