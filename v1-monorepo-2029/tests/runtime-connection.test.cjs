const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { resolve } = require('node:path');
const {
  RuntimeConnection,
  NodeClientError,
  parseRuntimeStatus,
} = require('../.build/shared/node-client/src/index.js');

const epoch = 1700000000000;
const firstEndpoint = 'http://127.0.0.1:19001';
const secondEndpoint = 'http://127.0.0.1:19002';

function snapshot(character, pid = 123) {
  return parseRuntimeStatus({
    apiVersion: 'superfast.runtime.v1',
    softwareVersion: 'connection-test',
    instanceId: character.repeat(64),
    process: { pid, startedAt: '2026-10-11T00:00:00Z', uptimeMs: '1', os: 'test', arch: 'test' },
    chain: null,
    capabilities: { ledger: false, consensus: false, transactions: false, admin: false },
  });
}

function deferred() {
  let accept;
  let reject;
  const promise = new Promise((resolve, fail) => {
    accept = resolve;
    reject = fail;
  });
  return { promise, accept, reject };
}

// Deliberately ignores abort: generation protection must also reject an already delivered response.
function delayedTransport() {
  const calls = [];
  return {
    calls,
    request(endpoint, options) {
      const pending = deferred();
      calls.push({ ...pending, endpoint, signal: options.signal });
      return pending.promise;
    },
  };
}

function connection(t, options) {
  const result = new RuntimeConnection(options);
  t.after(() => result.dispose());
  return result;
}

function observe(result) {
  const states = [];
  const unsubscribe = result.subscribe(() => states.push(result.getState()));
  return { states, unsubscribe };
}

function clock(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: epoch });
  return () => Date.now();
}

for (const oldCompletion of ['response', 'failure']) {
  test(`a late old ${oldCompletion} cannot overwrite the latest completed connection`, async (t) => {
    const transport = delayedTransport();
    const result = connection(t, { request: transport.request, now: () => epoch });
    const observer = observe(result);
    assert.deepEqual(result.getState(), { kind: 'idle' });
    assert.deepEqual(observer.states, [], 'subscribe must not immediately notify');

    const old = result.connect(firstEndpoint);
    assert.equal(result.getState().kind, 'connecting');
    const current = result.connect(` ${secondEndpoint}/ `);
    assert.equal(transport.calls[0].signal.aborted, true);
    assert.equal(transport.calls[1].signal.aborted, false);
    transport.calls[1].accept(snapshot('b'));
    await current;
    const currentState = result.getState();
    assert.equal(currentState.kind, 'snapshot');
    assert.equal(currentState.endpoint, secondEndpoint);
    assert.equal(currentState.status.instanceId, 'b'.repeat(64));
    assert.equal(currentState.checkedAt, epoch);
    const notifications = observer.states.length;

    if (oldCompletion === 'response') transport.calls[0].accept(snapshot('a'));
    else transport.calls[0].reject(new NodeClientError('UNAVAILABLE', 'old request failed'));
    await old;
    assert.deepEqual(result.getState(), currentState);
    assert.equal(observer.states.length, notifications);
  });
}

test('a late old response cannot briefly replace a newer pending connection', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request });
  const observer = observe(result);
  const old = result.connect(firstEndpoint);
  const current = result.connect(secondEndpoint);
  transport.calls[0].accept(snapshot('a'));
  await old;
  assert.equal(result.getState().kind, 'connecting');
  assert.equal(result.getState().endpoint, secondEndpoint);
  assert.equal(
    observer.states.some((state) => state.kind === 'snapshot'),
    false,
  );
  transport.calls[1].accept(snapshot('b'));
  await current;
  assert.equal(result.getState().status.instanceId, 'b'.repeat(64));
});

