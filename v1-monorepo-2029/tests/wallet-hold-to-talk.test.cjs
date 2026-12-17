const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHoldToTalk } = require('../.build/shared/wallet-ui/src/holdToTalk.js');

const defer = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
async function tick() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

test('system silence result stays cancelable until release of the same gesture', async () => {
  const s = setup();
  const pending = s.controller.press();
  await tick();
  s.recognized.resolve('静音提前返回');
  await pending;
  assert.deepEqual(s.results, []);
  s.controller.cancel();
  s.controller.release();
  assert.deepEqual(s.results, []);

  const accepted = setup();
  const next = accepted.controller.press();
  await tick();
  accepted.recognized.resolve('松手才写入');
  await next;
  assert.deepEqual(accepted.results, []);
  accepted.time(700);
  accepted.controller.release();
  assert.deepEqual(accepted.results, ['松手才写入']);
  assert.deepEqual(
    accepted.calls.map((call) => call[0]),
    ['start'],
  );
});
function setup(overrides = {}) {
  const recognized = defer(),
    results = [],
    errors = [],
    phases = [],
    calls = [];
  let clock = 10;
  const port = {
    available: async () => true,
    permission: async () => 'granted',
    start: (id) => {
      calls.push(['start', id]);
      return recognized.promise;
    },
    stop: (id) => calls.push(['stop', id]),
    cancel: (id) => calls.push(['cancel', id]),
    ...overrides,
  };
  const controller = createHoldToTalk(
    port,
    { phase: (p) => phases.push(p), result: (t) => results.push(t), error: (c) => errors.push(c) },
    () => clock,
  );
  return {
    controller,
    recognized,
    results,
    errors,
    phases,
    calls,
    time: (n) => {
      clock = n;
    },
  };
}

test('hold/release obtains a draft once, stops same native session, no automatic send API', async () => {
  const s = setup();
  const pending = s.controller.press();
  await tick();
  assert.equal(s.phases.at(-1), 'holding');
  s.time(700);
  s.controller.release();
  s.controller.release();
  assert.deepEqual(
    s.calls.map((c) => c[0]),
    ['start', 'stop'],
  );
  assert.equal(s.calls[0][1], s.calls[1][1]);
  s.recognized.resolve(' 测试语音草稿 ');
  await pending;
  assert.deepEqual(s.results, ['测试语音草稿']);
  assert.equal(s.phases.at(-1), 'idle');
});
test('release during service lookup never starts recording later', async () => {
  const available = defer();
  const s = setup({ available: () => available.promise });
  const pending = s.controller.press();
  s.controller.release();
  available.resolve(true);
  await pending;
  assert(!s.calls.some((c) => c[0] === 'start'));
  assert.deepEqual(s.results, []);
});
test('new microphone grant ends the initiating gesture and requires another press', async () => {
  const s = setup({ permission: async () => 'newly_granted' });
  await s.controller.press();
  assert.deepEqual(s.errors, ['PRESS_AGAIN']);
  assert(!s.calls.some((c) => c[0] === 'start'));
});
test('missing recognition service is checked before microphone permission', async () => {
  let permissions = 0;
  const s = setup({
    available: async () => false,
    permission: async () => {
      ++permissions;
      return 'granted';
    },
  });
  await s.controller.press();
  assert.equal(permissions, 0);
  assert.deepEqual(s.errors, ['NO_SERVICE']);
});
test('permission denied, release while permission pending, too short, and cancelled callbacks do not publish', async () => {
  const denied = setup({ permission: async () => 'denied' });
  await denied.controller.press();
  assert.deepEqual(denied.errors, ['PERMISSION']);
  const permission = defer();
  const p = setup({ permission: () => permission.promise });
  const pendingP = p.controller.press();
  await tick();
  p.controller.release();
  permission.resolve('granted');
  await pendingP;
  assert(!p.calls.some((c) => c[0] === 'start'));
  const short = setup();
  const pendingS = short.controller.press();
  await tick();
  short.time(100);
  short.controller.release();
  short.recognized.resolve('late');
  await pendingS;
  assert.deepEqual(short.results, []);
  assert.deepEqual(short.errors, ['TOO_SHORT']);
  const cancel = setup();
  const pendingC = cancel.controller.press();
  await tick();
  cancel.controller.cancel();
  cancel.recognized.resolve('late');
  await pendingC;
  assert.deepEqual(cancel.results, []);
});
test('double press starts one request; empty result and native failures stay errors', async () => {
  for (const value of ['', ' '.repeat(5)]) {
    const s = setup();
    const pending = s.controller.press();
    await tick();
    await s.controller.press();
    assert.equal(s.calls.filter((c) => c[0] === 'start').length, 1);
    s.recognized.resolve(value);
    await pending;
    assert.deepEqual(s.results, []);
    assert.deepEqual(s.errors, ['NO_SPEECH']);
  }
  const s = setup();
  const pending = s.controller.press();
  await tick();
  s.recognized.reject({ code: 'NETWORK' });
  await pending;
  assert.deepEqual(s.errors, ['NETWORK']);
  assert.deepEqual(s.results, []);
});
test('complete long API transcription is returned only after release, and remains cancelable', async () => {
  const full = '完整语音'.repeat(25000);
  const s = setup();
  const pending = s.controller.press();
  await tick();
  s.time(2000);
  s.controller.release();
  assert.deepEqual(
    s.calls.map((c) => c[0]),
    ['start', 'stop'],
  );
  assert.deepEqual(s.results, []);
  s.recognized.resolve(full);
  await pending;
  assert.deepEqual(s.results, [full]);
  const late = setup();
  const waiting = late.controller.press();
  await tick();
  late.time(2000);
  late.controller.release();
  late.controller.cancel();
  late.recognized.resolve(full);
  await waiting;
  assert.deepEqual(late.results, []);
});
test('different mounted controllers never share an operation ID', async () => {
  const a = setup(),
    b = setup();
  const first = a.controller.press(),
    second = b.controller.press();
  await tick();
  assert.notEqual(a.calls[0][1], b.calls[0][1]);
  a.controller.cancel();
  b.controller.cancel();
  a.recognized.resolve('old');
  b.recognized.resolve('other');
  await Promise.all([first, second]);
  assert.deepEqual(a.results, []);
  assert.deepEqual(b.results, []);
});
