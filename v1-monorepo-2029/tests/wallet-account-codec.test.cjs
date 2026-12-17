const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const {
  AccountIntentError,
  defaultAccountIntentLimits,
  encodeAccountIntent,
  decodeAccountIntent,
  formatNativeAmountLE,
} = require(
  process.env.SUPERFAST_ACCOUNT_INTENT_MODULE || '../.build/shared/wallet-ui/src/accountIntent.js',
);
const old = JSON.parse(fs.readFileSync('tests/vectors/transactions/account-wire-v0.1.json'));
const host = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/wallet-account-host-v0.1.json'),
);
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
const hex = (value) => Buffer.from(value).toString('hex');
const limits = (v) => ({ maxInputBytes: v.maxInputBytes, maxOutputBytes: v.maxOutputBytes });
const byteNames = [
  'networkID',
  'chainIDLE',
  'genesisHash',
  'rulesDigest',
  'sender',
  'maxFeeLE',
  'maxUnitFeeLE',
  'recipient',
  'amountLE',
];
function materialize(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  if (
    Object.keys(v).length === 1 &&
    typeof v.bytesHex === 'string' &&
    v.bytesHex.length % 2 === 0 &&
    !/[^0-9a-f]/.test(v.bytesHex)
  )
    return bytes(v.bytesHex);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, materialize(x)]));
}
function oldIntent(f) {
  assert.deepEqual(
    Object.keys(f).sort(),
    [
      'version',
      'kind',
      'networkIDHex',
      'chainIDLEHex',
      'genesisHashHex',
      'rulesDigestHex',
      'senderHex',
      'generation',
      'nonce',
      'validFromHeight',
      'validThroughHeight',
      'maxFeeLEHex',
      'resourceLimit',
      'maxUnitFeeLEHex',
      'recipientHex',
      'amountLEHex',
    ].sort(),
  );
  for (const k of byteNames)
    assert.ok(
      typeof f[`${k}Hex`] === 'string' &&
        !/[^0-9a-f]/.test(f[`${k}Hex`]) &&
        f[`${k}Hex`].length === (k === 'sender' || k === 'recipient' ? 40 : 64),
    );
  const out = { version: f.version, kind: f.kind };
  for (const k of byteNames) out[k] = bytes(f[`${k}Hex`]);
  for (const k of ['generation', 'nonce', 'validFromHeight', 'validThroughHeight', 'resourceLimit'])
    out[k] = f[k];
  return out;
}
function error(action, expected) {
  assert.throws(
    action,
    (e) => e instanceof AccountIntentError && e.code === expected && e.message === expected,
  );
}
function valid() {
  return oldIntent(old.statements.find((v) => v.id === 'wide-transfer').fields);
}
function rawValid() {
  return bytes(old.statements.find((v) => v.id === 'wide-transfer').rawHex);
}