test('editing or disconnecting clears old data and ignores a late aborted response', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request });
  const initial = result.connect(firstEndpoint);
  transport.calls[0].accept(snapshot('a'));
  await initial;
  assert.equal(result.getState().kind, 'snapshot');
  result.clear();
  assert.deepEqual(result.getState(), { kind: 'idle' });

  const pending = result.connect(secondEndpoint);
  result.clear();
  assert.equal(transport.calls[1].signal.aborted, true);
  transport.calls[1].accept(snapshot('b'));
  await pending;
  assert.deepEqual(result.getState(), { kind: 'idle' });

  const retry = result.connect(secondEndpoint);
  transport.calls[2].accept(snapshot('c'));
  await retry;
  assert.equal(result.getState().status.instanceId, 'c'.repeat(64));
});

test('invalid edited input cannot revive an older request or start another transport', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request });
  const old = result.connect(firstEndpoint);
  await result.connect('https://user:password@example.org?token=test');
  assert.equal(transport.calls.length, 1);
  assert.equal(transport.calls[0].signal.aborted, true);
  assert.equal(result.getState().kind, 'error');
  assert.equal(result.getState().code, 'INVALID_ENDPOINT');
  assert.ok(result.getState().message);
  transport.calls[0].accept(snapshot('a'));
  await old;
  assert.equal(result.getState().kind, 'error');
  assert.equal(result.getState().code, 'INVALID_ENDPOINT');
  assert.equal(Object.hasOwn(result.getState(), 'status'), false);
});

test('inactive connections abort pending work and require a manual foreground retry', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request });
  const pending = result.connect(firstEndpoint);
  result.setActive(false);
  assert.equal(transport.calls[0].signal.aborted, true);
  transport.calls[0].accept(snapshot('a'));
  await pending;
  assert.deepEqual(result.getState(), { kind: 'idle' });
  await result.connect(secondEndpoint);
  assert.equal(transport.calls.length, 1, 'background connection must not perform I/O');
  result.setActive(true);
  assert.equal(transport.calls.length, 1, 'foregrounding must not silently refresh');
  const retry = result.connect(secondEndpoint);
  transport.calls[1].accept(snapshot('b'));
  await retry;
  assert.equal(result.getState().endpoint, secondEndpoint);
  assert.equal(result.getState().status.instanceId, 'b'.repeat(64));
});

test('backgrounding preserves a labelled stale snapshot until explicitly refreshed', async (t) => {
  let requests = 0;
  const result = connection(t, {
    request: async () => snapshot(++requests === 1 ? 'a' : 'b'),
    now: clock(t),
  });
  await result.connect(firstEndpoint);
  const initial = result.getState();
  result.setActive(false);
  assert.deepEqual(result.getState(), { ...initial, kind: 'stale', reason: 'inactive' });
  t.mock.timers.tick(20000);
  result.setActive(true);
  assert.equal(result.getState().kind, 'stale');
  assert.equal(result.getState().reason, 'inactive');
  assert.equal(requests, 1);
  await result.connect(firstEndpoint);
  assert.equal(result.getState().kind, 'snapshot');
  assert.equal(result.getState().status.instanceId, 'b'.repeat(64));
  assert.equal(result.getState().checkedAt, epoch + 20000);
});

test('the default freshness boundary is 15000 ms and expiration does not poll', async (t) => {
  let requests = 0;
  const result = connection(t, {
    request: async () => {
      requests += 1;
      return snapshot('a');
    },
    now: clock(t),
  });
  const observer = observe(result);
  await result.connect(firstEndpoint);
  const initial = result.getState();
  t.mock.timers.tick(14999);
  assert.equal(result.getState().kind, 'snapshot');
  t.mock.timers.tick(1);
  assert.deepEqual(result.getState(), { ...initial, kind: 'stale', reason: 'expired' });
  assert.equal(observer.states.at(-1).kind, 'stale', 'expiry must notify the visible UI');
  t.mock.timers.tick(60000);
  assert.equal(requests, 1);
  assert.equal(result.getState().checkedAt, epoch);
});

