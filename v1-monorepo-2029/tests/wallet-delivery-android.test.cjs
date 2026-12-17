// New RN transport composition only. Scripted NativeModules never prove JNI,
// Android IO, signature validity, trusted receipts, or funds authority.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');

const sourceRoot = path.resolve(__dirname, '../packages/wallet-ui/src');
const source = path.join(sourceRoot, 'deliveryJournalAndroid.ts');
const transformed = new Map();
const fact = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, 'vectors/transactions/account-proof-v0.1.json'), 'utf8'),
).fixtures.find((row) => row.id === 'wide-transfer');
assert(fact, 'reuse the existing public complete signed transfer; no new crypto generation');

function loadModules(rn) {
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    if (!transformed.has(file)) {
      transformed.set(
        file,
        babel.transformFileSync(file, {
          babelrc: false,
          configFile: false,
          presets: ['module:@react-native/babel-preset'],
        }).code,
      );
    }
    const module = { exports: {} };
    cache.set(file, module);
    function requireStub(name) {
      if (name === 'react-native') return rn;
      if (name.startsWith('./')) {
        const target = path.resolve(path.dirname(file), `${name}.ts`);
        assert(target.startsWith(`${sourceRoot}${path.sep}`), 'only shared source imports');
        return load(target);
      }
      if (name.startsWith('@babel/runtime/helpers/')) return require(name);
      throw new Error(`unexpected scoped transport import: ${name}`);
    }
    // Same JS realm preserves plain-object/error semantics while RN is stubbed.
    new Function('require', 'module', 'exports', '__filename', '__dirname', transformed.get(file))(
      requireStub,
      module,
      module.exports,
      file,
      path.dirname(file),
    );
    return module.exports;
  }
  return { android: load(source), shared: load(path.join(sourceRoot, 'deliveryJournal.ts')) };
}

const identity = () => ({
  journalID: '34'.repeat(16),
  taskID: 'PUBLIC_ANDROID_TASK',
  stepID: 'android-step-1',
});
const record = (overrides = {}) => ({
  version: 1,
  revision: 0,
  taskID: 'PUBLIC_ANDROID_TASK',
  stepID: 'android-step-1',
  envelopeHex: fact.envelopeHex,
  txID: fact.candidateTxIDHex,
  status: 'signed_durable',
  attempts: 0,
  stopSending: false,
  receiptProofHex: null,
  receipt: null,
  ...overrides,
});
// Fixed public field order is independently specified, not obtained from root's serializer.
const canonical = (r) =>
  JSON.stringify({
    version: r.version,
    revision: r.revision,
    taskID: r.taskID,
    stepID: r.stepID,
    envelopeHex: r.envelopeHex,
    txID: r.txID,
    status: r.status,
    attempts: r.attempts,
    stopSending: r.stopSending,
    receiptProofHex: r.receiptProofHex,
    receipt: r.receipt,
  });
const empty = () => ({
  present: false,
  revision: null,
  payload: null,
  durable: false,
  errorCode: null,
});
const packet = (r) => ({
  present: true,
  revision: r.revision,
  payload: canonical(r),
  durable: false,
  errorCode: null,
});
const copy = (value) => structuredClone(value);
const idBytes = () => Array(16).fill(0x34);
const asciiBytes = (value) => Array.from(value, (character) => character.charCodeAt(0));
const asciiText = (bytes) => bytes.map((byte) => String.fromCharCode(byte)).join('');
function assertOwnedBytes(value, expected, label) {
  assert(Array.isArray(value), `${label} uses a numeric array`);
  assert(Object.isFrozen(value), `${label} is frozen before the asynchronous call`);
  assert.deepEqual(value, expected, `${label} full bytes`);
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, `${index}`);
    assert(descriptor && 'value' in descriptor, `${label} owns every dense byte`);
    assert.equal(typeof descriptor.value, 'number');
    assert(Number.isInteger(descriptor.value));
  }
}

