const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
const { test } = require('node:test');
const modulePath = path.resolve(
  process.env.SUPERFAST_ACCOUNT_PROJECTION_REVIEW_MODULE ||
    '.build/shared/wallet-ui/src/accountProjectionReview.js',
);
const review = require(modulePath);
const facts = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-plan-v0.1.json', 'utf8'),
);
const clone = (v) => JSON.parse(JSON.stringify(v));
const bytes = (v) => Uint8Array.from(Buffer.from(v, 'hex'));
const seed = facts.cases.find((v) => v.id === 'transfer-new-recipient');
const limits = () => ({
  maxUnsignedBytes: 65536,
  maxEvidenceBytes: 65536,
  maxAccountContextBytes: 1024,
  maxReviewAgeMs: 120000,
});
function input(entry = seed) {
  const e = clone(entry);
  return {
    unsignedBytes: bytes(e.rawHex),
    given: { scope: e.scope, sender: e.sender, recipient: e.recipient },
    parameters: e.parameters,
    sourceID: Uint8Array.from({ length: 32 }, (_, i) => 255 - i),
    revision: 3,
    validForMs: 500,
  };
}
function ports() {
  const h = {
    time: 1000.125,
    state: 'active',
    clockAction: null,
    listeners: new Map(),
    removed: [],
  };
  h.runtime = {
    readNativeNow: () => (h.clockAction ? h.clockAction() : h.time),
    available: () => true,
    readState: () => h.state,
    supportsInteractionFocus: true,
    subscribe(event, listener) {
      h.listeners.set(event, listener);
      return {
        remove() {
          h.removed.push(event);
        },
      };
    },
  };
  h.emit = (event, value) => {
    if (event === 'change') h.state = value;
    h.listeners.get(event)?.(value);
  };
  h.make = (givenLimits = limits()) =>
    review.createAccountProjectionReviewController(givenLimits, h.runtime);
  return h;
}
function error(action, expected, mod = review) {
  const codes = Array.isArray(expected) ? expected : [expected];
  assert.throws(action, (e) => {
    assert.ok(e instanceof mod.AccountProjectionReviewError);
    assert.ok(codes.includes(e.code), `unexpected ${e.code}`);
    assert.equal(e.name, 'AccountProjectionReviewError');
    assert.equal(e.message, e.code);
    return true;
  });
}
const stale = [
  'REVIEW_INVALIDATED',
  'NATIVE_DECL_AUTH_INVALID_REVIEW',
  'NATIVE_DECL_REVIEW_INVALIDATED',
];
const dead = (c, handle) => error(() => c.inspect(handle), stale);
function healthy(c, entry = seed) {
  const handle = c.review(input(entry));
  assert.equal(c.inspect(handle).signing, 'unavailable');
  return handle;
}
function decimalLE(hex) {
  return BigInt('0x' + Buffer.from(hex, 'hex').reverse().toString('hex')).toString();
}
function details(raw) {
  const b = Buffer.from(raw);
  return {
    version: b.readUInt16LE(8),
    kind: b[12],
    networkIDHex: b.subarray(13, 45).toString('hex'),
    chainIDLEHex: b.subarray(45, 77).toString('hex'),
    genesisHashHex: b.subarray(77, 109).toString('hex'),
    rulesDigestHex: b.subarray(109, 141).toString('hex'),
    senderHex: b.subarray(141, 161).toString('hex'),
    generation: b.readBigUInt64LE(161).toString(),
    nonce: b.readBigUInt64LE(169).toString(),
    validFromHeight: b.readBigUInt64LE(177).toString(),
    validThroughHeight: b.readBigUInt64LE(185).toString(),
    maxFeeUnits: decimalLE(b.subarray(193, 225).toString('hex')),
    resourceLimit: b.readBigUInt64LE(225).toString(),
    maxUnitFeeUnits: decimalLE(b.subarray(233, 265).toString('hex')),
    recipientHex: b.subarray(265, 285).toString('hex'),
    amountUnits: b[12] === 0 ? decimalLE(b.subarray(285, 317).toString('hex')) : null,
    amountMode: b[12] === 0 ? 'declared' : 'all_releasable',
  };
}
function u64(value) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(value));
  return b;
}
function projection592(p) {
  const out = [];
  for (const name of ['networkIDHex', 'chainIDLEHex', 'genesisHashHex', 'rulesDigestHex'])
    out.push(Buffer.from(p.scope[name], 'hex'));
  out.push(u64(p.scope.height), Buffer.from(p.parameters.minimumBalanceLEHex, 'hex'));
  for (const name of ['maxValidSpan', 'maxTxUnits', 'transferUnits', 'closeUnits'])
    out.push(u64(p.parameters[name]));
  out.push(Buffer.from(p.parameters.unitPriceLEHex, 'hex'));
  for (const name of ['senderBefore', 'senderAfter', 'recipientBefore', 'recipientAfter']) {
    const a = p[name];
    out.push(
      Buffer.from(a.addressHex, 'hex'),
      Buffer.from([a.category, a.presence]),
      Buffer.from(a.balanceLEHex, 'hex'),
      u64(a.nextNonce),
      u64(a.generation),
    );
  }
  const classes = { nonexistent: 0, active: 1, closed: 2, insufficient: 3 };
  out.push(
    Buffer.from(
      ['senderClassBefore', 'senderClassAfter', 'recipientClassBefore', 'recipientClassAfter'].map(
        (n) => classes[p[n]],
      ),
    ),
    u64(p.unitsCharged),
    Buffer.from(p.feeDebitLEHex, 'hex'),
    Buffer.from(p.transferredLEHex, 'hex'),
    Buffer.alloc(4),
  );
  const encoded = Buffer.concat(out);
  assert.equal(encoded.length, 592);
  return encoded;
}
function carrier(domain, value, p, includeProjection = true) {
  const prefix = Buffer.alloc(14);
  prefix.write(domain, 0, 8, 'ascii');
  prefix.writeUInt16LE(1, 8);
  prefix.writeUInt32LE(value.unsignedBytes.length, 10);
  return Buffer.concat([
    prefix,
    value.unsignedBytes,
    value.sourceID,
    ...(includeProjection ? [projection592(p)] : []),
  ]);
}
function frozen(value) {
  if (value && typeof value === 'object') {
    assert.ok(Object.isFrozen(value));
    assert.equal(Object.getPrototypeOf(value), Object.prototype);
    for (const v of Object.values(value)) frozen(v);
  }
}
function newError(entry) {
  if (entry.id === 'order-parameters-before-raw') return 'RAW_TRUNCATED';
  return entry.expected.errorCode.startsWith('RAW_')
    ? entry.expected.errorCode
    : 'PLAN_' + entry.expected.errorCode;
}
test('new composition checks all 75 facts: 16 complete projections/details/carriers and 59 refusals', async (t) => {
  assert.equal(facts.cases.length, 75);
  assert.equal(facts.cases.filter((e) => e.expected.ok).length, 16);
  for (const e of facts.cases)
    await t.test(e.id, () => {
      const h = ports(),
        c = h.make(),
        value = input(e),
        before = clone(value.given);
      if (!e.expected.ok) {
        error(() => c.review(value), newError(e));
        c.dispose();
        return;
      }
      const snapshot = c.inspect(c.review(value));
      assert.deepEqual(snapshot.projection, e.expected.projection);
      assert.deepEqual(snapshot.details, details(value.unsignedBytes));
      for (const [name, domain] of [
        ['displayBindingBytes', 'SFPVIEW1'],
        ['accountBindingBytes', 'SFPACCT1'],
        ['calculationBindingBytes', 'SFPCALC1'],
      ]) {
        assert.deepEqual(
          Buffer.from(snapshot[name]),
          carrier(domain, value, e.expected.projection),
        );
        assert.equal(snapshot[name].length, e.rawHex.length / 2 + 638);
      }
      assert.deepEqual(
        Buffer.from(snapshot.simulationBindingBytes),
        carrier('SFDNSIM1', value, null, false),
      );
      assert.deepEqual(Array.from(snapshot.unsignedBytes), Array.from(value.unsignedBytes));
      assert.deepEqual(Array.from(snapshot.sourceID), Array.from(value.sourceID));
      assert.equal(snapshot.revision, 3);
      assert.equal(snapshot.expiresAtMs, 1500);
      assert.equal(snapshot.trust, 'unverified_given_state');
      assert.equal(snapshot.simulation, 'not_provided');
      assert.equal(snapshot.signing, 'unavailable');
      assert.deepEqual(
        Object.keys(snapshot).sort(),
        [
          'unsignedBytes',
          'sourceID',
          'revision',
          'expiresAtMs',
          'details',
          'projection',
          'displayBindingBytes',
          'accountBindingBytes',
          'calculationBindingBytes',
          'simulationBindingBytes',
          'trust',
          'simulation',
          'signing',
        ].sort(),
      );
      frozen(snapshot.projection);
      frozen(snapshot.details);
      assert.deepEqual(value.given, before);
      c.dispose();
    });
});
test('frozen four-method controller and opaque handles provide no foreground/funds capabilities', () => {
  const c = ports().make();
  assert.ok(Object.isFrozen(c));
  assert.deepEqual(Reflect.ownKeys(c).sort(), ['dispose', 'inspect', 'invalidate', 'review']);
  const handle = healthy(c);
  assert.ok(Object.isFrozen(handle));
  assert.deepEqual(Reflect.ownKeys(handle), []);
  for (const n of [
    'setForeground',
    'confirm',
    'consume',
    'Sign',
    'sign',
    'submit',
    'permit',
    'session',
  ])
    assert.equal(c[n], undefined);
  c.dispose();
});
test('every inspect owns all array copies and frozen projection has no caller aliases', () => {
  const c = ports().make(),
    v = input(),
    handle = c.review(v),
    first = c.inspect(handle),
    second = c.inspect(handle);
  for (const n of [
    'unsignedBytes',
    'sourceID',
    'displayBindingBytes',
    'accountBindingBytes',
    'calculationBindingBytes',
    'simulationBindingBytes',
  ]) {
    assert.notEqual(first[n], second[n]);
    first[n].fill(0);
  }
  v.unsignedBytes.fill(0);
  v.sourceID.fill(0);
  v.given.sender.balanceLEHex = 'ff'.repeat(32);
  v.parameters.transferUnits = '4';
  assert.deepEqual(c.inspect(handle).projection, seed.expected.projection);
  assert.deepEqual(Array.from(c.inspect(handle).unsignedBytes), Array.from(second.unsignedBytes));
  frozen(second.projection);
  c.dispose();
});

