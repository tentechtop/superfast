const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const babel = require('@babel/core');
const lifecycle = require(
  process.env.SUPERFAST_ACCOUNT_LIFECYCLE_MODULE ||
    '../.build/shared/wallet-ui/src/accountReviewLifecycle.js',
);
const { defaultAuthorizationLimits } = require(
  process.env.SUPERFAST_AUTHORIZATION_MODULE || '../.build/shared/wallet-ui/src/authorization.js',
);
// Exactly one existing public declaration exercises this new lifecycle consumer.
// This suite does not replay the older codec, declaration, or cryptographic suites.
const statement = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-wire-v0.1.json', 'utf8'),
).statements.find((entry) => entry.id === 'wide-transfer');
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));
function input(validForMs = 500) {
  const fields = statement.fields;
  return {
    unsignedBytes: bytes(statement.rawHex),
    expectation: {
      networkID: bytes(fields.networkIDHex),
      chainIDLE: bytes(fields.chainIDLEHex),
      genesisHash: bytes(fields.genesisHashHex),
      rulesDigest: bytes(fields.rulesDigestHex),
      sender: bytes(fields.senderHex),
      generation: fields.generation,
      nonce: fields.nonce,
    },
    sourceID: Uint8Array.from({ length: 32 }, (_, index) => index),
    revision: 1,
    validForMs,
  };
}
function ports(settings = {}) {
  const state = {
    time: 1000.125,
    appState: 'active',
    available: true,
    clockAction: null,
    stateAction: null,
    subscribeAction: null,
    removeAction: null,
    removed: [],
    subscribed: [],
    ...settings,
  };
  const listeners = new Map();
  const runtime = {
    readNativeNow() {
      if (state.clockAction) return state.clockAction();
      return state.time;
    },
    available() {
      return state.available;
    },
    readState() {
      if (state.stateAction) return state.stateAction();
      return state.appState;
    },
    subscribe(event, listener) {
      state.subscribed.push(event);
      if (state.subscribeAction) state.subscribeAction(event, listener);
      listeners.set(event, listener);
      return {
        remove() {
          state.removed.push(event);
          if (state.removeAction) state.removeAction(event);
          // Retain the callback so tests can deliver events queued before removal.
        },
      };
    },
    supportsInteractionFocus: true,
  };
  return {
    runtime,
    state,
    listeners,
    emit(event, value) {
      if (event === 'change') state.appState = value;
      listeners.get(event)?.(value);
    },
    make(limits = defaultAuthorizationLimits()) {
      return lifecycle.createAccountDeclarationLifecycleController(limits, runtime);
    },
  };
}
function error(action, expected, module = lifecycle) {
  const accepted = Array.isArray(expected) ? expected : [expected];
  assert.throws(action, (failure) => {
    assert.ok(failure instanceof module.NativeAccountReviewError);
    assert.ok(accepted.includes(failure.code), `unexpected code ${failure.code}`);
    assert.equal(failure.name, 'NativeAccountReviewError');
    assert.equal(failure.message, failure.code);
    assert.ok(!failure.message.includes('PRIVATE_NATIVE_TEXT'));
    return true;
  });
}
const staleCodes = ['DECL_AUTH_INVALID_REVIEW', 'DECL_REVIEW_INVALIDATED', 'REVIEW_INVALIDATED'];
function dead(controller, handle) {
  error(() => controller.inspect(handle), staleCodes);
}
function healthy(controller) {
  const handle = controller.review(input());
  const snapshot = controller.inspect(handle);
  assert.equal(snapshot.signing, 'unavailable');
  assert.equal(snapshot.trust, 'unverified_declaration');
  assert.equal(snapshot.simulation, 'not_provided');
  return handle;
}

test('native lifecycle API is frozen, opaque, and has no caller foreground or signing methods', () => {
  const h = ports();
  const controller = h.make();
  assert.ok(Object.isFrozen(controller));
  assert.deepEqual(Reflect.ownKeys(controller).sort(), [
    'dispose',
    'inspect',
    'invalidate',
    'review',
  ]);
  const handle = healthy(controller);
  assert.ok(Object.isFrozen(handle));
  assert.deepEqual(Reflect.ownKeys(handle), []);
  for (const name of [
    'setForeground',
    'confirm',
    'consume',
    'Sign',
    'sign',
    'submit',
    'session',
    'permit',
  ])
    assert.equal(controller[name], undefined);
  assert.deepEqual(h.state.subscribed, ['change', 'blur', 'focus']);
});