function harness(given = empty()) {
  let stored = copy(given);
  const events = [];
  const state = { loadReply: null, casReply: null, writes: 0 };
  const native = {
    protocolVersion: 2,
    async loadBytes(id) {
      assert.equal(this, native, 'captured native receiver');
      assertOwnedBytes(id, idBytes(), 'journal ID');
      events.push(['load', id]);
      return state.loadReply ? state.loadReply() : copy(stored);
    },
    async compareAndSwapBytes(id, expected, bytes) {
      assert.equal(this, native, 'captured native receiver');
      assertOwnedBytes(id, idBytes(), 'journal ID');
      const payload = asciiText(bytes);
      assertOwnedBytes(bytes, asciiBytes(payload), 'payload');
      assert(
        bytes.every((byte) => byte >= 0x20 && byte <= 0x7e),
        'complete ASCII payload budget',
      );
      events.push(['cas', id, expected, bytes]);
      if (state.casReply) return state.casReply(id, expected, payload);
      assert.equal(expected, stored.present ? stored.revision : null, 'scripted CAS comparison');
      stored = {
        present: true,
        revision: expected === null ? 0 : expected + 1,
        payload,
        durable: false,
        errorCode: null,
      };
      state.writes++;
      return { ...stored, durable: true };
    },
  };
  const rn = { Platform: { OS: 'android' }, NativeModules: { SuperfastTaskJournal: native } };
  const modules = loadModules(rn);
  return {
    ...modules,
    rn,
    native,
    state,
    events,
    make: (value = identity()) => modules.android.createAndroidDeliveryJournal(value),
    read: () => copy(stored),
    replace: (value) => {
      stored = copy(value);
    },
  };
}

async function refuses(h, promise, code) {
  await assert.rejects(promise, (error) => {
    assert(error instanceof h.shared.DeliveryJournalError);
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.equal(error.cause, undefined);
    return true;
  });
}
function syncRefuses(h, action, code) {
  assert.throws(action, (error) => {
    assert(error instanceof h.shared.DeliveryJournalError);
    assert.equal(error.code, code);
    assert.equal(error.message, code);
    assert.equal(error.cause, undefined);
    return true;
  });
}

test('Android five-field transport composes with strict shared record create/update/reopen', async () => {
  const h = harness();
  const j = h.make();
  assert.equal(await j.load(), null, 'native five-field missing becomes exact four-field missing');
  const initial = record();
  await j.compareAndSwap(null, initial);
  assert.equal(h.read().payload, canonical(initial));
  const next = record({ revision: 1, status: 'broadcast_unknown', attempts: 1 });
  await j.compareAndSwap(0, next);
  const reopened = h.make();
  const actual = await reopened.load();
  assert.deepEqual(actual, next);
  assert(Object.isFrozen(actual));
  assert.equal(h.state.writes, 2);
  assert.deepEqual(
    h.events.filter((row) => row[0] === 'cas').map((row) => row.slice(2)),
    [
      [null, asciiBytes(canonical(initial))],
      [0, asciiBytes(canonical(next))],
    ],
  );
  h.replace(empty());
  initial.taskID = 'MUTATED_PUBLIC_CALLER';
  next.attempts = 999;
  assert.deepEqual(actual, record({ revision: 1, status: 'broadcast_unknown', attempts: 1 }));
});