test('a refresh timestamps completion and an older expiry cannot expire the new snapshot', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request, now: clock(t), freshnessMs: 100 });
  const first = result.connect(firstEndpoint);
  transport.calls[0].accept(snapshot('a'));
  await first;
  t.mock.timers.tick(90);
  const refresh = result.connect(firstEndpoint);
  t.mock.timers.tick(5);
  transport.calls[1].accept(snapshot('b'));
  await refresh;
  assert.equal(result.getState().checkedAt, epoch + 95);
  t.mock.timers.tick(5);
  assert.equal(result.getState().kind, 'snapshot');
  assert.equal(result.getState().status.instanceId, 'b'.repeat(64));
  t.mock.timers.tick(94);
  assert.equal(result.getState().kind, 'snapshot');
  t.mock.timers.tick(1);
  assert.equal(result.getState().kind, 'stale');
  assert.equal(result.getState().reason, 'expired');
});

test('unsubscribe and clear stop subsequent expiry notifications', async (t) => {
  const result = connection(t, {
    request: async () => snapshot('a'),
    now: clock(t),
    freshnessMs: 20,
  });
  const observer = observe(result);
  await result.connect(firstEndpoint);
  observer.unsubscribe();
  const notifications = observer.states.length;
  result.clear();
  t.mock.timers.tick(100);
  assert.deepEqual(result.getState(), { kind: 'idle' });
  assert.equal(observer.states.length, notifications);
});

test('dispose permanently cancels requests and removes listeners and freshness callbacks', async (t) => {
  const transport = delayedTransport();
  const result = connection(t, { request: transport.request, now: clock(t), freshnessMs: 20 });
  const observer = observe(result);
  const first = result.connect(firstEndpoint);
  transport.calls[0].accept(snapshot('a'));
  await first;
  result.dispose();
  const notifications = observer.states.length;
  t.mock.timers.tick(100);
  await result.connect(secondEndpoint);
  result.setActive(false);
  result.setActive(true);
  result.clear();
  assert.equal(transport.calls.length, 1);
  assert.equal(observer.states.length, notifications);

  const pendingResult = connection(t, { request: transport.request });
  const pendingObserver = observe(pendingResult);
  const pending = pendingResult.connect(firstEndpoint);
  pendingResult.dispose();
  assert.equal(transport.calls[1].signal.aborted, true);
  const pendingNotifications = pendingObserver.states.length;
  transport.calls[1].accept(snapshot('b'));
  await pending;
  assert.deepEqual(pendingResult.getState(), { kind: 'idle' });
  assert.equal(pendingObserver.states.length, pendingNotifications);
});