test('TTL is derived in native clock coordinates and remains valid only before exact expiry', () => {
  const h = ports();
  const controller = h.make();
  const handle = controller.review(input(500));
  assert.equal(controller.inspect(handle).expiresAtMs, 1500);
  h.state.time = 1499.999;
  assert.equal(controller.inspect(handle).expiresAtMs, 1500);
  h.state.time = 1500;
  error(() => controller.inspect(handle), ['DECL_AUTH_EXPIRED', 'REVIEW_INVALIDATED']);
  h.state.time = 1500.1;
  dead(controller, handle);
  healthy(controller);
});

test('invalid TTL replacements revoke the old handle and preserve exact local cap', async (t) => {
  for (const value of [0, -1, 1.5, NaN, Infinity, 120001, Number.MAX_SAFE_INTEGER, '500', null])
    await t.test(String(value), () => {
      const h = ports();
      const controller = h.make();
      const old = healthy(controller);
      error(() => controller.review(input(value)), 'TTL');
      dead(controller, old);
    });
  const h = ports();
  const controller = h.make({ ...defaultAuthorizationLimits(), maxReviewAgeMs: 700 });
  assert.equal(controller.inspect(controller.review(input(700))).expiresAtMs, 1700);
  error(() => controller.review(input(701)), 'TTL');
});

test('caller absolute expiry, getters, inherited fields, symbols, and extra input are rejected', async (t) => {
  const cases = {
    absoluteExpiry() {
      const out = input();
      delete out.validForMs;
      out.expiresAtMs = 1500;
      return out;
    },
    bothExpiry() {
      return { ...input(), expiresAtMs: 1500 };
    },
    extra() {
      return { ...input(), trusted: true };
    },
    symbol() {
      return { ...input(), [Symbol('PRIVATE_NATIVE_TEXT')]: 1 };
    },
    inherited() {
      return Object.create(input());
    },
    getter() {
      const out = input();
      Object.defineProperty(out, 'validForMs', {
        enumerable: true,
        get() {
          assert.fail('accessor must not execute');
        },
      });
      return out;
    },
    hidden() {
      const out = input();
      Object.defineProperty(out, 'revision', { value: 1, enumerable: false });
      return out;
    },
  };
  for (const [name, create] of Object.entries(cases))
    await t.test(name, () => {
      const h = ports();
      const controller = h.make();
      const old = healthy(controller);
      error(() => controller.review(create()), 'HOST_INPUT');
      dead(controller, old);
    });
  const h = ports();
  const controller = h.make();
  healthy(controller);
  assert.equal(
    controller.inspect(controller.review(Object.assign(Object.create(null), input()))).revision,
    1,
  );
});

test('malformed replacement raw and expectation leave no old or partially prepared review', () => {
  const h = ports();
  const controller = h.make();
  let old = healthy(controller);
  const malformed = input();
  malformed.unsignedBytes[0] ^= 1;
  error(() => controller.review(malformed), 'DECL_RAW_DOMAIN');
  dead(controller, old);
  old = healthy(controller);
  const mismatch = input();
  mismatch.expectation.sender[0] ^= 1;
  error(() => controller.review(mismatch), 'DECL_SCOPE_MISMATCH');
  dead(controller, old);
  healthy(controller);
});

test('sub-millisecond raw clock rollback permanently closes review even after recovery', () => {
  const h = ports({ time: 1000.9 });
  const controller = h.make();
  const old = healthy(controller);
  h.state.time = 1000.8; // floor remains 1000; raw fractional ordering must still reject.
  error(() => controller.inspect(old), 'CLOCK_INVALID');
  h.state.time = 2000;
  error(() => controller.review(input()), 'CLOCK_INVALID');
  h.emit('change', 'active');
  error(() => controller.inspect(old), 'CLOCK_INVALID');
});

test('invalid native clock readings and exceptions are latched without leaking native text', async (t) => {
  for (const value of [-0.1, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, '1000', null])
    await t.test(String(value), () => {
      const h = ports();
      const controller = h.make();
      const old = healthy(controller);
      h.state.time = value;
      error(() => controller.inspect(old), 'CLOCK_INVALID');
      h.state.time = 2000;
      error(() => controller.review(input()), 'CLOCK_INVALID');
    });
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.state.clockAction = () => {
    throw new Error('PRIVATE_NATIVE_TEXT');
  };
  error(() => controller.inspect(old), 'CLOCK_INVALID');
});

test('expiry addition overflow is rejected before exposing a handle', () => {
  const h = ports({ time: Number.MAX_SAFE_INTEGER - 1 });
  const controller = h.make();
  error(() => controller.review(input(500)), ['TTL', 'CLOCK_INVALID']);
});

