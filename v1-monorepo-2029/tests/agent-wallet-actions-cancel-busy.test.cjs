const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const babel = require('@babel/core');
const generate = require('@babel/generator').default;

// This executes extracted production handlers, public callbacks and their busy
// expression with controlled refs/setState and public read/write promises. It
// is deliberately not a React renderer, Android lifecycle or native CAS test.
const mode = process.env.SUPERFAST_AGENT_BUSY_MODE ?? 'after';
assert.ok(['before', 'after'].includes(mode), 'explicit bounded mode');
const review =
  'docs/progress/collaboration/node-infra/reviews/agent-wallet-actions-quality-20261016/';
const panelPath =
  mode === 'before'
    ? review + 'FIX014-2-AiChatPanel.tsx.read.snapshot'
    : 'packages/wallet-ui/src/AiChatPanel.tsx';
const workPath =
  mode === 'before'
    ? review + 'FIX014-1-agentWork.ts.read.snapshot'
    : 'packages/wallet-ui/src/agentWork.ts';
const output = path.resolve(`.build/agent-wallet-cancel-busy-${mode}-${Date.now()}-${process.pid}`);
fs.mkdirSync(output, { recursive: true });
const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const input = (filename) => ({ path: filename, sha256: sha(fs.readFileSync(filename)) });
const inputs = [input(panelPath), input(workPath)];
if (mode === 'before') {
  assert.equal(
    inputs[0].sha256,
    '110a37ce853b28ef2b100f1efda3d0b681a4bac3ab49817a72357c5d3762fc1a',
  );
  assert.equal(
    inputs[1].sha256,
    'f26facd59135838f9067b774f35beeda5a4a3325a8f8d8032ca45301d9bafa13',
  );
}
for (const [name, filename] of [
  ['agentWork', workPath],
  ['aiClient', 'packages/wallet-ui/src/aiClient.ts'],
  ['bip39SecretGuard', 'packages/wallet-ui/src/bip39SecretGuard.ts'],
  ['agentWalletActions', review + 'FIX014-6-agentWalletActions.ts.read.snapshot'],
]) {
  if (!inputs.some((entry) => entry.path === filename)) inputs.push(input(filename));
  fs.writeFileSync(
    path.join(output, name + '.js'),
    babel.transformSync(fs.readFileSync(filename, 'utf8'), {
      filename: name + '.ts',
      babelrc: false,
      configFile: false,
      presets: ['module:@react-native/babel-preset'],
    }).code,
    { flag: 'wx' },
  );
}
const work = require(path.join(output, 'agentWork.js'));
const domain = require(path.join(output, 'agentWalletActions.js'));
const { AiClientError, normalizeAiEndpoint } = require(path.join(output, 'aiClient.js'));
const source = fs.readFileSync(panelPath, 'utf8');
const ast = babel.parseSync(source, {
  filename: 'AiChatPanel.tsx',
  babelrc: false,
  configFile: false,
  parserOpts: { plugins: ['typescript', 'jsx'] },
});
const component = ast.program.body.find(
  (node) => node.type === 'ExportNamedDeclaration' && node.declaration?.id?.name === 'AiChatPanel',
).declaration;
assert.equal(component.type, 'FunctionDeclaration');
const statements = component.body.body;
const functionNames = [
  'stopOperation',
  'canUse',
  'isCurrent',
  'setConversation',
  'reloadConfig',
  'persistWork',
  'deactivate',
  'updateVisibility',
  'saveSettings',
  'deleteSettings',
  'changeWork',
  'changeWalletAction',
];
const functions = functionNames.map((name) => {
  const found = statements.find(
    (node) => node.type === 'FunctionDeclaration' && node.id.name === name,
  );
  assert.ok(found, 'actual production function ' + name);
  return found;
});
const variable = (name) =>
  statements
    .flatMap((node) => (node.type === 'VariableDeclaration' ? node.declarations : []))
    .find((node) => node.id.name === name);
const property = (object, name) =>
  object.properties.find((node) => node.type === 'ObjectProperty' && node.key.name === name)?.value;