async function httpEndpoint(t, handler) {
  const server = createServer(handler);
  t.after(async () => {
    server.closeAllConnections();
    if (server.listening) await new Promise((accept) => server.close(accept));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('real SDK rejects malformed and incompatible HTTP responses without exposing a snapshot', async (t) => {
  for (const body of [
    '{',
    JSON.stringify({ ...snapshot('a'), apiVersion: 'unknown' }),
    JSON.stringify({
      ...snapshot('a'),
      capabilities: { ...snapshot('a').capabilities, ledger: true },
    }),
  ]) {
    const origin = await httpEndpoint(t, (req, res) => {
      assert.equal(req.url, '/v1/runtime');
      res.setHeader('Content-Type', 'application/json');
      res.end(body);
    });
    const result = connection(t);
    await result.connect(origin);
    assert.equal(result.getState().kind, 'error');
    assert.equal(result.getState().code, 'INVALID_RESPONSE');
    assert.ok(result.getState().message);
    assert.equal(Object.hasOwn(result.getState(), 'status'), false);
  }
});

test(
  'real SDK timeout produces TIMEOUT without retained runtime data',
  { timeout: 12000 },
  async (t) => {
    const arrived = deferred();
    const origin = await httpEndpoint(t, () => arrived.accept());
    const result = connection(t);
    const pending = result.connect(origin);
    await arrived.promise;
    assert.equal(result.getState().kind, 'connecting');
    await pending;
    assert.equal(result.getState().kind, 'error');
    assert.equal(result.getState().code, 'TIMEOUT');
    assert.ok(result.getState().message);
    assert.equal(Object.hasOwn(result.getState(), 'status'), false);
  },
);

test(
  'clearing an in-flight real HTTP request stays idle after SDK cancellation',
  { timeout: 12000 },
  async (t) => {
    const arrived = deferred();
    const origin = await httpEndpoint(t, () => arrived.accept());
    const result = connection(t);
    const pending = result.connect(origin);
    await arrived.promise;
    result.clear();
    await pending;
    assert.deepEqual(result.getState(), { kind: 'idle' });
  },
);

const binary = resolve(
  __dirname,
  '../.build',
  process.platform === 'win32' ? 'superfast-node.exe' : 'superfast-node',
);

async function stopNode(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'close');
  child.kill();
  await exited;
}

async function startNode(t, listen = '127.0.0.1:0') {
  // Uses the existing runtime binary only; this suite never invokes a native build.
  const child = spawn(binary, ['--listen', listen], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  t.after(() => stopNode(child));
  let errors = '';
  child.stderr.on('data', (data) => {
    errors += data;
  });
  const event = await new Promise((accept, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('runtime startup timed out'));
    }, 5000);
    let output = '';
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`runtime exited ${code}: ${errors}`));
    });
    child.stdout.on('data', (data) => {
      output += data;
      if (!output.includes('\n')) return;
      clearTimeout(timer);
      try {
        accept(JSON.parse(output.split('\n')[0]));
      } catch (error) {
        reject(error);
      }
    });
  });
  assert.equal(event.event, 'runtime_started');
  return { child, endpoint: event.endpoint, instanceId: event.instanceId };
}

test('wallet and admin connections are independent across real node stop and same-address restart', async (t) => {
  const first = await startNode(t);
  const wallet = connection(t);
  const admin = connection(t);
  await Promise.all([wallet.connect(first.endpoint), admin.connect(first.endpoint)]);
  const walletState = wallet.getState();
  const adminState = admin.getState();
  assert.equal(walletState.kind, 'snapshot');
  assert.equal(adminState.kind, 'snapshot');
  assert.equal(walletState.status.instanceId, first.instanceId);
  assert.equal(adminState.status.instanceId, first.instanceId);
  assert.equal(walletState.status.process.pid, first.child.pid);
  assert.equal(adminState.status.chain, null);
  assert.deepEqual(adminState.status.capabilities, {
    ledger: false,
    consensus: false,
    transactions: false,
    admin: false,
  });

  wallet.clear();
  assert.deepEqual(wallet.getState(), { kind: 'idle' });
  assert.deepEqual(admin.getState(), adminState);
  await stopNode(first.child);
  await admin.connect(first.endpoint);
  assert.equal(admin.getState().kind, 'error');
  assert.equal(admin.getState().code, 'UNAVAILABLE');
  assert.equal(Object.hasOwn(admin.getState(), 'status'), false);
  assert.deepEqual(wallet.getState(), { kind: 'idle' });

  const second = await startNode(t, new URL(first.endpoint).host);
  assert.equal(second.endpoint, first.endpoint);
  await wallet.connect(second.endpoint);
  assert.equal(wallet.getState().kind, 'snapshot');
  assert.equal(wallet.getState().status.instanceId, second.instanceId);
  assert.notEqual(wallet.getState().status.instanceId, first.instanceId);
  assert.equal(wallet.getState().status.process.pid, second.child.pid);
  assert.equal(admin.getState().kind, 'error');
  await admin.connect(second.endpoint);
  assert.equal(admin.getState().status.instanceId, second.instanceId);
  assert.equal(admin.getState().status.process.pid, second.child.pid);
  t.diagnostic(
    JSON.stringify({
      binary,
      endpoint: second.endpoint,
      firstPid: first.child.pid,
      secondPid: second.child.pid,
      firstInstanceId: first.instanceId,
      secondInstanceId: second.instanceId,
      chain: null,
      windowsBuildInvoked: false,
    }),
  );
});