test('known non-active current states block review and never restore old handles', async (t) => {
  for (const value of ['background', 'inactive', 'unknown', 'extension', null])
    await t.test(String(value), () => {
      const h = ports();
      const controller = h.make();
      const old = healthy(controller);
      h.emit('change', value);
      error(() => controller.review(input()), 'DECL_AUTH_NOT_FOREGROUND');
      h.emit('change', 'active');
      healthy(controller);
      dead(controller, old);
    });
});

test('unknown lifecycle values fail closed and cannot be repaired by active events', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.emit('change', 'PRIVATE_NATIVE_TEXT');
  error(() => controller.inspect(old), 'LIFECYCLE_FAILURE');
  h.emit('change', 'active');
  error(() => controller.review(input()), 'LIFECYCLE_FAILURE');
});

test('Android blur revokes interaction, focus permits only a new review', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.emit('blur');
  error(() => controller.review(input()), 'DECL_AUTH_NOT_FOREGROUND');
  h.emit('focus');
  dead(controller, old);
  healthy(controller);
  h.emit('change', 'background');
  h.emit('focus');
  error(() => controller.review(input()), 'DECL_AUTH_NOT_FOREGROUND');
});

test('Android active before focus remains blocked until a real focus event', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.emit('blur');
  h.emit('change', 'background');
  h.emit('change', 'active');
  error(() => controller.review(input()), 'DECL_AUTH_NOT_FOREGROUND');
  h.emit('focus');
  dead(controller, old);
  healthy(controller);
});

test('non-Android runtime does not subscribe to interaction focus ports', () => {
  const h = ports();
  h.runtime.supportsInteractionFocus = false;
  const controller = h.make();
  assert.deepEqual(h.state.subscribed, ['change']);
  healthy(controller);
  controller.dispose();
  assert.deepEqual(h.state.removed, ['change']);
});

test('unavailable lifecycle and initial clock fail before a usable controller exists', () => {
  const unavailable = ports({ available: false });
  error(() => unavailable.make(), 'LIFECYCLE_UNAVAILABLE');
  assert.deepEqual(unavailable.state.subscribed, []);
  const invalidClock = ports({ time: NaN });
  error(() => invalidClock.make(), 'CLOCK_INVALID');
  assert.deepEqual(invalidClock.state.subscribed, []);
});

test('partial subscribe failure attempts to remove every prior acquired listener', async (t) => {
  for (const failureEvent of ['blur', 'focus'])
    await t.test(failureEvent, () => {
      const h = ports({
        subscribeAction(event) {
          if (event === failureEvent) throw new Error('PRIVATE_NATIVE_TEXT');
        },
        removeAction() {
          throw new Error('PRIVATE_NATIVE_TEXT');
        },
      });
      error(() => h.make(), 'LIFECYCLE_FAILURE');
      assert.deepEqual(h.state.removed, failureEvent === 'blur' ? ['change'] : ['change', 'blur']);
    });
});

test('initial current-state read failure removes all acquired listeners', () => {
  const h = ports({
    stateAction() {
      throw new Error('PRIVATE_NATIVE_TEXT');
    },
  });
  error(() => h.make(), 'LIFECYCLE_FAILURE');
  assert.deepEqual(h.state.removed, ['change', 'blur', 'focus']);
});

test('remove getter failure includes the current handle in attempted initialization cleanup', () => {
  const h = ports();
  let getterCalls = 0;
  const ordinarySubscribe = h.runtime.subscribe;
  h.runtime.subscribe = (event, listener) => {
    if (event !== 'blur') return ordinarySubscribe(event, listener);
    return Object.defineProperty({}, 'remove', {
      get() {
        getterCalls++;
        throw new Error('PRIVATE_NATIVE_TEXT');
      },
    });
  };
  error(() => h.make(), 'LIFECYCLE_FAILURE');
  assert.deepEqual(h.state.removed, ['change']);
  assert.ok(
    getterCalls >= 2,
    'current handle cleanup must be attempted after initial getter failure',
  );
});

test('runtime failures cannot inject externally created or previously returned mutable error codes', () => {
  let prior;
  try {
    ports({ available: false }).make();
  } catch (failure) {
    prior = failure;
  }
  assert.ok(prior instanceof lifecycle.NativeAccountReviewError);
  prior.code = 'PRIVATE_NATIVE_TEXT';
  for (const failure of [new lifecycle.NativeAccountReviewError('DISPOSED'), prior]) {
    const h = ports();
    h.runtime.available = () => {
      throw failure;
    };
    error(() => h.make(), 'LIFECYCLE_FAILURE');
    const subscribing = ports({
      subscribeAction() {
        throw failure;
      },
    });
    error(() => subscribing.make(), 'LIFECYCLE_FAILURE');
  }
});