const view = variable('view').init;
const publicCancel = property(view, 'cancel');
const publicReload = property(property(view, 'work'), 'reload');
const publicBusy = property(view, 'busy');
assert.equal(publicCancel.type, 'ArrowFunctionExpression');
assert.equal(publicReload.type, 'ArrowFunctionExpression');
const effect = statements.find(
  (node) =>
    node.type === 'ExpressionStatement' &&
    node.expression.type === 'CallExpression' &&
    node.expression.callee.name === 'useEffect' &&
    node.expression.arguments[0]?.body?.body?.some(
      (item) =>
        item.type === 'ExpressionStatement' &&
        generate(item).code.includes('mounted.current = true'),
    ),
);
const cleanup = effect.expression.arguments[0].body.body.find(
  (node) => node.type === 'ReturnStatement',
).argument;
assert.equal(cleanup.type, 'ArrowFunctionExpression');
const owner = variable('storageBusyOwner');
if (mode === 'after') {
  assert.ok(owner, 'actual production storage owner useRef initialization');
  assert.equal(typeof work.createAgentStorageBusyOwner, 'function');
}
const extracted = [
  ...functions.map((node) => generate(node).code),
  owner ? `const storageBusyOwner = ${generate(owner.init).code};` : '',
  `globalThis.handlers = { ${functionNames.join(',')}, publicCancel: ${generate(publicCancel).code}, publicReload: ${generate(publicReload).code}, publicBusy: () => (${generate(publicBusy).code}), setupLifecycle: ${generate(effect.expression.arguments[0]).code}, unmount: ${generate(cleanup).code}, owner: ${owner ? 'storageBusyOwner.current' : 'null'} };`,
].join('\n');
const executable = babel.transformSync(extracted, {
  filename: 'extracted-production-handlers.ts',
  babelrc: false,
  configFile: false,
  presets: ['module:@react-native/babel-preset'],
}).code;
fs.writeFileSync(path.join(output, 'extracted-production-handlers.ts.snapshot'), extracted, {
  flag: 'wx',
});
fs.writeFileSync(path.join(output, 'extracted-production-handlers.js'), executable, { flag: 'wx' });
fs.writeFileSync(
  path.join(output, 'input-association.json'),
  JSON.stringify(
    {
      mode,
      inputs,
      extracted: functionNames,
      callbacks: ['view.cancel', 'view.work.reload', 'view.busy', 'first lifecycle cleanup'],
      scope:
        'Actual handler control flow with public controlled promises/refs/setState; no React render/native CAS/Android/model/funds execution',
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
);
console.log('PUBLIC_HANDLER_ARTIFACTS ' + path.relative(process.cwd(), output));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
async function flushUntil(check, label) {
  for (let count = 0; count < 40; count++) {
    if (check()) return;
    await Promise.resolve();
  }
  assert.ok(check(), label);
}
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

async function harness() {
  const state = {
    busy: false,
    statuses: [],
    uiData: null,
    writes: [],
    reads: 0,
    navigations: [],
    settersAfterUnmount: 0,
    busyChanges: [],
    settingsWrites: [],
    settingsDeletes: 0,
    configApplications: [],
    ownerEvents: [],
  };
  const commit = deferred();
  const read = deferred();
  const readQueue = [read];
  const settingsWrite = deferred();
  const settingsDelete = deferred();
  const navigation = { current: null };
  const wallet = domain.createAgentWalletActions({
    navigate(target) {
      navigation.current = target;
    },
  });
  const initialAction = await wallet.run(
    { taskId: 'public-task', stepId: 'public-step', operation: 'open_wallet', arguments: {} },
    () => true,
  );
  navigation.current = null;
  const initial = work.createWork(
    { ...work.emptyAgentData(), revision: 7 },
    {
      endpoint: 'https://public.invalid',
      apiKey: 'public-test-only-value',
      model: 'public-model',
      effort: 'default',
    },
    '公开任务',
    'public-task',
    [],
  );
  initial.tasks[0].walletActions = [initialAction];
  state.uiData = initial;
  const refs = {
    epoch: { current: 0 },
    mounted: { current: true },
    visible: { current: true },
    activeRef: { current: true },
    focusRef: { current: true },
    agentDataRef: { current: initial },
    operationRef: { current: null },
    workWriteBusy: { current: false },
    workWriteFence: { current: work.createAgentWorkWriteFence() },
    wallet: { current: wallet },
    navigation,
    messagesRef: { current: [] },
    configRef: { current: null },
    modelsSource: { current: null },
    navigateRef: { current: (target) => state.navigations.push(target) },
  };
  const env = {
    ...refs,
    require,
    AiClientError,
    normalizeAiEndpoint,
    createAgentStorageBusyOwner: work.createAgentStorageBusyOwner,
    replaceWalletAction: work.replaceWalletAction,
    AppState: {
      currentState: 'active',
      isAvailable: true,
      addEventListener() {
        return { remove() {} };
      },
    },
    Platform: { OS: 'android' },
    aiNativeTransport: { cancel() {} },
    useRef: (value) => ({ current: value }),
    activeTaskId: 'public-task',
    endpoint: 'https://public.invalid',
    apiKey: 'public-test-only-value',
    model: 'public-model',
    effort: 'default',
    listening: true,
    listeners: [],
    setStorageBusy(value) {
      if (!refs.mounted.current) state.settersAfterUnmount++;
      state.busy = value;
      state.busyChanges.push(value);
    },
    setAgentData(value) {
      if (!refs.mounted.current) state.settersAfterUnmount++;
      state.uiData = value;
    },
    setStatus(value) {
      if (!refs.mounted.current) state.settersAfterUnmount++;
      state.statuses.push(value);
    },
    setOperation(value) {
      state.operation = value;
    },
    setActiveTaskId(value) {
      env.activeTaskId = value;
    },
    setMessages() {},
    setConfig() {},
    setApiKey() {},
    setModels() {},
    setModelSearch() {},
    setText() {},
    setSettingsOpen() {},
    setForeground() {},
    applyConfig(value) {
      refs.configRef.current = value;
      state.configApplications.push(value);
    },
    errorLabel() {
      return '公开读取失败';
    },
    readAiConfig: async () => null,
    readAgentData() {
      state.reads++;
      const requested = readQueue.shift();
      assert.ok(requested, 'each actual read gets its own controlled promise');
      return requested.promise;
    },
    writeAgentData(expected, next) {
      state.writes.push({ expected, next });
      return commit.promise;
    },
    writeAiConfig(next) {
      state.settingsWrites.push(next);
      return settingsWrite.promise;
    },
    clearAiConfig() {
      state.settingsDeletes++;
      return settingsDelete.promise;
    },
  };
  Object.defineProperty(env, 'storageBusy', { get: () => state.busy });
  Object.defineProperty(env, 'running', { get: () => state.operation != null });
  const context = vm.createContext(env);
  vm.runInContext(executable, context, {
    filename: path.join(output, 'extracted-production-handlers.js'),
  });
  const api = context.handlers;
  if (api.owner !== null) {
    // Record actual helper calls without delaying or changing their results.
    const begin = api.owner.begin;
    api.owner.begin = () => {
      const ticket = begin();
      state.ownerEvents.push({ kind: 'begin', ticket });
      return ticket;
    };
    const finish = api.owner.finish;
    api.owner.finish = (ticket) => {
      const activeBefore = api.owner.active();
      const released = finish(ticket);
      state.ownerEvents.push({
        kind: 'finish',
        ticket,
        activeBefore,
        released,
        activeAfter: api.owner.active(),
      });
      return released;
    };
  }
  // Execute the real setup once while the supplied visible ref is already true;
  // this installs only controlled public listeners and does not trigger a read.
  api.unmount = api.setupLifecycle();
  const settled = [];
  async function start(change = 'resume') {
    const promise =
      change === 'work'
        ? api.changeWork((data) => ({ ...data, memories: [] }))
        : api.changeWalletAction('public-task', initialAction.id, change);
    promise.then(
      () => settled.push(true),
      () => settled.push(true),
    );
    await flushUntil(
      () => state.writes.length === 1,
      'actual production handler reaches controlled commit',
    );
    return { promise };
  }
  function settle(outcome) {
    if (outcome === 'resolve') commit.resolve({ ...state.writes[0].next, revision: 8 });
    else commit.reject(new Error('PUBLIC_COMMIT_REJECTED'));
  }
  function freshData(revision = 23) {
    return { ...clone(initial), revision };
  }
  return {
    state,
    refs,
    env,
    api,
    initial,
    start,
    settle,
    read,
    freshData,
    settled,
    queueRead() {
      const next = deferred();
      readQueue.push(next);
      return next;
    },
    settingsWrite,
    settingsDelete,
  };
}

if (mode === 'before') {
  test('027-Q1 bounded fixed-source counterexample: actual public cancel leaves same-page busy after CAS resolve/reject', async () => {
    for (const change of ['cancel', 'resume'])
      for (const outcome of ['resolve', 'reject']) {
        const h = await harness();
        const { promise } = await h.start(change);
        assert.equal(h.api.publicBusy(), true);
        assert.equal(h.refs.workWriteFence.current.pending(), true);
        h.api.publicCancel();
        assert.equal(h.refs.agentDataRef.current, null);
        await assert.rejects(
          h.refs.workWriteFence.current.write({
            owner: h.initial,
            next: h.initial,
            current: () => true,
            cached: () => h.initial,
            accept() {
              assert.fail('pending write accepted');
            },
            invalidate() {},
            commit() {
              assert.fail('second pending CAS called');
            },
          }),
          /CANCELLED/,
        );
        h.settle(outcome);
        await promise;
        assert.equal(h.refs.workWriteFence.current.pending(), false);
        assert.equal(h.refs.workWriteBusy.current, false);
        assert.equal(h.refs.agentDataRef.current, null);
        assert.equal(h.api.publicBusy(), true, 'observed old production storageBusy remains stuck');
        assert.equal(h.state.navigations.length, 0);
        console.log(
          JSON.stringify({
            fixedSourceCounterexample: change,
            outcome,
            busyAfter: h.api.publicBusy(),
            fencePendingAfter: false,
            cache: null,
          }),
        );
      }
  });
} else {
  test('actual action handlers and public cancel release UI busy while preserving the pending CAS fence, then reload same page', async () => {
    for (const change of ['cancel', 'resume'])
      for (const outcome of ['resolve', 'reject']) {
        const h = await harness();
        const { promise } = await h.start(change);
        assert.equal(h.api.publicBusy(), true);
        h.api.publicCancel();
        assert.equal(h.api.publicBusy(), false);
        assert.equal(h.refs.workWriteFence.current.pending(), true);
        assert.equal(h.refs.agentDataRef.current, null);
        await assert.rejects(
          h.refs.workWriteFence.current.write({
            owner: h.initial,
            next: h.initial,
            current: () => true,
            cached: () => h.initial,
            accept() {
              assert.fail('pending write accepted');
            },
            invalidate() {},
            commit() {
              assert.fail('second pending CAS called');
            },
          }),
          /CANCELLED/,
        );
        h.api.publicReload();
        assert.equal(h.state.reads, 0, 'pending write is not bypassed by reload');
        h.settle(outcome);
        await promise;
        assert.equal(h.api.publicBusy(), false);
        assert.equal(h.refs.workWriteFence.current.pending(), false);
        assert.equal(h.refs.agentDataRef.current, null);
        assert.equal(h.state.navigations.length, 0);
        h.api.publicReload();
        assert.equal(h.state.reads, 1, 'same page actually asks storage for a fresh revision');
        assert.equal(h.api.publicBusy(), true);
        h.read.resolve(h.freshData());
        await flushUntil(() => !h.api.publicBusy(), 'fresh read owner settles');
        assert.equal(h.refs.agentDataRef.current.revision, 23);
        assert.equal(h.state.uiData.revision, 23);
        // Only this case replaces the public IO fixture. The next production
        // changeWork must use the freshly read revision and a new promise.
        const nextCommit = deferred();
        h.env.writeAgentData = (expected, next) => {
          h.state.writes.push({ expected, next });
          return nextCommit.promise;
        };
        const followup = h.api.changeWork((data) => ({ ...data, memories: [] }));
        assert.equal(h.state.writes.length, 2);
        assert.equal(h.state.writes[1].expected, 23);
        assert.equal(h.api.publicBusy(), true);
        nextCommit.resolve({ ...h.state.writes[1].next, revision: 24 });
        await followup;
        assert.equal(h.refs.agentDataRef.current.revision, 24);
        assert.equal(h.state.uiData.revision, 24);
        assert.equal(h.api.publicBusy(), false);
        assert.equal(h.refs.workWriteFence.current.pending(), false);
        console.log(
          JSON.stringify({
            handler: change,
            outcome,
            samePageRead: 1,
            revision: 23,
            followupExpected: 23,
            followupRevision: 24,
            navigation: 0,
          }),
        );
      }
  });

  test('related changeWork ownership also releases after public cancellation and does not reuse old cache', async () => {
    for (const outcome of ['resolve', 'reject']) {
      const h = await harness();
      const { promise } = await h.start('work');
      h.api.publicCancel();
      assert.equal(h.api.publicBusy(), false);
      assert.equal(h.refs.agentDataRef.current, null);
      h.settle(outcome);
      await promise;
      assert.equal(h.api.publicBusy(), false);
      assert.equal(h.refs.agentDataRef.current, null);
      h.api.publicReload();
      h.read.resolve(h.freshData(31));
      await flushUntil(() => !h.api.publicBusy(), 'changeWork followup read settles');
      assert.equal(h.refs.agentDataRef.current.revision, 31);
    }
  });

  test('old handler finally cannot clear a new read owner busy/status after its CAS fence has drained', async () => {
    for (const outcome of ['resolve', 'reject']) {
      const h = await harness();
      const { promise } = await h.start('resume');
      h.api.publicCancel();
      h.api.deactivate();
      h.settle(outcome);
      // One actual Promise job drains the fence while persistWork's adopting
      // promise still precedes the handler finally. Observe production state,
      // not an outer .then notification, before starting lifecycle reentry.
      await Promise.resolve();
      assert.equal(h.refs.workWriteFence.current.pending(), false);
      assert.equal(
        h.refs.workWriteBusy.current,
        true,
        'old handler finally has not cleared its work flag',
      );
      assert.equal(h.state.ownerEvents.filter((event) => event.kind === 'finish').length, 0);
      h.api.updateVisibility();
      assert.equal(h.state.reads, 1);
      assert.equal(h.api.publicBusy(), true);
      const status = h.state.statuses.at(-1);
      await promise;
      assert.equal(h.api.publicBusy(), true, 'late old finally leaves new busy owner intact');
      assert.equal(h.state.statuses.at(-1), status, 'late old catch does not change new status');
      assert.equal(h.refs.agentDataRef.current, null);
      const oldFinish = h.state.ownerEvents.find((event) => event.kind === 'finish');
      assert.equal(oldFinish.activeBefore, true);
      assert.equal(oldFinish.released, false);
      assert.equal(oldFinish.activeAfter, true);
      h.read.resolve(h.freshData(41));
      await flushUntil(() => !h.api.publicBusy(), 'new read owner finishes itself');
      assert.equal(h.refs.agentDataRef.current.revision, 41);
    }
  });

  test('actual save/deleteSettings late finally cannot release a new public reload owner or overwrite its fresh cache/status', async () => {
    for (const operation of ['saveSettings', 'deleteSettings'])
      for (const outcome of ['resolve', 'reject'])
        for (const readTiming of ['pending', 'completed']) {
          const h = await harness();
          const promise = h.api[operation]();
          assert.equal(h.api.publicBusy(), true);
          assert.equal(h.state.settingsWrites.length + h.state.settingsDeletes, 1);
          h.api.publicCancel();
          assert.equal(h.api.publicBusy(), false);
          h.api.publicReload();
          assert.equal(h.state.reads, 1);
          assert.equal(h.api.publicBusy(), true);
          if (readTiming === 'completed') {
            h.read.resolve(h.freshData(67));
            await flushUntil(() => !h.api.publicBusy(), 'new read completes before old setting IO');
            assert.equal(h.refs.agentDataRef.current.revision, 67);
          }
          const status = h.state.statuses.at(-1);
          const applications = h.state.configApplications.length;
          const setting = operation === 'saveSettings' ? h.settingsWrite : h.settingsDelete;
          if (outcome === 'resolve') setting.resolve();
          else setting.reject(new Error('PUBLIC_SETTINGS_REJECTED'));
          await promise;
          assert.equal(h.api.publicBusy(), readTiming === 'pending');
          assert.equal(h.state.statuses.at(-1), status);
          assert.equal(
            h.state.configApplications.length,
            applications,
            'stale old setting result cannot apply config',
          );
          const oldFinish = h.state.ownerEvents.find(
            (event) => event.kind === 'finish' && event.ticket === h.state.ownerEvents[0].ticket,
          );
          assert.equal(oldFinish.released, false);
          if (readTiming === 'pending') {
            assert.equal(oldFinish.activeBefore, true);
            assert.equal(oldFinish.activeAfter, true);
            h.read.resolve(h.freshData(67));
            await flushUntil(() => !h.api.publicBusy(), 'new public reload finishes itself');
          }
          assert.equal(h.refs.agentDataRef.current.revision, 67);
          assert.equal(h.state.navigations.length, 0);
        }
  });

  test('actual reload late resolve/reject cannot release or overwrite the replacement reload owner', async () => {
    for (const outcome of ['resolve', 'reject']) {
      const h = await harness();
      const old = h.api.reloadConfig();
      assert.equal(h.state.reads, 1);
      h.api.publicCancel();
      const second = h.queueRead();
      h.api.publicReload();
      assert.equal(h.state.reads, 2);
      const status = h.state.statuses.at(-1);
      if (outcome === 'resolve') h.read.resolve(h.freshData(61));
      else h.read.reject(new Error('PUBLIC_READ_REJECTED'));
      await old;
      assert.equal(h.api.publicBusy(), true);
      assert.equal(h.refs.agentDataRef.current, null);
      assert.equal(h.state.statuses.at(-1), status);
      assert.equal(h.state.configApplications.length, 0);
      const oldFinish = h.state.ownerEvents.find((event) => event.kind === 'finish');
      assert.equal(oldFinish.activeBefore, true);
      assert.equal(oldFinish.released, false);
      assert.equal(oldFinish.activeAfter, true);
      second.resolve(h.freshData(71));
      await flushUntil(() => !h.api.publicBusy(), 'replacement reload finishes itself');
      assert.equal(h.refs.agentDataRef.current.revision, 71);
    }
  });

  test('actual background and unmount cleanup invalidate pending handler without late setters or navigation', async () => {
    for (const lifecycle of ['background', 'unmount'])
      for (const outcome of ['resolve', 'reject']) {
        const h = await harness();
        const { promise } = await h.start('resume');
        if (lifecycle === 'background') {
          h.env.AppState.currentState = 'background';
          h.api.deactivate();
        } else h.api.unmount();
        const updates = h.state.statuses.length;
        h.settle(outcome);
        await promise;
        assert.equal(h.api.owner.active(), false);
        assert.equal(h.refs.agentDataRef.current, null);
        assert.equal(h.state.statuses.length, updates);
        assert.equal(h.state.settersAfterUnmount, 0);
        assert.equal(h.state.navigations.length, 0);
        assert.equal(h.refs.workWriteFence.current.pending(), false);
      }
  });

  test('the actual production busy helper has exclusive opaque ownership and stale finish is inert', () => {
    const changes = [];
    const owner = work.createAgentStorageBusyOwner((busy) => changes.push(busy));
    const old = owner.begin();
    assert.ok(old && typeof old === 'object');
    assert.equal(owner.begin(), null);
    owner.cancel();
    const next = owner.begin();
    assert.ok(next && next !== old);
    assert.equal(owner.finish(old), false);
    assert.equal(owner.active(), true);
    assert.equal(owner.finish(next), true);
    assert.equal(owner.finish(next), false);
    assert.equal(owner.active(), false);
    assert.deepEqual(changes, [true, false, true, false]);
  });

  test('same-ref effect cleanup/setup reconciles UI busy even when the old write fence is still pending', async () => {
    const h = await harness();
    const { promise } = await h.start('resume');
    assert.equal(h.api.publicBusy(), true);
    h.api.unmount();
    assert.equal(h.refs.mounted.current, false);
    assert.equal(h.api.owner.active(), false);
    // The production callback correctly avoids setState while unmounted. This
    // intentionally reuses state/refs to model effect cleanup/setup, not a new
    // component instance, and executes the actual setup callback again.
    const secondCleanup = h.api.setupLifecycle();
    assert.equal(h.refs.mounted.current, true);
    assert.equal(h.refs.workWriteFence.current.pending(), true);
    assert.equal(h.state.reads, 0);
    assert.equal(
      h.api.publicBusy(),
      false,
      'remounted public busy must reconcile to the inactive owner',
    );
    h.settle('resolve');
    await promise;
    h.api.publicReload();
    assert.equal(h.state.reads, 1);
    h.read.resolve(h.freshData(53));
    await flushUntil(() => !h.api.publicBusy(), 'same-ref setup read completes');
    assert.equal(h.refs.agentDataRef.current.revision, 53);
    secondCleanup();
  });
}