test('new wallet implementation matches old independent complete Go byte facts', async (t) => {
  assert.equal(old.format, 'superfast.f2f3.account-wire-vectors.v1');
  assert.equal(old.version, '0.1.0');
  assert.deepEqual(
    Object.keys(old).sort(),
    ['format', 'version', 'contract', 'statements', 'decodeCases', 'encodeCases'].sort(),
  );
  assert.deepEqual(old.contract, {
    domain: 'SFTXPRE1',
    version: 1,
    purpose: 1,
    entry: 1,
    headerBytes: 13,
    commonBytes: 265,
    recipientEnd: 285,
    nativeTransferKind: 0,
    nativeTransferBytes: 317,
    closeAccountKind: 1,
    closeAccountBytes: 285,
    hardMaxBytes: 317,
    closeHostAmountMustBeZero: true,
    zeroFieldsAndReverseHeightsAreSyntax: true,
    encodeErrorOrder: ['LIMIT_CONFIG', 'VERSION', 'KIND', 'LIMIT_OUTPUT', 'UNUSED_AMOUNT'],
    decodeErrorOrder: [
      'LIMIT_CONFIG',
      'LIMIT_INPUT',
      'HEADER_TRUNCATED',
      'DOMAIN',
      'VERSION',
      'PURPOSE',
      'ENTRY',
      'KIND',
      'BODY_TRUNCATED',
      'TRAILING',
    ],
    meaning:
      'unverified native account statement only; no signature, transaction ID, acceptance, fee or balance execution',
  });
  assert.equal(old.statements.length, 4);
  assert.equal(old.decodeCases.length, 63);
  assert.equal(old.encodeCases.length, 24);
  for (const family of [old.statements, old.decodeCases, old.encodeCases]) {
    const ids = new Set();
    for (const v of family) {
      assert.ok(typeof v.id === 'string' && v.id.length && !ids.has(v.id));
      ids.add(v.id);
    }
  }
  for (const v of old.statements)
    await t.test(`statement/${v.id}`, () => {
      assert.deepEqual(
        decodeAccountIntent(bytes(v.rawHex), defaultAccountIntentLimits()),
        oldIntent(v.fields),
      );
      assert.equal(
        hex(encodeAccountIntent(oldIntent(v.fields), defaultAccountIntentLimits())),
        v.rawHex,
      );
    });
  for (const v of old.decodeCases)
    await t.test(`decode/${v.id}`, () => {
      if (v.expectedCode)
        return error(
          () => decodeAccountIntent(bytes(v.inputHex), limits(v.limits)),
          v.expectedCode,
        );
      assert.deepEqual(
        decodeAccountIntent(bytes(v.inputHex), limits(v.limits)),
        oldIntent(v.expected),
      );
    });
  for (const v of old.encodeCases)
    await t.test(`encode/${v.id}`, () => {
      if (v.expectedCode)
        return error(
          () => encodeAccountIntent(oldIntent(v.fields), limits(v.limits)),
          v.expectedCode,
        );
      assert.equal(hex(encodeAccountIntent(oldIntent(v.fields), limits(v.limits))), v.expectedHex);
    });
});

test('independent JSON host and exact amount facts', async (t) => {
  assert.equal(host.format, 'superfast.f8.wallet-account-host-vectors.v1');
  assert.equal(host.version, '0.1.0');
  assert.deepEqual(
    Object.keys(host).sort(),
    [
      'format',
      'version',
      'contract',
      'literalIntegerAnchors',
      'encodeCases',
      'decodeCases',
      'amountCases',
    ].sort(),
  );
  assert.equal(host.encodeCases.length, 107);
  assert.equal(host.decodeCases.length, 30);
  assert.equal(host.amountCases.length, 23);
  assert.deepEqual(host.contract, {
    intentFields: [
      'version',
      'kind',
      'networkID',
      'chainIDLE',
      'genesisHash',
      'rulesDigest',
      'sender',
      'generation',
      'nonce',
      'validFromHeight',
      'validThroughHeight',
      'maxFeeLE',
      'resourceLimit',
      'maxUnitFeeLE',
      'recipient',
      'amountLE',
    ],
    byteWidths: {
      networkID: 32,
      chainIDLE: 32,
      genesisHash: 32,
      rulesDigest: 32,
      sender: 20,
      maxFeeLE: 32,
      maxUnitFeeLE: 32,
      recipient: 20,
      amountLE: 32,
    },
    u64Fields: ['generation', 'nonce', 'validFromHeight', 'validThroughHeight', 'resourceLimit'],
    limitsFields: ['maxInputBytes', 'maxOutputBytes'],
    hardMaxBytes: 317,
    carrierNotation:
      'exact canonical lowercase bytesHex wrapper; other JSON values remain ordinary JS values',
    nativeJSHostProbes:
      'not modeled: descriptors, getters, proxies, realms, typed-array slots, SAB/resizable/detached backing',
    meaning:
      'unsigned candidate syntax only; no signature, hash, authorization, funds or account state',
  });
  assert.deepEqual(host.literalIntegerAnchors, [
    { label: 'u64_max_le', decimal: '18446744073709551615', littleEndianHex: 'ffffffffffffffff' },
    {
      label: 'u256_max_le',
      decimal: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
      littleEndianHex: 'ff'.repeat(32),
    },
    {
      label: 'u256_2pow255_le',
      decimal: '57896044618658097711785492504343953926634992332820282019728792003956564819968',
      littleEndianHex: '00'.repeat(31) + '80',
    },
  ]);
  assert.equal(
    [...host.encodeCases, ...host.decodeCases, ...host.amountCases].filter(
      (v) => v.expectedCode === null,
    ).length,
    29,
  );
  const seen = new Set();
  for (const [family, cases] of [
    ['encode', host.encodeCases],
    ['decode', host.decodeCases],
    ['amount', host.amountCases],
  ]) {
    assert.ok(cases.length);
    for (const v of cases) {
      assert.equal(typeof v.id, 'string');
      assert.ok(v.id.length);
      const id = `${family}/${v.id}`;
      assert.ok(!seen.has(id));
      seen.add(id);
      await t.test(id, () => {
        const input = materialize(v.input),
          budget = materialize(v.limits);
        const run =
          family === 'encode'
            ? () => encodeAccountIntent(input, budget)
            : family === 'decode'
              ? () => decodeAccountIntent(input, budget)
              : () => formatNativeAmountLE(input);
        if (v.expectedCode) return error(run, v.expectedCode);
        const actual = run();
        if (family === 'encode') assert.equal(hex(actual), v.expectedHex);
        if (family === 'decode') assert.deepEqual(actual, materialize(v.expectedFields));
        if (family === 'amount') assert.equal(actual, v.expectedDecimal);
      });
    }
  }
});