test('a mutated internally returned error cannot leak its writable code or message through initialization', () => {
  const controller = ports().make();
  let prior;
  try {
    controller.review(input(0));
  } catch (failure) {
    prior = failure;
  }
  assert.ok(prior instanceof lifecycle.NativeAccountReviewError);
  prior.code = 'PRIVATE_NATIVE_TEXT';
  prior.message = 'PRIVATE_NATIVE_TEXT';
  const h = ports({
    subscribeAction() {
      throw prior;
    },
  });
  error(() => h.make(), ['TTL', 'LIFECYCLE_FAILURE']);
  assert.deepEqual(h.state.removed, []);
});

test('lifecycle read failures after initialization permanently close and remove the controller', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.state.stateAction = () => {
    throw new Error('PRIVATE_NATIVE_TEXT');
  };
  h.emit('focus');
  error(() => controller.inspect(old), 'LIFECYCLE_FAILURE');
  h.state.stateAction = null;
  h.emit('change', 'active');
  error(() => controller.review(input()), 'LIFECYCLE_FAILURE');
  assert.deepEqual(h.state.removed, ['change', 'blur', 'focus']);
});

test('dispose invalidates first, removes all listeners despite exceptions, and cannot be revived', () => {
  const h = ports({
    removeAction() {
      throw new Error('PRIVATE_NATIVE_TEXT');
    },
  });
  const controller = h.make();
  const old = healthy(controller);
  controller.dispose();
  assert.deepEqual(h.state.removed, ['change', 'blur', 'focus']);
  for (const [event, value] of [
    ['change', 'background'],
    ['blur'],
    ['change', 'active'],
    ['focus'],
  ])
    h.emit(event, value);
  error(() => controller.inspect(old), 'DISPOSED');
  error(() => controller.review(input()), 'DISPOSED');
  error(() => controller.invalidate('reset'), 'DISPOSED');
  controller.dispose();
  assert.deepEqual(h.state.removed, ['change', 'blur', 'focus']);
});

test('invalid limits own descriptor shape cannot obtain lifecycle resources', async (t) => {
  for (const [name, prepare] of [
    ['extra', () => ({ ...defaultAuthorizationLimits(), unexpected: 1 })],
    ['inherit', () => Object.create(defaultAuthorizationLimits())],
    [
      'getter',
      () => {
        const out = defaultAuthorizationLimits();
        Object.defineProperty(out, 'maxReviewAgeMs', {
          enumerable: true,
          get() {
            assert.fail('limits getter executed');
          },
        });
        return out;
      },
    ],
  ])
    await t.test(name, () => {
      const h = ports();
      error(() => h.make(prepare()), 'HOST_LIMITS');
      assert.deepEqual(h.state.subscribed, []);
    });
});

test('lifecycle event reentry from input descriptors invalidates the outer preparation', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  let entered = false;
  const candidate = new Proxy(input(), {
    getOwnPropertyDescriptor(target, name) {
      if (!entered) {
        entered = true;
        h.emit('change', 'background');
        h.emit('change', 'active');
      }
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
  });
  error(() => controller.review(candidate), ['REVIEW_INVALIDATED', 'REENTRANT']);
  dead(controller, old);
  healthy(controller);
});

test('inner review reentry cannot issue either nested or outer handles when its error is caught', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  let entered = false;
  const candidate = new Proxy(input(), {
    getOwnPropertyDescriptor(target, name) {
      if (!entered) {
        entered = true;
        error(() => controller.review(input()), 'REENTRANT');
      }
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
  });
  error(() => controller.review(candidate), ['REVIEW_INVALIDATED', 'REENTRANT']);
  dead(controller, old);
  healthy(controller);
});

test('clock callback lifecycle reentry invalidates the in-flight inspect and old handle', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  h.state.clockAction = () => {
    h.state.clockAction = null;
    h.state.time = 1000.2;
    h.emit('blur');
    h.emit('focus');
    return 1000.2;
  };
  error(() => controller.inspect(old), ['REVIEW_INVALIDATED', 'REENTRANT']);
  dead(controller, old);
  healthy(controller);
});

test('dispose reentry during input descriptor evaluation prevents outer completion', () => {
  const h = ports();
  const controller = h.make();
  const old = healthy(controller);
  const candidate = new Proxy(input(), {
    ownKeys(target) {
      controller.dispose();
      return Reflect.ownKeys(target);
    },
  });
  error(() => controller.review(candidate), ['DISPOSED', 'REVIEW_INVALIDATED']);
  error(() => controller.inspect(old), 'DISPOSED');
});

