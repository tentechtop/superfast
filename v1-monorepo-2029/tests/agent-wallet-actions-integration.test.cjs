const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  createWork,
  emptyAgentData,
  runWork,
  parseAgentData,
  replaceWalletAction,
  createAgentWorkWriteFence,
} = require('../.build/shared/wallet-ui/src/agentWork.js');
const {
  createAgentWalletActions,
} = require('../.build/shared/wallet-ui/src/agentWalletActions.js');
const config = {
  endpoint: 'https://api.openai.com',
  apiKey: 'public-fixture-key',
  model: 'public-model',
  effort: 'default',
};
const call = (id, name, args) => ({
  type: 'function_call',
  status: 'completed',
  call_id: id,
  name,
  arguments: JSON.stringify(args),
});
const text = (value) => ({
  type: 'message',
  role: 'assistant',
  status: 'completed',
  content: [{ type: 'output_text', text: value, annotations: [] }],
});
const transfer = {
  recipient: '0x' + 'ab'.repeat(20),
  amount: '900719925474099312345.00000000000001',
  asset: 'public-asset',
};
function session(outputs, wallet, initial) {
  let data = initial ?? createWork(emptyAgentData(), config, '检查钱包操作', 'work-public', []),
    current = true;
  const requests = [],
    commits = [];
  const options = {
    data,
    taskId: 'work-public',
    config,
    wallet,
    current: () => current,
    nextRequestId: () => requests.length + 1,
    status() {},
    async save(next) {
      data = { ...next, revision: data.revision + 1 };
      commits.push(data);
      return data;
    },
    transport: {
      async request(request) {
        requests.push(JSON.parse(request.body));
        assert.ok(outputs.length, 'unexpected model request');
        return {
          status: 200,
          body: JSON.stringify({
            status: 'completed',
            model: config.model,
            output: outputs.shift(),
          }),
        };
      },
    },
  };
  return {
    options,
    requests,
    commits,
    stop() {
      current = false;
    },
    get data() {
      return data;
    },
  };
}
test('registered wallet query executes coordinator and persists typed missing capabilities, not a zero balance', async () => {
  const s = session([[call('query', 'wallet_account', {})], [text('已取得工具结果')]]);
  const data = await runWork(s.options),
    action = data.tasks[0].walletActions[0];
  assert.equal(action.stage, 'blocked');
  assert.ok(action.missing.includes('trusted_account'));
  assert.equal(data.tasks[0].status, 'paused');
  const output = s.requests[1].input.find((x) => x.type === 'function_call_output');
  assert.equal(JSON.parse(output.output).stage, 'blocked');
  assert.ok(!output.output.includes('balance'));
  const specs = s.requests[0].tools.filter((t) => t.type === 'function');
  for (const name of [
    'wallet_context',
    'wallet_account',
    'wallet_prepare_transfer',
    'wallet_open',
    'wallet_action_status',
  ])
    assert.ok(specs.some((t) => t.name === name));
  for (const spec of specs) {
    assert.equal(spec.strict, true);
    assert.equal(spec.parameters.additionalProperties, false);
  }
  assert.ok(!specs.some((t) => /confirm|consume|sign|submit|permit/.test(t.name)));
});
test('two transfer intents remain separately blocked and exact, regardless of model success prose', async () => {
  const s = session([
    [call('first', 'wallet_prepare_transfer', transfer)],
    [call('second', 'wallet_prepare_transfer', { ...transfer, amount: '1.01' })],
    [text('已完成')],
  ]);
  const task = (await runWork(s.options)).tasks[0];
  assert.equal(task.walletActions.length, 2);
  assert.notEqual(task.walletActions[0].id, task.walletActions[1].id);
  assert.equal(task.walletActions[0].intent.amount, transfer.amount);
  assert.ok(
    task.walletActions.every((a) => a.stage === 'blocked' && a.missing.includes('native_signing')),
  );
  assert.equal(task.status, 'paused');
});
test('missing input is preserved as incomplete intent, never encoded with guessed precision or addresses', async () => {
  const s = session([
    [call('missing', 'wallet_prepare_transfer', { recipient: null, amount: null, asset: null })],
    [text('请补充')],
  ]);
  const action = (await runWork(s.options)).tasks[0].walletActions[0];
  assert.equal(action.stage, 'needs_input');
  assert.equal(action.intent.amount, null);
  assert.ok(action.missing.includes('recipient'));
  assert.ok(!Object.hasOwn(action, 'amountUnits'));
  assert.ok(!Object.hasOwn(action, 'raw'));
});
test('navigation invokes host queue, saves call/result, then stops before another model request', async () => {
  const queued = [];
  const wallet = createAgentWalletActions({ navigate: (target) => queued.push(target) });
  const s = session([[call('open', 'wallet_open', { target: 'wallet' })]], wallet);
  const data = await runWork(s.options);
  assert.deepEqual(queued, ['wallet']);
  assert.equal(s.requests.length, 1);
  assert.equal(data.tasks[0].walletActions[0].stage, 'ready_to_open');
  assert.equal(data.tasks[0].waiting, null);
  assert.ok(data.tasks[0].input.some((x) => x.type === 'function_call_output'));
  const restored = parseAgentData(JSON.stringify(data));
  assert.equal(restored.tasks[0].walletActions[0].stage, 'paused');
  assert.deepEqual(queued, ['wallet']);
});
test('unknown model authority tools, authority fields and model-supplied balances are rejected', async () => {
  for (const [name, args] of [
    ['wallet_confirm', { approve: true }],
    ['wallet_prepare_transfer', { ...transfer, confirmed: true }],
    ['wallet_account', { balance: '100' }],
  ]) {
    const s = session([[call('bad', name, args)]]);
    await assert.rejects(runWork(s.options));
    assert.equal(s.data.tasks[0].walletActions.length, 0);
  }
});
test('cancelled or invalidated late tool result cannot persist or resume an authority-bearing action', async () => {
  let release;
  const wallet = createAgentWalletActions({
    navigate: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  const s = session([[call('late', 'wallet_open', { target: 'records' })]], wallet);
  const running = runWork(s.options);
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  wallet.invalidate('background');
  s.stop();
  release();
  await assert.rejects(running, (error) => error.code === 'CANCELLED');
  assert.equal(s.data.tasks[0].walletActions.length, 0);
});
test('v1 legacy tasks load, strict action allowlist rejects cross-task and secret-bearing extra records', async () => {
  const legacy = createWork(emptyAgentData(), config, '旧工作', 'work-public', []);
  legacy.revision = 1;
  delete legacy.tasks[0].walletActions;
  const restored = parseAgentData(JSON.stringify(legacy));
  assert.deepEqual(restored.tasks[0].walletActions, []);
  const wallet = createAgentWalletActions({ navigate() {} });
  const action = await wallet.run(
    { taskId: 'work-public', stepId: 'public-step', operation: 'account', arguments: {} },
    () => true,
  );
  const next = replaceWalletAction(restored, 'work-public', action);
  for (const mutate of [
    (a) => {
      a.permit = 'forbidden';
    },
    (a) => {
      a.taskId = 'other-task';
    },
    (a) => {
      a.stage = 'submitted';
    },
  ]) {
    const bad = JSON.parse(JSON.stringify(next));
    mutate(bad.tasks[0].walletActions[0]);
    assert.throws(() => parseAgentData(JSON.stringify(bad)));
  }
});
test('restored public progress and cancelled intents never create signed delivery or duplicate submissions', async () => {
  const wallet = createAgentWalletActions({
    navigate() {
      assert.fail('unexpected navigation');
    },
  });
  const s = session(
    [[call('draft', 'wallet_prepare_transfer', transfer)], [text('待服务接通')]],
    wallet,
  );
  const first = await runWork(s.options),
    action = first.tasks[0].walletActions[0];
  const cancelled = wallet.cancel(action),
    saved = replaceWalletAction(first, 'work-public', cancelled);
  const restored = parseAgentData(JSON.stringify(saved));
  assert.deepEqual(await wallet.resume(restored.tasks[0].walletActions[0], () => true), cancelled);
  assert.ok(!Object.hasOwn(cancelled, 'signature'));
  assert.ok(!Object.hasOwn(cancelled, 'delivery'));
  assert.equal(restored.tasks[0].walletActions[0].stage, 'cancelled');
});
test('task CAS fence rejects concurrent writes and invalidates cache after cancelled lost acknowledgement', async () => {
  const fence = createAgentWorkWriteFence(),
    owner = emptyAgentData();
  let cached = owner,
    current = true,
    resolve;
  const options = {
    owner,
    next: owner,
    current: () => current,
    cached: () => cached,
    commit: () =>
      new Promise((done) => {
        resolve = done;
      }),
    accept: (saved) => {
      cached = saved;
    },
    invalidate(expected) {
      if (cached === expected) cached = null;
    },
  };
  const first = fence.write(options);
  assert.equal(fence.pending(), true);
  await assert.rejects(fence.write(options));
  current = false;
  cached = null;
  resolve({ ...owner, revision: 1 });
  await assert.rejects(first, (e) => e.code === 'CANCELLED');
  assert.equal(fence.pending(), false);
  assert.equal(cached, null);
  await assert.rejects(fence.write({ ...options, current: () => true }));
});
test('task CAS failures require reread and stale owner cannot erase a newer read', async () => {
  const fence = createAgentWorkWriteFence(),
    owner = emptyAgentData();
  let cached = owner;
  const base = {
    owner,
    next: owner,
    current: () => true,
    cached: () => cached,
    accept: (saved) => {
      cached = saved;
    },
    invalidate(expected) {
      if (cached === expected) cached = null;
    },
  };
  await assert.rejects(
    fence.write({
      ...base,
      commit: async () => {
        throw Error('unconfirmed');
      },
    }),
  );
  assert.equal(cached, null);
  const newer = { ...owner, revision: 9 };
  cached = owner;
  await assert.rejects(
    fence.write({
      ...base,
      commit: async () => {
        cached = newer;
        return { ...owner, revision: 1 };
      },
    }),
    (e) => e.code === 'CANCELLED',
  );
  assert.equal(cached, newer);
});