test('strict own data records never execute caller getters', async (t) => {
  const l = defaultAccountIntentLimits();
  let called = 0;
  const inputs = {
    inherited: Object.create(valid()),
    extra: { ...valid(), extra: 0 },
    symbol: { ...valid(), [Symbol('extra')]: 1 },
    accessor: Object.defineProperty(valid(), 'nonce', {
      enumerable: true,
      get() {
        called++;
        throw new Error('caller');
      },
    }),
    nonenumerable: Object.defineProperty(valid(), 'nonce', { enumerable: false, value: '1' }),
    throwingProxy: new Proxy(valid(), {
      ownKeys() {
        throw new Error('caller');
      },
    }),
  };
  for (const [name, input] of Object.entries(inputs))
    await t.test(name, () => error(() => encodeAccountIntent(input, l), 'HOST_INTENT'));
  const invalidLimits = {
    inherited: Object.create(l),
    extra: { ...l, extra: 0 },
    symbol: { ...l, [Symbol('extra')]: 0 },
    getter: Object.defineProperty({ ...l }, 'maxInputBytes', {
      enumerable: true,
      get() {
        called++;
        throw new Error('caller');
      },
    }),
    proxy: new Proxy(l, {
      getOwnPropertyDescriptor() {
        throw new Error('caller');
      },
    }),
  };
  for (const [name, budget] of Object.entries(invalidLimits))
    await t.test(`limits-${name}`, () =>
      error(() => decodeAccountIntent(rawValid(), budget), 'LIMIT_CONFIG'),
    );
  await t.test('null-prototype-data', () =>
    assert.equal(
      hex(
        encodeAccountIntent(
          Object.assign(Object.create(null), valid()),
          Object.assign(Object.create(null), l),
        ),
      ),
      hex(rawValid()),
    ),
  );
  assert.equal(called, 0);
});