test('valid height, parameters, balances, permanent sequences and source changes alter complete bindings', async (t) => {
  const baselineController = ports().make();
  const baseline = baselineController.inspect(baselineController.review(input()));
  baselineController.dispose();
  const amountHex = (value) => {
    const b = Buffer.alloc(32);
    b.writeBigUInt64LE(BigInt(value));
    return b.toString('hex');
  };
  for (const mode of [
    'height',
    'unit-price',
    'sender-balance',
    'recipient-balance',
    'nonce',
    'generation',
    'source',
  ])
    await t.test(mode, () => {
      const c = ports().make();
      const v = input();
      const expected = clone(seed.expected.projection);
      if (mode === 'height') v.given.scope.height = expected.scope.height = '101';
      if (mode === 'unit-price') {
        v.parameters.unitPriceLEHex = expected.parameters.unitPriceLEHex = amountHex(3);
        expected.feeDebitLEHex = amountHex(9);
        expected.senderAfter.balanceLEHex = amountHex(791);
      }
      if (mode === 'sender-balance') {
        v.given.sender.balanceLEHex = expected.senderBefore.balanceLEHex = amountHex(1001);
        expected.senderAfter.balanceLEHex = amountHex(795);
      }
      if (mode === 'recipient-balance') {
        v.given.recipient.presence = expected.recipientBefore.presence = 1;
        v.given.recipient.balanceLEHex = expected.recipientBefore.balanceLEHex = amountHex(100);
        expected.recipientAfter.balanceLEHex = amountHex(300);
        expected.recipientClassBefore = 'active';
      }
      if (mode === 'nonce') {
        Buffer.from(v.unsignedBytes.buffer).writeBigUInt64LE(8n, 169);
        v.given.sender.nextNonce = expected.senderBefore.nextNonce = '8';
        expected.senderAfter.nextNonce = '9';
      }
      if (mode === 'generation') {
        Buffer.from(v.unsignedBytes.buffer).writeBigUInt64LE(3n, 161);
        v.given.sender.generation = expected.senderBefore.generation = '3';
        expected.senderAfter.generation = '3';
      }
      if (mode === 'source') v.sourceID[0] ^= 1;
      expected.rawHex = Buffer.from(v.unsignedBytes).toString('hex');
      const got = c.inspect(c.review(v));
      assert.deepEqual(got.projection, expected);
      for (const [name, domain] of [
        ['displayBindingBytes', 'SFPVIEW1'],
        ['accountBindingBytes', 'SFPACCT1'],
        ['calculationBindingBytes', 'SFPCALC1'],
      ]) {
        assert.deepEqual(Buffer.from(got[name]), carrier(domain, v, expected));
        assert.notDeepEqual(Buffer.from(got[name]), Buffer.from(baseline[name]));
      }
      c.dispose();
    });
});
test('binding budgets reject without truncation and exact transfer/close thresholds succeed', async (t) => {
  for (const field of ['maxEvidenceBytes', 'maxAccountContextBytes'])
    await t.test(field, () => {
      const h = ports(),
        c = h.make({ ...limits(), [field]: 954 });
      error(() => c.review(input()), 'BINDING_LIMIT');
      c.dispose();
    });
  for (const e of [seed, facts.cases.find((e) => e.id === 'close-active-to-new')]) {
    const length = e.rawHex.length / 2 + 638,
      c = ports().make({ ...limits(), maxEvidenceBytes: length, maxAccountContextBytes: length });
    assert.equal(c.inspect(c.review(input(e))).accountBindingBytes.length, length);
    c.dispose();
  }
});
test('malformed replacement input shape/getters/projection/trust/expiry burns old review', async (t) => {
  for (const mode of [
    'extra',
    'getter',
    'symbol',
    'prototype',
    'missing',
    'absolute-expiry',
    'projection',
  ])
    await t.test(mode, () => {
      const c = ports().make(),
        old = healthy(c);
      let v = input();
      if (mode === 'extra') v.trusted = true;
      if (mode === 'getter')
        Object.defineProperty(v, 'validForMs', {
          enumerable: true,
          get() {
            assert.fail('getter invoked');
          },
        });
      if (mode === 'symbol') v[Symbol('private')] = 1;
      if (mode === 'prototype') v = Object.create(v);
      if (mode === 'missing') delete v.given;
      if (mode === 'absolute-expiry') v.expiresAtMs = 1500;
      if (mode === 'projection') v.projection = seed.expected.projection;
      error(() => c.review(v), 'HOST_INPUT');
      dead(c, old);
      c.dispose();
    });
});
test('invalid raw/plan/source/TTL replacement never preserves old computation handle', async (t) => {
  for (const [mode, expected] of [
    ['raw', 'RAW_DOMAIN'],
    ['plan', 'PLAN_SCOPE_MISMATCH'],
    ['source', 'NATIVE_DECL_HOST_SOURCE'],
    ['ttl', 'NATIVE_TTL'],
  ])
    await t.test(mode, () => {
      const c = ports().make(),
        old = healthy(c),
        v = input();
      if (mode === 'raw') v.unsignedBytes[0] ^= 1;
      if (mode === 'plan') v.given.scope.height = '111';
      if (mode === 'source') v.sourceID = new Uint8Array(31);
      if (mode === 'ttl') v.validForMs = 0;
      // Height 111 is a validity failure with scope otherwise unchanged.
      error(() => c.review(v), mode === 'plan' ? 'PLAN_VALIDITY' : expected);
      dead(c, old);
      c.dispose();
    });
});
test('background/blur/focus during preprocessing burns outer and old handles', async (t) => {
  for (const location of ['top', 'given', 'parameters'])
    await t.test(location, () => {
      const h = ports(),
        c = h.make(),
        old = healthy(c),
        v = input();
      let entered = false;
      const proxy = (value) =>
        new Proxy(value, {
          getOwnPropertyDescriptor(target, key) {
            if (!entered) {
              entered = true;
              h.emit('change', 'background');
              h.emit('change', 'active');
              h.emit('blur');
              h.emit('focus');
            }
            return Reflect.getOwnPropertyDescriptor(target, key);
          },
        });
      const wrapped = location === 'top' ? proxy(v) : ((v[location] = proxy(v[location])), v);
      error(() => c.review(wrapped), ['REVIEW_INVALIDATED', 'NATIVE_REVIEW_INVALIDATED']);
      dead(c, old);
      healthy(c);
      c.dispose();
    });
});
test('caught nested review from host trap cannot issue an outer or inner handle', () => {
  const c = ports().make(),
    old = healthy(c);
  let entered = false;
  const v = new Proxy(input(), {
    ownKeys(target) {
      if (!entered) {
        entered = true;
        error(() => c.review(input()), 'REENTRANT');
      }
      return Reflect.ownKeys(target);
    },
  });
  error(() => c.review(v), 'REVIEW_INVALIDATED');
  dead(c, old);
  healthy(c);
  c.dispose();
});
test('clock reentry during final validation invalidates composed state; native rollback is terminal', () => {
  const h = ports(),
    c = h.make(),
    old = healthy(c);
  h.clockAction = () => {
    h.clockAction = null;
    h.time = 1000.2;
    h.emit('blur');
    h.emit('focus');
    return h.time;
  };
  error(() => c.review(input()), ['REVIEW_INVALIDATED', 'NATIVE_REVIEW_INVALIDATED']);
  dead(c, old);
  healthy(c);
  h.time = 1000.19;
  error(() => c.review(input()), 'NATIVE_CLOCK_INVALID');
  h.time = 2000;
  error(() => c.review(input()), 'NATIVE_CLOCK_INVALID');
  c.dispose();
});
test('expiry, cancellation, foreign and forged handles never restore live state', () => {
  const h = ports(),
    c = h.make(),
    other = ports().make(),
    handle = healthy(c);
  dead(other, handle);
  dead(c, Object.freeze({}));
  assert.equal(c.inspect(handle).revision, 3);
  h.time = 1500;
  error(() => c.inspect(handle), ['NATIVE_DECL_AUTH_EXPIRED', 'REVIEW_INVALIDATED']);
  dead(c, handle);
  const next = healthy(c);
  c.invalidate('cancelled');
  dead(c, next);
  healthy(c);
  c.dispose();
  error(() => c.review(input()), 'DISPOSED');
  error(() => c.inspect(handle), 'DISPOSED');
  error(() => c.invalidate('reset'), 'DISPOSED');
  c.dispose();
  other.dispose();
});
function nativeFactory() {
  const h = ports(),
    appState = {
      isAvailable: true,
      get currentState() {
        return h.state;
      },
      addEventListener(event, listener) {
        return h.runtime.subscribe(event, listener);
      },
    };
  const nativePath = path.resolve(
    process.env.SUPERFAST_ACCOUNT_PROJECTION_REVIEW_NATIVE_MODULE ||
      'packages/wallet-ui/src/accountProjectionReviewNative.ts',
  );
  const source = /\.js$/.test(nativePath)
    ? fs.readFileSync(nativePath, 'utf8')
    : babel.transformFileSync(nativePath, {
        babelrc: false,
        configFile: false,
        presets: ['module:@react-native/babel-preset'],
      }).code;
  const mod = { exports: {} },
    sandbox = {
      module: mod,
      exports: mod.exports,
      require(name) {
        if (name === 'react-native') return { AppState: appState, Platform: { OS: 'android' } };
        if (name === './accountProjectionReview') return review;
        throw new Error('unexpected native factory dependency');
      },
      nativePerformanceNow: () => h.time,
    };
  vm.runInNewContext(source, sandbox, { filename: nativePath });
  return { ...h, native: mod.exports, sandbox };
}
test('fixed RN factory supplies captured native ports and refuses caller foreground/clock arguments', () => {
  const h = nativeFactory();
  error(
    () => h.native.createNativeAccountProjectionReviewController(limits(), h.runtime),
    'HOST_INPUT',
  );
  const c = h.native.createNativeAccountProjectionReviewController(limits()),
    old = healthy(c);
  h.sandbox.nativePerformanceNow = () => {
    assert.fail('hook replacement');
  };
  assert.equal(c.inspect(old).revision, 3);
  h.emit('blur');
  dead(c, old);
  h.emit('focus');
  healthy(c);
  c.dispose();
});
