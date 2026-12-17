const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const codec = require(
  process.env.SUPERFAST_ACCOUNT_ENVELOPE_MODULE ||
    '../.build/shared/wallet-ui/src/accountEnvelope.js',
);
const facts = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-proof-v0.1.json', 'utf8'),
);
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));
const hex = (value) => Buffer.from(value).toString('hex');
const first = facts.fixtures.find((entry) => entry.id === 'wide-transfer');
const close = facts.fixtures.find((entry) => entry.id === 'close-target');
const limits = () => codec.defaultAccountEnvelopeLimits();
function envelope(fixture = first) {
  return {
    version: 1,
    suite: 1,
    raw: bytes(fixture.rawHex),
    signature: bytes(fixture.signatureHex),
  };
}
function error(action, expected) {
  assert.throws(action, (failure) => {
    assert.ok(failure instanceof codec.AccountEnvelopeError);
    assert.equal(failure.name, 'AccountEnvelopeError');
    assert.equal(failure.code, expected);
    assert.equal(failure.message, expected);
    return true;
  });
}
const syntaxPass = (entry) => ['OK', 'RECOVERY', 'SIGNER_MISMATCH'].includes(entry.expectedCode);
test('four public fixtures encode complete 398/366 byte packets and decode owned fields', async (t) => {
  assert.equal(facts.format, 'superfast.f2f3.account-proof-vectors.v1');
  assert.equal(facts.fixtures.length, 4);
  for (const fixture of facts.fixtures)
    await t.test(fixture.id, () => {
      const value = envelope(fixture),
        encoded = codec.encodeAccountEnvelope(value, limits());
      assert.equal(hex(encoded), fixture.envelopeHex);
      assert.equal(encoded.length, fixture.rawHex.length / 2 + 81);
      const decoded = codec.decodeAccountEnvelope(encoded, limits());
      assert.ok(Object.isFrozen(decoded));
      assert.deepEqual(Object.keys(decoded).sort(), ['raw', 'signature', 'suite', 'version']);
      assert.equal(decoded.version, 1);
      assert.equal(decoded.suite, 1);
      assert.equal(hex(decoded.raw), fixture.rawHex);
      assert.equal(hex(decoded.signature), fixture.signatureHex);
    });
});
test('all 60 public verification facts exercise only new syntax consumer; recovery failures stay decodable', async (t) => {
  assert.equal(facts.verifyCases.length, 60);
  for (const entry of facts.verifyCases)
    await t.test(entry.id, () => {
      const value = bytes(entry.envelopeHex);
      const budget = { maxInputBytes: entry.maxEnvelopeBytes, maxOutputBytes: 398 };
      if (!syntaxPass(entry)) {
        error(() => codec.decodeAccountEnvelope(value, budget), entry.expectedCode);
        return;
      }
      const decoded = codec.decodeAccountEnvelope(value, budget);
      assert.equal(hex(codec.encodeAccountEnvelope(decoded, limits())), entry.envelopeHex);
      assert.equal(decoded.signature.length, 65);
      for (const name of [
        'verified',
        'matched',
        'accepted',
        'applied',
        'permit',
        'signatureVerified',
        'candidateTxID',
        'signingDigest',
      ])
        assert.equal(decoded[name], undefined);
      if (entry.expected !== null) {
        assert.equal(hex(decoded.raw), entry.expected.rawHex);
        assert.equal(hex(decoded.signature), entry.expected.signatureHex);
      }
    });
});
test('input/raw/signature/encoded bytes and every decode are independent copies', () => {
  const value = envelope(),
    encoded = codec.encodeAccountEnvelope(value, limits());
  value.raw.fill(0);
  value.signature.fill(0);
  assert.equal(hex(encoded), first.envelopeHex);
  const firstDecode = codec.decodeAccountEnvelope(encoded, limits());
  const secondDecode = codec.decodeAccountEnvelope(encoded, limits());
  assert.notEqual(firstDecode.raw, secondDecode.raw);
  assert.notEqual(firstDecode.signature, secondDecode.signature);
  assert.notEqual(firstDecode.raw.buffer, firstDecode.signature.buffer);
  encoded.fill(0);
  firstDecode.raw.fill(0);
  firstDecode.signature.fill(0);
  assert.equal(hex(secondDecode.raw), first.rawHex);
  assert.equal(hex(secondDecode.signature), first.signatureHex);
});
test('ordinary null-prototype records work and extra/symbol/accessor/inherited envelope fields do not', async (t) => {
  assert.equal(
    hex(codec.encodeAccountEnvelope(Object.assign(Object.create(null), envelope()), limits())),
    first.envelopeHex,
  );
  for (const mode of ['extra', 'symbol', 'getter', 'hidden', 'inherited', 'missing', 'array'])
    await t.test(mode, () => {
      let value = envelope();
      if (mode === 'extra') value.signatureVerified = true;
      if (mode === 'symbol') value[Symbol('private')] = 1;
      if (mode === 'getter')
        Object.defineProperty(value, 'signature', {
          enumerable: true,
          get() {
            assert.fail('envelope accessor invoked');
          },
        });
      if (mode === 'hidden') Object.defineProperty(value, 'suite', { enumerable: false, value: 1 });
      if (mode === 'inherited') value = Object.create(value);
      if (mode === 'missing') delete value.raw;
      if (mode === 'array') value = Object.assign([], value);
      error(() => codec.encodeAccountEnvelope(value, limits()), 'HOST_ENVELOPE');
    });
});
test('limits reject extras, accessors, zeros, fractions, missing fields and values over hard max', async (t) => {
  assert.deepEqual(limits(), { maxInputBytes: 398, maxOutputBytes: 398 });
  const cases = [
    null,
    {},
    { ...limits(), extra: 1 },
    Object.create(limits()),
    { maxInputBytes: 0, maxOutputBytes: 398 },
    { maxInputBytes: 399, maxOutputBytes: 398 },
    { maxInputBytes: 398, maxOutputBytes: 0 },
    { maxInputBytes: 398, maxOutputBytes: 399 },
    { maxInputBytes: 398.5, maxOutputBytes: 398 },
  ];
  const getter = limits();
  Object.defineProperty(getter, 'maxInputBytes', {
    enumerable: true,
    get() {
      assert.fail('budget getter invoked');
    },
  });
  cases.push(getter);
  for (let i = 0; i < cases.length; i++)
    await t.test(String(i), () => {
      error(() => codec.decodeAccountEnvelope(bytes(first.envelopeHex), cases[i]), 'LIMIT_CONFIG');
      error(() => codec.encodeAccountEnvelope(envelope(), cases[i]), 'LIMIT_CONFIG');
    });
});
test('encode output budget and decode input budget are distinct with exact tight limits', () => {
  error(
    () => codec.encodeAccountEnvelope(envelope(), { maxInputBytes: 398, maxOutputBytes: 397 }),
    'LIMIT_OUTPUT',
  );
  error(
    () =>
      codec.decodeAccountEnvelope(bytes(first.envelopeHex), {
        maxInputBytes: 397,
        maxOutputBytes: 398,
      }),
    'LIMIT_INPUT',
  );
  assert.equal(
    codec.decodeAccountEnvelope(bytes(first.envelopeHex), { maxInputBytes: 398, maxOutputBytes: 1 })
      .raw.length,
    317,
  );
  assert.equal(
    codec.encodeAccountEnvelope(envelope(close), { maxInputBytes: 1, maxOutputBytes: 366 }).length,
    366,
  );
  assert.equal(
    codec.decodeAccountEnvelope(bytes(close.envelopeHex), {
      maxInputBytes: 366,
      maxOutputBytes: 398,
    }).raw.length,
    285,
  );
});
test('new encode order distinguishes schema/version/suite/raw/output/intent/signature/scalars', () => {
  let value = envelope();
  value.version = 2;
  value.suite = 2;
  value.raw = new Uint8Array(1);
  error(() => codec.encodeAccountEnvelope(value, limits()), 'VERSION');
  value = envelope();
  value.suite = 2;
  value.raw = new Uint8Array(1);
  error(() => codec.encodeAccountEnvelope(value, limits()), 'SUITE');
  value = envelope();
  value.raw = new Uint8Array(316);
  error(() => codec.encodeAccountEnvelope(value, limits()), 'RAW_LENGTH');
  value = envelope();
  value.raw[0] ^= 1;
  value.signature = new Uint8Array(1);
  error(
    () => codec.encodeAccountEnvelope(value, { maxInputBytes: 398, maxOutputBytes: 397 }),
    'LIMIT_OUTPUT',
  );
  error(() => codec.encodeAccountEnvelope(value, limits()), 'INTENT_DOMAIN');
  value = envelope();
  value.signature = new Uint8Array(64);
  error(() => codec.encodeAccountEnvelope(value, limits()), 'SIGNATURE_LENGTH');
  value = envelope();
  value.signature.fill(0);
  value.signature[64] = 27;
  error(() => codec.encodeAccountEnvelope(value, limits()), 'R_RANGE');
});
test('version and suite require exact numeric one with no coercion or fallback', async (t) => {
  for (const name of ['version', 'suite'])
    for (const value of [0, 2, '1', 1.5, NaN, Infinity, 65536])
      await t.test(`${name}/${String(value)}`, () => {
        const own = envelope();
        own[name] = value;
        error(
          () => codec.encodeAccountEnvelope(own, limits()),
          name === 'version' ? 'VERSION' : 'SUITE',
        );
      });
});
test('scalar boundaries keep canonical r/s/parity; legal curve-scalar syntax proves no recovery', async (t) => {
  const order = BigInt('0x' + facts.contract.curveOrderHex),
    half = order / 2n;
  const scalar = (value) => bytes(value.toString(16).padStart(64, '0'));
  const combinations = [
    ['minimal', 1n, 1n, 0, null],
    ['maximum-low-s', order - 1n, half, 1, null],
    ['r-zero', 0n, 1n, 0, 'R_RANGE'],
    ['r-order', order, 1n, 0, 'R_RANGE'],
    ['s-zero', 1n, 0n, 0, 'S_RANGE'],
    ['s-order', 1n, order, 0, 'S_RANGE'],
    ['above-half', 1n, half + 1n, 0, 'HIGH_S'],
    ['parity-27', 1n, 1n, 27, 'RECOVERY_ID'],
  ];
  for (const [name, r, s, parity, code] of combinations)
    await t.test(name, () => {
      const value = envelope();
      value.signature.set(scalar(r), 0);
      value.signature.set(scalar(s), 32);
      value.signature[64] = parity;
      if (code !== null) {
        error(() => codec.encodeAccountEnvelope(value, limits()), code);
        return;
      }
      const encoded = codec.encodeAccountEnvelope(value, limits());
      assert.equal(
        hex(codec.decodeAccountEnvelope(encoded, limits()).signature),
        hex(value.signature),
      );
    });
});
test('strict byte hosts reject Buffer/DataView/proxy/subclass/shared/resizable/foreign/detached', async (t) => {
  class Derived extends Uint8Array {}
  const carriers = [
    Buffer.from(first.rawHex, 'hex'),
    new DataView(new ArrayBuffer(317)),
    new Proxy(bytes(first.rawHex), {}),
    new Derived(317),
    vm.runInNewContext('new Uint8Array(317)'),
  ];
  if (typeof SharedArrayBuffer === 'function')
    carriers.push(new Uint8Array(new SharedArrayBuffer(317)));
  carriers.push(new Uint8Array(new ArrayBuffer(317, { maxByteLength: 400 })));
  const detached = new Uint8Array(317);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  carriers.push(detached);
  for (let i = 0; i < carriers.length; i++)
    await t.test(String(i), () => {
      const value = envelope();
      value.raw = carriers[i];
      error(() => codec.encodeAccountEnvelope(value, limits()), 'HOST_BYTES');
      error(() => codec.decodeAccountEnvelope(carriers[i], limits()), 'HOST_BYTES');
    });
  const value = envelope();
  Object.defineProperty(value.signature, 'slice', {
    value() {
      assert.fail('custom slice invoked');
    },
  });
  error(() => codec.encodeAccountEnvelope(value, limits()), 'HOST_BYTES');
});
test('captured copy intrinsic remains effective after inherited set is modified and restored', () => {
  const saved = Uint8Array.prototype.set;
  const value = envelope();
  const packet = bytes(first.envelopeHex);
  let encoded, decoded;
  try {
    Uint8Array.prototype.set = function () {
      throw new Error('MODIFIED_COPY_INTRINSIC');
    };
    encoded = codec.encodeAccountEnvelope(value, limits());
    decoded = codec.decodeAccountEnvelope(packet, limits());
  } finally {
    Uint8Array.prototype.set = saved;
  }
  assert.equal(hex(encoded), first.envelopeHex);
  assert.equal(hex(decoded.raw), first.rawHex);
  assert.equal(hex(decoded.signature), first.signatureHex);
});