test('factory resolves trusted RN getters and captures methods/protocol/this once', async () => {
  const h = harness();
  let moduleReads = 0,
    versionReads = 0,
    loadReads = 0,
    casReads = 0;
  const originalLoad = h.native.loadBytes,
    originalCAS = h.native.compareAndSwapBytes;
  Object.defineProperty(h.rn.NativeModules, 'SuperfastTaskJournal', {
    configurable: true,
    get() {
      moduleReads++;
      return h.native;
    },
  });
  Object.defineProperty(h.native, 'protocolVersion', {
    configurable: true,
    get() {
      versionReads++;
      return 2;
    },
  });
  Object.defineProperty(h.native, 'loadBytes', {
    configurable: true,
    get() {
      loadReads++;
      return originalLoad;
    },
  });
  Object.defineProperty(h.native, 'compareAndSwapBytes', {
    configurable: true,
    get() {
      casReads++;
      return originalCAS;
    },
  });
  const j = h.make();
  assert.deepEqual([moduleReads, versionReads, loadReads, casReads], [1, 1, 1, 1]);
  for (const key of ['protocolVersion', 'loadBytes', 'compareAndSwapBytes'])
    Object.defineProperty(h.native, key, {
      get() {
        assert.fail('late replacement was read');
      },
    });
  Object.defineProperty(h.rn.NativeModules, 'SuperfastTaskJournal', {
    get() {
      assert.fail('module was resolved twice');
    },
  });
  assert.equal(await j.load(), null);
  await j.compareAndSwap(null, record());
  assert.deepEqual([moduleReads, versionReads, loadReads, casReads], [1, 1, 1, 1]);
});