function nativeFactory(settings = {}) {
  const h = ports(settings);
  const appState = {
    get isAvailable() {
      return h.state.available;
    },
    get currentState() {
      return h.runtime.readState();
    },
    addEventListener(event, listener) {
      return h.runtime.subscribe(event, listener);
    },
  };
  const modulePath = path.resolve(
    process.env.SUPERFAST_ACCOUNT_NATIVE_MODULE || 'packages/wallet-ui/src/accountReviewNative.ts',
  );
  const transformed = /\.[cm]?js$/.test(modulePath)
    ? fs.readFileSync(modulePath, 'utf8')
    : babel.transformFileSync(modulePath, {
        babelrc: false,
        configFile: false,
        presets: ['module:@react-native/babel-preset'],
      }).code;
  const nativeModule = { exports: {} };
  const sandbox = {
    module: nativeModule,
    exports: nativeModule.exports,
    require(name) {
      if (name === 'react-native')
        return { AppState: appState, Platform: { OS: settings.platform || 'android' } };
      if (name === './accountReviewLifecycle') return lifecycle;
      throw new Error(`unexpected native adapter import ${name}`);
    },
    nativePerformanceNow: settings.missingHook ? undefined : () => h.runtime.readNativeNow(),
    Date: class {
      static now() {
        assert.fail('Date.now fallback must not execute');
      }
    },
    performance: {
      now() {
        assert.fail('performance.now fallback must not execute');
      },
    },
  };
  vm.runInNewContext(transformed, sandbox, { filename: modulePath });
  return { ...h, native: nativeModule.exports, sandbox };
}

test('fixed RN factory uses captured native hook and captured real lifecycle ports', () => {
  const h = nativeFactory();
  const controller = h.native.createNativeAccountDeclarationReviewController(
    defaultAuthorizationLimits(),
  );
  healthy(controller);
  h.sandbox.nativePerformanceNow = () => {
    throw new Error('replacement hook must not execute');
  };
  healthy(controller);
  const old = healthy(controller);
  h.emit('blur');
  error(() => controller.review(input()), 'DECL_AUTH_NOT_FOREGROUND');
  h.emit('focus');
  dead(controller, old);
  healthy(controller);
});

test('fixed RN factory refuses caller ports or foreground switches as extra arguments', () => {
  const h = nativeFactory();
  error(
    () =>
      h.native.createNativeAccountDeclarationReviewController(
        defaultAuthorizationLimits(),
        h.runtime,
      ),
    'HOST_INPUT',
  );
  error(
    () =>
      h.native.createNativeAccountDeclarationReviewController(defaultAuthorizationLimits(), true),
    'HOST_INPUT',
  );
  assert.deepEqual(h.state.subscribed, []);
});

test('missing native hook fails without Date.now or performance.now fallback', () => {
  const h = nativeFactory({ missingHook: true });
  error(
    () => h.native.createNativeAccountDeclarationReviewController(defaultAuthorizationLimits()),
    'CLOCK_UNAVAILABLE',
  );
  assert.deepEqual(h.state.subscribed, []);
});

test('native hook accessor failure stays fixed and cannot fall back to wall time', () => {
  const h = nativeFactory();
  Object.defineProperty(h.sandbox, 'nativePerformanceNow', {
    get() {
      throw new Error('PRIVATE_NATIVE_TEXT');
    },
  });
  error(
    () => h.native.createNativeAccountDeclarationReviewController(defaultAuthorizationLimits()),
    'CLOCK_UNAVAILABLE',
  );
  assert.deepEqual(h.state.subscribed, []);
});

test('fixed RN factory requires AppState availability and does not treat unknown initial state as active', () => {
  const unavailable = nativeFactory({ available: false });
  error(
    () =>
      unavailable.native.createNativeAccountDeclarationReviewController(
        defaultAuthorizationLimits(),
      ),
    'LIFECYCLE_UNAVAILABLE',
  );
  const inactive = nativeFactory({ appState: null });
  const controller = inactive.native.createNativeAccountDeclarationReviewController(
    defaultAuthorizationLimits(),
  );
  error(() => controller.review(input()), ['DECL_AUTH_NOT_FOREGROUND', 'LIFECYCLE_FAILURE']);
});

test('fixed RN factory on iOS omits Android-only blur and focus subscriptions', () => {
  const h = nativeFactory({ platform: 'ios' });
  const controller = h.native.createNativeAccountDeclarationReviewController(
    defaultAuthorizationLimits(),
  );
  healthy(controller);
  assert.deepEqual(h.state.subscribed, ['change']);
  controller.dispose();
});