test('JS intrinsic carriers reject aliases and executable host replacements', async (t) => {
  let called = 0;
  const l = defaultAccountIntentLimits();
  class OtherBytes extends Uint8Array {}
  const detachedBuffer = new ArrayBuffer(32),
    detached = new Uint8Array(detachedBuffer);
  structuredClone(detachedBuffer, { transfer: [detachedBuffer] });
  const carriers = {
    ordinaryArray: Array(32).fill(0),
    view: new DataView(new ArrayBuffer(32)),
    buffer: Buffer.alloc(32),
    subclass: new OtherBytes(32),
    crossRealm: vm.runInNewContext('new Uint8Array(32)'),
    proxy: new Proxy(new Uint8Array(32), {
      get() {
        called++;
        throw new Error('caller');
      },
    }),
    shared: new Uint8Array(new SharedArrayBuffer(32)),
    resizable: new Uint8Array(new ArrayBuffer(32, { maxByteLength: 64 })),
    detached,
    ownLength: Object.defineProperty(new Uint8Array(32), 'length', {
      get() {
        called++;
        throw new Error('caller');
      },
    }),
    ownBuffer: Object.defineProperty(new Uint8Array(32), 'buffer', {
      get() {
        called++;
        throw new Error('caller');
      },
    }),
    ownExtra: Object.assign(new Uint8Array(32), { extra: 0 }),
    ownSymbol: Object.assign(new Uint8Array(32), { [Symbol('extra')]: 0 }),
  };
  for (const [name, carrier] of Object.entries(carriers))
    await t.test(name, () => {
      error(() => decodeAccountIntent(carrier, l), 'HOST_BYTES');
      error(() => formatNativeAmountLE(carrier), 'HOST_BYTES');
      error(() => encodeAccountIntent({ ...valid(), networkID: carrier }, l), 'HOST_INTENT');
    });
  await t.test('ordinary-empty-versus-detached', () => {
    error(() => decodeAccountIntent(new Uint8Array(0), l), 'TRUNCATED');
    error(() => decodeAccountIntent(detached, l), 'HOST_BYTES');
  });
  await t.test('resource-before-enumeration', () => {
    const tooLong = Object.assign(new Uint8Array(318), { extra: 0 });
    error(() => decodeAccountIntent(tooLong, l), 'LIMIT_INPUT');
    const normal = Object.assign(rawValid(), { extra: 0 });
    error(() => decodeAccountIntent(normal, l), 'HOST_BYTES');
  });
  assert.equal(called, 0);
});

test('nonzero-offset views and returned carriers preserve complete ownership', async (t) => {
  for (const v of old.statements)
    await t.test(v.id, () => {
      const source = bytes(v.rawHex);
      const padded = new Uint8Array(source.length + 10);
      padded.set(source, 5);
      const view = padded.subarray(5, source.length + 5);
      const decoded = decodeAccountIntent(view, defaultAccountIntentLimits());
      padded.fill(255);
      assert.deepEqual(decoded, oldIntent(v.fields));
      const encoded = encodeAccountIntent(decoded, defaultAccountIntentLimits());
      for (const k of byteNames) decoded[k].fill(255);
      assert.equal(hex(encoded), v.rawHex);
      encoded.fill(255);
      assert.equal(
        hex(encodeAccountIntent(oldIntent(v.fields), defaultAccountIntentLimits())),
        v.rawHex,
      );
    });
  await t.test('formatter-subarray', () => {
    const b = new Uint8Array(40);
    b[4] = 1;
    assert.equal(formatNativeAmountLE(b.subarray(4, 36)), '1');
  });
});

test('every proper prefix of both variants rejects without fabricated decode', () => {
  let checks = 0;
  for (const v of old.statements) {
    const b = bytes(v.rawHex);
    for (let n = 0; n < b.length; n++) {
      error(() => decodeAccountIntent(b.subarray(0, n), defaultAccountIntentLimits()), 'TRUNCATED');
      checks++;
    }
  }
  assert.equal(checks, 1204);
});

test('runtime-only BigInt and nonfinite scalar shapes grant no integer coercion', async (t) => {
  for (const field of [
    'generation',
    'nonce',
    'validFromHeight',
    'validThroughHeight',
    'resourceLimit',
  ])
    await t.test(`BigInt-${field}`, () =>
      error(
        () => encodeAccountIntent({ ...valid(), [field]: 1n }, defaultAccountIntentLimits()),
        'HOST_INTENT',
      ),
    );
  for (const [field, value] of [
    ['version', 1n],
    ['kind', 0n],
    ['version', NaN],
    ['kind', Infinity],
  ])
    await t.test(`tag-${field}-${String(value)}`, () =>
      error(
        () => encodeAccountIntent({ ...valid(), [field]: value }, defaultAccountIntentLimits()),
        'HOST_INTENT',
      ),
    );
  for (const value of [NaN, Infinity, 317n])
    await t.test(`limits-${String(value)}`, () =>
      error(
        () => decodeAccountIntent(rawValid(), { maxInputBytes: value, maxOutputBytes: 317 }),
        'LIMIT_CONFIG',
      ),
    );
});