test('v2 sends owned frozen full ID and ASCII arrays before awaiting native completion', async () => {
  const h = harness();
  const givenIdentity = identity();
  const initial = record();
  const expected = canonical(record());
  const originalCAS = h.native.compareAndSwapBytes;
  let captured;
  let release;
  let entered;
  const enteredNative = new Promise((resolve) => {
    entered = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  h.native.compareAndSwapBytes = async function (id, expectedRevision, bytes) {
    captured = { id, bytes, expectedRevision };
    entered();
    await gate;
    return originalCAS.call(this, id, expectedRevision, bytes);
  };
  const journal = h.make(givenIdentity);
  const pending = journal.compareAndSwap(null, initial);
  await enteredNative;
  assert(captured, 'native call was actually entered');
  assertOwnedBytes(captured.id, idBytes(), 'owned ID');
  assertOwnedBytes(captured.bytes, asciiBytes(expected), 'owned complete public record');
  assert.deepEqual(
    captured.bytes.slice(0, 13),
    [123, 34, 118, 101, 114, 115, 105, 111, 110, 34, 58, 49, 44],
  );
  assert.equal(captured.bytes.at(-1), 125, 'last record byte is retained');
  assert.equal(Reflect.set(captured.id, '0', 255), false);
  assert.equal(Reflect.set(captured.bytes, '0', 0), false);
  givenIdentity.journalID = 'ff'.repeat(16);
  initial.taskID = 'MUTATED_PUBLIC_CALLER';
  initial.attempts = 999;
  release();
  await pending;
  assert.equal(h.read().payload, expected);
  await journal.load();
  const allIDs = h.events.map((event) => event[1]);
  assert.equal(new Set(allIDs).size, allIDs.length, 'every bridge call owns its ID array');
  assert.deepEqual(
    captured.bytes,
    asciiBytes(expected),
    'caller changes do not alter native bytes',
  );
});

test('v2 never reads or falls back to old String-input native methods', async (t) => {
  await t.test('byte methods work while old raw getters are forbidden', async () => {
    const h = harness();
    let rawReads = 0;
    for (const key of ['load', 'compareAndSwap'])
      Object.defineProperty(h.native, key, {
        get() {
          rawReads++;
          throw Error('PUBLIC_OLD_RAW_METHOD_MUST_NOT_BE_READ');
        },
      });
    const journal = h.make();
    assert.equal(await journal.load(), null);
    await journal.compareAndSwap(null, record());
    assert.equal(rawReads, 0);
  });
  await t.test('raw methods cannot replace missing byte methods', () => {
    const h = harness();
    let rawCalls = 0;
    delete h.native.loadBytes;
    delete h.native.compareAndSwapBytes;
    h.native.load = h.native.compareAndSwap = () => rawCalls++;
    syncRefuses(h, () => h.make(), 'UNAVAILABLE');
    assert.equal(rawCalls, 0);
    assert.equal(h.events.length, 0);
  });
});

test('unavailable platform/module/protocol/methods fail before native calls', async (t) => {
  for (const [name, mutate] of [
    [
      'iOS',
      (h) => {
        h.rn.Platform.OS = 'ios';
      },
    ],
    [
      'missing module',
      (h) => {
        h.rn.NativeModules.SuperfastTaskJournal = undefined;
      },
    ],
    [
      'protocol zero',
      (h) => {
        h.native.protocolVersion = 0;
      },
    ],
    [
      'protocol string',
      (h) => {
        h.native.protocolVersion = '2';
      },
    ],
    [
      'protocol v1 is rejected',
      (h) => {
        h.native.protocolVersion = 1;
      },
    ],
    [
      'missing load',
      (h) => {
        delete h.native.loadBytes;
      },
    ],
    [
      'missing CAS',
      (h) => {
        delete h.native.compareAndSwapBytes;
      },
    ],
    [
      'throwing trusted module getter',
      (h) => {
        Object.defineProperty(h.rn.NativeModules, 'SuperfastTaskJournal', {
          get() {
            throw Error('PUBLIC_TRANSPORT_FAILURE');
          },
        });
      },
    ],
  ])
    await t.test(name, () => {
      const h = harness();
      mutate(h);
      syncRefuses(h, () => h.make(), 'UNAVAILABLE');
      assert.equal(h.events.length, 0);
    });
  const h = harness();
  syncRefuses(h, () => h.make({ ...identity(), journalID: '0'.repeat(32) }), 'INVALID_ID');
  assert.equal(h.events.length, 0);
});

test('load rejects untrusted shape/types/local ACK/errors and never invokes packet getters', async (t) => {
  for (const [name, malformed] of [
    ['sixth field', () => ({ ...empty(), extra: 'PUBLIC_EXTRA' })],
    ['symbol field', () => ({ ...empty(), [Symbol('public')]: 1 })],
    [
      'missing error field',
      () => {
        const p = empty();
        delete p.errorCode;
        return p;
      },
    ],
    ['custom prototype', () => Object.assign(Object.create({ public: true }), empty())],
    ['durable read ACK', () => ({ ...packet(record()), durable: true })],
    ['missing revision not null', () => ({ ...empty(), revision: 0 })],
    ['missing payload not null', () => ({ ...empty(), payload: '' })],
    ['nonboolean present', () => ({ ...empty(), present: 0 })],
    ['revision string', () => ({ ...packet(record()), revision: '0' })],
    ['negative zero', () => ({ ...packet(record()), revision: -0 })],
    ['unsafe counter', () => ({ ...packet(record()), revision: Number.MAX_SAFE_INTEGER + 1 })],
    ['empty payload', () => ({ ...packet(record()), payload: '' })],
    ['nonASCII payload', () => ({ ...packet(record()), payload: 'PUBLIC_\u00e9' })],
    ['native fixed error', () => ({ ...empty(), errorCode: 'IO' })],
    [
      'native load promise rejection',
      () => {
        throw Error('PUBLIC_NATIVE_LOAD_FAILURE');
      },
    ],
    ['error metadata omitted null', () => ({ ...empty(), errorCode: undefined })],
  ])
    await t.test(name, async () => {
      const h = harness();
      h.state.loadReply = malformed;
      await refuses(h, h.make().load(), 'UNAVAILABLE');
      assert.equal(h.state.writes, 0);
    });
  const h = harness();
  let getterReads = 0;
  h.state.loadReply = () => {
    const value = empty();
    Object.defineProperty(value, 'payload', {
      enumerable: true,
      get() {
        getterReads++;
        throw Error('PUBLIC_GETTER');
      },
    });
    return value;
  };
  const j = h.make();
  await refuses(h, j.load(), 'UNAVAILABLE');
  assert.equal(getterReads, 0);
  h.state.loadReply = null;
  assert.equal(
    await j.load(),
    null,
    'read failure does not manufacture an ACK or stop a clean new read',
  );
});

test('null-prototype exact native packets are supported without relaxing strict financial data', async () => {
  const h = harness(packet(record()));
  h.state.loadReply = () => Object.assign(Object.create(null), packet(record()));
  assert.deepEqual(await h.make().load(), record());
});

test('transport-legal financial drift is refused by existing shared validation before CAS', async (t) => {
  for (const [name, drift] of [
    ['foreign task identity', () => canonical(record({ taskID: 'FOREIGN_PUBLIC_TASK' }))],
    ['duplicate canonical field', () => canonical(record()).replace('{', '{"revision":0,')],
    ['trailing whitespace', () => `${canonical(record())} `],
    ['payload counter drift', () => canonical(record({ revision: 1 }))],
    [
      'noncanonical reordered fields',
      () => JSON.stringify(Object.fromEntries(Object.entries(record()).reverse())),
    ],
  ])
    await t.test(name, async () => {
      const h = harness({ ...packet(record()), payload: drift() });
      const j = h.make();
      await refuses(h, j.load(), 'INVALID_RECORD');
      await refuses(
        h,
        j.compareAndSwap(0, record({ revision: 1, status: 'broadcast_unknown', attempts: 1 })),
        'INVALID_RECORD',
      );
      assert.equal(h.events.filter((row) => row[0] === 'cas').length, 0);
    });
});

test('every incomplete/error CAS stops that journal; reconstruct+load queries uncertain completion', async (t) => {
  for (const [name, mutate] of [
    ['extra field', (p) => ({ ...p, extra: 'PUBLIC_EXTRA' })],
    [
      'missing errorCode',
      (p) => {
        delete p.errorCode;
        return p;
      },
    ],
    ['false durable', (p) => ({ ...p, durable: false })],
    ['wrong counter', (p) => ({ ...p, revision: p.revision + 1 })],
    ['wrong payload', (p) => ({ ...p, payload: `${p.payload} ` })],
    ['false presence', (p) => ({ ...p, present: false })],
    [
      'fixed native IO',
      () => ({ present: false, revision: null, payload: null, durable: false, errorCode: 'IO' }),
    ],
    [
      'fixed native conflict',
      () => ({
        present: false,
        revision: null,
        payload: null,
        durable: false,
        errorCode: 'CONFLICT',
      }),
    ],
    [
      'bridge promise rejection',
      () => {
        throw Error('PUBLIC_UNKNOWN_COMPLETION');
      },
    ],
    [
      'accessor error field',
      (p, onRead) => {
        Object.defineProperty(p, 'errorCode', {
          enumerable: true,
          get() {
            onRead();
            return null;
          },
        });
        return p;
      },
    ],
  ])
    await t.test(name, async () => {
      const h = harness();
      const j = h.make();
      const written = record();
      let getterReads = 0;
      h.state.casReply = (id, expected, payload) => {
        assert.equal(expected, null);
        // Scripted full storage change before a bad ACK models unknown completion,
        // rather than assuming a failed bridge means no write took place.
        h.replace({ present: true, revision: 0, payload, durable: false, errorCode: null });
        return mutate(
          { present: true, revision: 0, payload, durable: true, errorCode: null },
          () => getterReads++,
        );
      };
      await refuses(h, j.compareAndSwap(null, written), 'WRITE_UNKNOWN');
      assert.equal(getterReads, 0, 'native ACK accessors are rejected without invocation');
      const callCount = h.events.length;
      await refuses(h, j.load(), 'STOPPED');
      await refuses(
        h,
        j.compareAndSwap(0, record({ revision: 1, status: 'broadcast_unknown', attempts: 1 })),
        'STOPPED',
      );
      assert.equal(h.events.length, callCount, 'stopped instance cannot call native again');
      h.state.casReply = null;
      const reopened = h.make();
      assert.deepEqual(
        await reopened.load(),
        written,
        'fresh instance queries complete actual scripted storage',
      );
    });
});
