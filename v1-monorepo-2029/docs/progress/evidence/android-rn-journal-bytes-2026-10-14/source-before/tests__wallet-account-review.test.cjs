const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const { AccountDeclarationReviewError, createAccountDeclarationReviewSession } = require(
  process.env.SUPERFAST_ACCOUNT_REVIEW_MODULE || '../.build/shared/wallet-ui/src/accountReview.js',
);
const { defaultAuthorizationLimits } = require(
  process.env.SUPERFAST_AUTHORIZATION_MODULE || '../.build/shared/wallet-ui/src/authorization.js',
);
const wire = JSON.parse(fs.readFileSync('tests/vectors/transactions/account-wire-v0.1.json'));
const hex = (value) => Buffer.from(value).toString('hex');
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));
const wide = wire.statements.find((v) => v.id === 'wide-transfer');
const close = wire.statements.find((v) => v.id === 'close-target');
const scopeBytes = ['networkID', 'chainIDLE', 'genesisHash', 'rulesDigest', 'sender'];
const detailsNames = [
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
  'maxFeeUnits',
  'resourceLimit',
  'maxUnitFeeUnits',
  'recipientHex',
  'amountUnits',
  'amountMode',
];
// Independent Node integer conversion: the reviewed consumer must not use Number
// or caller display data to supply the full 256-bit smallest-unit values.
function decimalLE(value) {
  const reversed = Buffer.from(value, 'hex').reverse().toString('hex');
  return BigInt(`0x${reversed}`).toString(10);
}
function expectation(statement = wide) {
  const out = {};
  for (const name of scopeBytes) out[name] = bytes(statement.fields[`${name}Hex`]);
  out.generation = statement.fields.generation;
  out.nonce = statement.fields.nonce;
  return out;
}
function input(statement = wide) {
  return {
    unsignedBytes: bytes(statement.rawHex),
    expectation: expectation(statement),
    sourceID: Uint8Array.from({ length: 32 }, (_, index) => 255 - index),
    revision: 1,
    expiresAtMs: 1_500,
  };
}
function expectedDetails(statement) {
  const f = statement.fields;
  return {
    version: f.version,
    kind: f.kind,
    networkIDHex: f.networkIDHex,
    chainIDLEHex: f.chainIDLEHex,
    genesisHashHex: f.genesisHashHex,
    rulesDigestHex: f.rulesDigestHex,
    senderHex: f.senderHex,
    generation: f.generation,
    nonce: f.nonce,
    validFromHeight: f.validFromHeight,
    validThroughHeight: f.validThroughHeight,
    maxFeeUnits: decimalLE(f.maxFeeLEHex),
    resourceLimit: f.resourceLimit,
    maxUnitFeeUnits: decimalLE(f.maxUnitFeeLEHex),
    recipientHex: f.recipientHex,
    amountUnits: f.kind === 0 ? decimalLE(f.amountLEHex) : null,
    amountMode: f.kind === 0 ? 'declared' : 'all_releasable',
  };
}
function expectedCarrier(domain, value) {
  const prefix = Buffer.alloc(14);
  prefix.write(domain, 0, 8, 'ascii');
  prefix.writeUInt16LE(1, 8);
  prefix.writeUInt32LE(value.unsignedBytes.length, 10);
  return Buffer.concat([prefix, value.unsignedBytes, value.sourceID]).toString('hex');
}
function harness(limits = defaultAuthorizationLimits(), initialTime = 1_000) {
  let time = initialTime;
  const session = createAccountDeclarationReviewSession(limits, () => time);
  session.setForeground(true);
  return {
    session,
    setTime(value) {
      time = value;
    },
  };
}
function error(action, codes) {
  codes = Array.isArray(codes) ? codes : [codes];
  let caught;
  assert.throws(action, (failure) => {
    caught = failure;
    assert.ok(failure instanceof AccountDeclarationReviewError);
    assert.ok(codes.includes(failure.code), `unexpected fixed code ${failure.code}`);
    assert.equal(failure.name, 'AccountDeclarationReviewError');
    assert.equal(failure.message, failure.code);
    assert.ok(!failure.message.includes('PRIVATE_CALLER_TEXT'));
    return true;
  });
  return caught;
}
function dead(session, handle) {
  error(() => session.inspect(handle), ['AUTH_INVALID_REVIEW', 'REVIEW_INVALIDATED']);
}

test('new consumer derives all 17 details and all three full carriers from four public raw facts', async (t) => {
  assert.equal(wire.format, 'superfast.f2f3.account-wire-vectors.v1');
  assert.equal(wire.statements.length, 4);
  for (const statement of wire.statements) {
    await t.test(statement.id, () => {
      const h = harness();
      const value = input(statement);
      const handle = h.session.review(value);
      const got = h.session.inspect(handle);
      assert.deepEqual(Object.keys(got.details).sort(), [...detailsNames].sort());
      assert.deepEqual(got.details, expectedDetails(statement));
      assert.equal(Object.isFrozen(got.details), true);
      assert.equal(hex(got.unsignedBytes), statement.rawHex);
      assert.equal(hex(got.sourceID), hex(value.sourceID));
      for (const [name, domain] of [
        ['displayBindingBytes', 'SFDVIEW1'],
        ['accountBindingBytes', 'SFDACCT1'],
        ['simulationBindingBytes', 'SFDNSIM1'],
      ]) {
        assert.equal(hex(got[name]), expectedCarrier(domain, value));
        assert.equal(got[name].length, value.unsignedBytes.length + 46);
      }
      assert.equal(got.revision, value.revision);
      assert.equal(got.expiresAtMs, value.expiresAtMs);
      assert.equal(got.trust, 'unverified_declaration');
      assert.equal(got.simulation, 'not_provided');
      assert.equal(got.signing, 'unavailable');
      assert.deepEqual(
        Object.keys(got).sort(),
        [
          'unsignedBytes',
          'sourceID',
          'displayBindingBytes',
          'accountBindingBytes',
          'simulationBindingBytes',
          'revision',
          'expiresAtMs',
          'details',
          'trust',
          'simulation',
          'signing',
        ].sort(),
      );
    });
  }
});

test('public frozen session and opaque handles grant no confirmation, signing or funds capability', () => {
  const h = harness();
  assert.equal(Object.isFrozen(h.session), true);
  assert.deepEqual(Reflect.ownKeys(h.session).sort(), [
    'inspect',
    'invalidate',
    'review',
    'setForeground',
  ]);
  const handle = h.session.review(input());
  assert.equal(Object.isFrozen(handle), true);
  assert.deepEqual(Reflect.ownKeys(handle), []);
  for (const name of [
    'confirm',
    'consume',
    'Sign',
    'sign',
    'submit',
    'prepared',
    'permit',
    'session',
  ]) {
    assert.equal(h.session[name], undefined);
    assert.equal(handle[name], undefined);
    assert.equal(h.session.inspect(handle)[name], undefined);
  }
});

test('wide integer units stay exact and close amount remains unknown despite unused zero', () => {
  const h = harness();
  const wideDetails = h.session.inspect(h.session.review(input())).details;
  assert.equal(wideDetails.generation, '18446744073709551615');
  assert.equal(wideDetails.nonce, '72623859790382856');
  assert.equal(wideDetails.validFromHeight, '18446744073709551614');
  assert.equal(wideDetails.validThroughHeight, '3');
  assert.equal(wideDetails.maxFeeUnits, decimalLE(wide.fields.maxFeeLEHex));
  assert.ok(BigInt(wideDetails.amountUnits) > BigInt(Number.MAX_SAFE_INTEGER));
  const closed = h.session.inspect(h.session.review(input(close))).details;
  assert.equal(
    closed.maxFeeUnits,
    '115792089237316195423570985008687907853269984665640564039457584007913129639935',
  );
  assert.equal(closed.maxUnitFeeUnits, '1');
  assert.equal(closed.amountMode, 'all_releasable');
  assert.equal(closed.amountUnits, null);
  for (const invented of [
    'balance',
    'available',
    'actualFee',
    'simulationSuccess',
    'assetSymbol',
    'amountDecimal',
  ]) {
    assert.equal(closed[invented], undefined);
  }
});

test('each of the seven expectation mismatches refuses and first clears the previous review', async (t) => {
  for (const name of [...scopeBytes, 'generation', 'nonce']) {
    await t.test(name, () => {
      const h = harness();
      const before = h.session.review(input());
      const value = input();
      if (scopeBytes.includes(name)) value.expectation[name][0] ^= 1;
      else value.expectation[name] = '1';
      error(() => h.session.review(value), 'SCOPE_MISMATCH');
      dead(h.session, before);
      assert.deepEqual(h.session.inspect(h.session.review(input())).details, expectedDetails(wide));
    });
  }
});

test('replacement raw, local source, and revision retire handles and bind only the new declaration', () => {
  const h = harness();
  const firstInput = input();
  const first = h.session.review(firstInput);
  const firstSnapshot = h.session.inspect(first);
  const secondInput = input();
  secondInput.sourceID[0] ^= 1;
  secondInput.revision = 2;
  const second = h.session.review(secondInput);
  dead(h.session, first);
  const secondSnapshot = h.session.inspect(second);
  assert.equal(secondSnapshot.revision, 2);
  assert.equal(hex(secondSnapshot.unsignedBytes), hex(firstSnapshot.unsignedBytes));
  for (const name of ['displayBindingBytes', 'accountBindingBytes', 'simulationBindingBytes']) {
    assert.notEqual(hex(secondSnapshot[name]), hex(firstSnapshot[name]));
  }
  const changed = input();
  // Recipient is outside the expectation tuple, yet must change every carrier
  // and independently decoded display. This is a different unsigned statement.
  changed.unsignedBytes[265] ^= 1;
  changed.revision = 3;
  const third = h.session.review(changed);
  dead(h.session, second);
  const thirdSnapshot = h.session.inspect(third);
  assert.notEqual(thirdSnapshot.details.recipientHex, secondSnapshot.details.recipientHex);
  assert.equal(hex(thirdSnapshot.displayBindingBytes), expectedCarrier('SFDVIEW1', changed));
  assert.equal(hex(thirdSnapshot.accountBindingBytes), expectedCarrier('SFDACCT1', changed));
  assert.equal(hex(thirdSnapshot.simulationBindingBytes), expectedCarrier('SFDNSIM1', changed));
});

test('mutating caller arrays and returned snapshots cannot alter retained exact details or bindings', () => {
  const h = harness();
  const value = input();
  const expectedRaw = hex(value.unsignedBytes);
  const expectedSource = hex(value.sourceID);
  const handle = h.session.review(value);
  const before = h.session.inspect(handle);
  value.unsignedBytes.fill(0);
  value.sourceID.fill(0);
  for (const name of scopeBytes) value.expectation[name].fill(0);
  value.expectation.generation = '0';
  value.revision = 9;
  value.expiresAtMs = 2_000;
  for (const name of [
    'unsignedBytes',
    'sourceID',
    'displayBindingBytes',
    'accountBindingBytes',
    'simulationBindingBytes',
  ]) {
    before[name].fill(0);
  }
  const after = h.session.inspect(handle);
  assert.equal(hex(after.unsignedBytes), expectedRaw);
  assert.equal(hex(after.sourceID), expectedSource);
  assert.deepEqual(after.details, expectedDetails(wide));
  assert.equal(after.revision, 1);
  assert.equal(after.expiresAtMs, 1_500);
  for (const name of [
    'unsignedBytes',
    'sourceID',
    'displayBindingBytes',
    'accountBindingBytes',
    'simulationBindingBytes',
  ]) {
    assert.notEqual(after[name], before[name]);
    assert.equal(hex(after[name]), hex(h.session.inspect(handle)[name]));
  }
});

test('expectation descriptor traps cannot replace bytes already independently decoded', () => {
  const h = harness();
  const value = input();
  const expected = {
    display: expectedCarrier('SFDVIEW1', value),
    account: expectedCarrier('SFDACCT1', value),
    simulation: expectedCarrier('SFDNSIM1', value),
  };
  let mutated = false;
  value.expectation = new Proxy(value.expectation, {
    getOwnPropertyDescriptor(target, name) {
      if (!mutated) {
        mutated = true;
        value.unsignedBytes.fill(0);
      }
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
  });
  const got = h.session.inspect(h.session.review(value));
  assert.equal(mutated, true);
  assert.equal(hex(got.unsignedBytes), wide.rawHex);
  assert.deepEqual(got.details, expectedDetails(wide));
  assert.equal(hex(got.displayBindingBytes), expected.display);
  assert.equal(hex(got.accountBindingBytes), expected.account);
  assert.equal(hex(got.simulationBindingBytes), expected.simulation);
});

test('inherited typed-array iterator changes cannot supply raw or display bytes', () => {
  const h = harness();
  const value = input();
  const prototype = Object.getPrototypeOf(Uint8Array.prototype);
  const iterator = Object.getOwnPropertyDescriptor(prototype, Symbol.iterator);
  let got;
  try {
    Object.defineProperty(prototype, Symbol.iterator, {
      configurable: true,
      value() {
        throw new Error('PRIVATE_CALLER_TEXT');
      },
    });
    got = h.session.inspect(h.session.review(value));
  } finally {
    Object.defineProperty(prototype, Symbol.iterator, iterator);
  }
  assert.equal(hex(got.unsignedBytes), wide.rawHex);
  assert.deepEqual(got.details, expectedDetails(wide));
  assert.equal(hex(got.displayBindingBytes), expectedCarrier('SFDVIEW1', value));
  assert.equal(hex(got.accountBindingBytes), expectedCarrier('SFDACCT1', value));
  assert.equal(hex(got.simulationBindingBytes), expectedCarrier('SFDNSIM1', value));
});

test('ambient inherited length tampering fails closed and never publishes forged display or a new handle', () => {
  const h = harness();
  const before = h.session.review(input());
  const value = input();
  const prototype = Object.getPrototypeOf(Uint8Array.prototype);
  const length = Object.getOwnPropertyDescriptor(prototype, 'length');
  let handle;
  let failure;
  // This changes a global intrinsic outside the own-input host contract. The
  // old codec's post-snapshot length access may throw; require fixed refusal,
  // never a second raw/display interpretation or preservation of old review.
  try {
    Object.defineProperty(prototype, 'length', {
      configurable: true,
      get() {
        throw new Error('PRIVATE_CALLER_TEXT');
      },
    });
    try {
      handle = h.session.review(value);
    } catch (caught) {
      failure = caught;
    }
  } finally {
    Object.defineProperty(prototype, 'length', length);
  }
  assert.equal(handle, undefined);
  assert.ok(failure instanceof AccountDeclarationReviewError);
  assert.equal(failure.name, 'AccountDeclarationReviewError');
  assert.equal(failure.code, 'REVIEW_INVALIDATED');
  assert.equal(failure.message, 'REVIEW_INVALIDATED');
  dead(h.session, before);
  assert.deepEqual(h.session.inspect(h.session.review(input())).details, expectedDetails(wide));
});

test('plain and null-prototype records pass, while extra/symbol/inherited/accessor fields never supply data', async (t) => {
  const h = harness();
  const value = Object.assign(Object.create(null), input());
  value.expectation = Object.assign(Object.create(null), value.expectation);
  const nullLimits = Object.assign(Object.create(null), defaultAuthorizationLimits());
  const separate = harness(nullLimits);
  assert.deepEqual(
    separate.session.inspect(separate.session.review(value)).details,
    expectedDetails(wide),
  );
  let getterCount = 0;
  const shapes = [
    [
      'extra',
      (v) => {
        v.trusted = true;
      },
    ],
    [
      'symbol',
      (v) => {
        v[Symbol('trusted')] = true;
      },
    ],
    [
      'missing',
      (v) => {
        delete v.revision;
      },
    ],
    ['inherited', (v) => Object.setPrototypeOf(v, { unsignedBytes: v.unsignedBytes })],
    [
      'accessor',
      (v) =>
        Object.defineProperty(v, 'unsignedBytes', {
          enumerable: true,
          get() {
            getterCount++;
            return new Uint8Array(317);
          },
        }),
    ],
    [
      'hidden',
      (v) => Object.defineProperty(v, 'sourceID', { value: v.sourceID, enumerable: false }),
    ],
  ];
  for (const [name, change] of shapes) {
    await t.test(name, () => {
      const before = h.session.review(input());
      const bad = input();
      change(bad);
      error(() => h.session.review(bad), 'HOST_INPUT');
      dead(h.session, before);
    });
  }
  assert.equal(getterCount, 0);
  for (const [name, change] of shapes) {
    if (name === 'missing' || name === 'accessor' || name === 'hidden') continue;
    const bad = input();
    const replacement = bad.expectation;
    change(replacement);
    error(() => h.session.review(bad), 'HOST_EXPECTATION');
  }
  const accessorExpectation = input();
  Object.defineProperty(accessorExpectation.expectation, 'nonce', {
    enumerable: true,
    get() {
      getterCount++;
      return '1';
    },
  });
  error(() => h.session.review(accessorExpectation), 'HOST_EXPECTATION');
  assert.equal(getterCount, 0);
});

test('factory limits shape is strict before old numerical limits and callback checks', async (t) => {
  const clock = () => 1_000;
  let gets = 0;
  for (const [name, change] of [
    [
      'extra',
      (v) => {
        v.trusted = true;
      },
    ],
    [
      'symbol',
      (v) => {
        v[Symbol('x')] = 1;
      },
    ],
    [
      'missing',
      (v) => {
        delete v.maxUnsignedBytes;
      },
    ],
    [
      'accessor',
      (v) =>
        Object.defineProperty(v, 'maxUnsignedBytes', {
          enumerable: true,
          get() {
            gets++;
            return 317;
          },
        }),
    ],
    [
      'hidden',
      (v) => Object.defineProperty(v, 'maxReviewAgeMs', { value: 120_000, enumerable: false }),
    ],
    ['inherited', (v) => Object.setPrototypeOf(v, { maxUnsignedBytes: 317 })],
  ]) {
    await t.test(name, () => {
      const value = defaultAuthorizationLimits();
      change(value);
      error(() => createAccountDeclarationReviewSession(value, clock), 'HOST_LIMITS');
    });
  }
  assert.equal(gets, 0);
  for (const key of Object.keys(defaultAuthorizationLimits())) {
    for (const invalid of [0, -1, NaN, 1.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
      error(
        () =>
          createAccountDeclarationReviewSession(
            { ...defaultAuthorizationLimits(), [key]: invalid },
            clock,
          ),
        'AUTH_INVALID_LIMITS',
      );
    }
  }
  error(
    () => createAccountDeclarationReviewSession(defaultAuthorizationLimits(), null),
    'AUTH_INVALID_CLOCK',
  );
});

test('expectation widths and canonical u64 strings are strict; none is authenticated by matching', async (t) => {
  for (const name of scopeBytes) {
    await t.test(name, () => {
      for (const length of [0, 19, 21, 31, 33]) {
        if (length === (name === 'sender' ? 20 : 32)) continue;
        const value = input();
        value.expectation[name] = new Uint8Array(length);
        error(() => harness().session.review(value), 'HOST_EXPECTATION');
      }
    });
  }
  for (const name of ['generation', 'nonce']) {
    for (const invalid of [
      0,
      1n,
      null,
      '',
      '-1',
      '+1',
      '01',
      '1.0',
      '18446744073709551616',
      '1 '.repeat(50),
    ]) {
      const value = input();
      value.expectation[name] = invalid;
      error(() => harness().session.review(value), 'HOST_EXPECTATION');
    }
  }
  const h = harness();
  assert.equal(h.session.inspect(h.session.review(input())).trust, 'unverified_declaration');
});

test('source and expectation carriers reject Buffer, subclass, proxy, foreign, shared and resizable bytes', async (t) => {
  class ForeignBytes extends Uint8Array {}
  const cases = [
    ['buffer', () => Buffer.alloc(32)],
    ['subclass', () => new ForeignBytes(32)],
    ['proxy', () => new Proxy(new Uint8Array(32), {})],
    ['foreign', () => vm.runInNewContext('new Uint8Array(32)')],
    ['wrong-width', () => new Uint8Array(31)],
    ['shadow-length', () => Object.defineProperty(new Uint8Array(32), 'length', { value: 32 })],
    [
      'shadow-method',
      () =>
        Object.defineProperty(new Uint8Array(32), 'set', {
          value() {
            throw new Error('PRIVATE_CALLER_TEXT');
          },
        }),
    ],
  ];
  if (typeof SharedArrayBuffer === 'function')
    cases.push(['shared', () => new Uint8Array(new SharedArrayBuffer(32))]);
  if (typeof ArrayBuffer.prototype.resize === 'function')
    cases.push(['resizable', () => new Uint8Array(new ArrayBuffer(32, { maxByteLength: 64 }))]);
  if (typeof structuredClone === 'function')
    cases.push([
      'detached',
      () => {
        const b = new ArrayBuffer(32);
        const v = new Uint8Array(b);
        structuredClone(b, { transfer: [b] });
        return v;
      },
    ]);
  for (const [name, make] of cases) {
    await t.test(name, () => {
      const value = input();
      value.sourceID = make();
      error(() => harness().session.review(value), 'HOST_SOURCE');
      const expected = input();
      expected.expectation.networkID = make();
      error(() => harness().session.review(expected), 'HOST_EXPECTATION');
    });
  }
});

test('raw codec runs before expectation/source and budget refusal precedes own-byte metadata', () => {
  const h = harness();
  let gets = 0;
  const before = h.session.review(input());
  const value = input();
  value.unsignedBytes = Object.defineProperty(new Uint8Array(318), 'privateTag', {
    enumerable: true,
    get() {
      gets++;
      throw new Error('PRIVATE_CALLER_TEXT');
    },
  });
  value.expectation = null;
  value.sourceID = null;
  error(() => h.session.review(value), 'RAW_LIMIT_INPUT');
  dead(h.session, before);
  assert.equal(gets, 0);
  const restricted = harness({ ...defaultAuthorizationLimits(), maxUnsignedBytes: 316 });
  error(() => restricted.session.review(input()), 'RAW_LIMIT_INPUT');
  const wrong = input();
  wrong.unsignedBytes[0] ^= 1;
  wrong.expectation = null;
  error(() => h.session.review(wrong), 'RAW_DOMAIN');
  for (const key of ['maxEvidenceBytes', 'maxAccountContextBytes']) {
    const tight = harness({ ...defaultAuthorizationLimits(), [key]: 362 });
    error(() => tight.session.review(input()), 'AUTH_INVALID_PREPARATION');
  }
});

test('invalid revision, expiry, lifetime and malformed raw all consume old review without granting a new one', async (t) => {
  for (const [name, change, code] of [
    [
      'revision',
      (v) => {
        v.revision = 0;
      },
      'AUTH_INVALID_PREPARATION',
    ],
    [
      'expiry-scalar',
      (v) => {
        v.expiresAtMs = '1500';
      },
      'AUTH_INVALID_PREPARATION',
    ],
    [
      'expired',
      (v) => {
        v.expiresAtMs = 1_000;
      },
      'AUTH_EXPIRED',
    ],
    [
      'too-old',
      (v) => {
        v.expiresAtMs = 121_001;
      },
      'AUTH_INVALID_PREPARATION',
    ],
    [
      'truncated',
      (v) => {
        v.unsignedBytes = v.unsignedBytes.slice(0, -1);
      },
      'RAW_TRUNCATED',
    ],
    [
      'host',
      (v) => {
        v.unsignedBytes = Buffer.from(v.unsignedBytes);
      },
      'RAW_HOST_BYTES',
    ],
  ]) {
    await t.test(name, () => {
      const h = harness();
      const before = h.session.review(input());
      const value = input();
      change(value);
      error(() => h.session.review(value), code);
      dead(h.session, before);
    });
  }
});

test('opaque handles cannot be forged, cloned, serialized or used across sessions', () => {
  const h = harness();
  const other = harness();
  const handle = h.session.review(input());
  for (const forged of [
    null,
    undefined,
    0,
    true,
    {},
    Object.create(null),
    Object.create(handle),
    { ...handle },
    JSON.parse(JSON.stringify(handle)),
  ]) {
    dead(h.session, forged);
  }
  dead(other.session, handle);
  assert.deepEqual(h.session.inspect(handle).details, expectedDetails(wide));
});

test('all lifecycle invalidations remove old review and returning foreground never restores it', async (t) => {
  for (const reason of [
    'preparation-changed',
    'account-changed',
    'network-changed',
    'cancelled',
    'background',
    'reset',
  ]) {
    await t.test(reason, () => {
      const h = harness();
      const handle = h.session.review(input());
      h.session.invalidate(reason);
      h.session.setForeground(true);
      dead(h.session, handle);
      assert.equal(h.session.inspect(h.session.review(input())).signing, 'unavailable');
    });
  }
  const h = harness();
  const handle = h.session.review(input());
  h.session.setForeground(false);
  h.session.setForeground(true);
  dead(h.session, handle);
  const before = h.session.review(input());
  error(() => h.session.invalidate('PRIVATE_CALLER_TEXT'), 'AUTH_INVALID_INVALIDATION_REASON');
  dead(h.session, before);
  error(() => h.session.setForeground('true'), 'AUTH_NOT_FOREGROUND');
  const background = createAccountDeclarationReviewSession(
    defaultAuthorizationLimits(),
    () => 1_000,
  );
  error(() => background.review(input()), 'AUTH_NOT_FOREGROUND');
});

test('inspect expiry boundary and clock failures latch closure rather than silently restoring handles', async (t) => {
  const h = harness();
  const handle = h.session.review(input());
  h.setTime(1_499);
  assert.equal(h.session.inspect(handle).expiresAtMs, 1_500);
  h.setTime(1_500);
  error(() => h.session.inspect(handle), 'AUTH_EXPIRED');
  dead(h.session, handle);
  for (const [name, value, code] of [
    ['rollback', 999, 'AUTH_CLOCK_ROLLBACK'],
    ['negative', -1, 'AUTH_INVALID_CLOCK'],
    ['nan', NaN, 'AUTH_INVALID_CLOCK'],
    ['fraction', 1_000.5, 'AUTH_INVALID_CLOCK'],
    ['unsafe', Number.MAX_SAFE_INTEGER + 1, 'AUTH_INVALID_CLOCK'],
  ]) {
    await t.test(name, () => {
      const local = harness();
      const prior = local.session.review(input());
      local.setTime(value);
      error(() => local.session.inspect(prior), code);
      local.setTime(1_100);
      error(() => local.session.review(input()), 'AUTH_INVALID_CLOCK');
      dead(local.session, prior);
    });
  }
  let throws = false;
  const throwing = createAccountDeclarationReviewSession(defaultAuthorizationLimits(), () => {
    if (throws) throw new Error('PRIVATE_CALLER_TEXT');
    return 1_000;
  });
  throwing.setForeground(true);
  const prior = throwing.review(input());
  throws = true;
  error(() => throwing.inspect(prior), 'AUTH_INVALID_CLOCK');
  throws = false;
  error(() => throwing.review(input()), 'AUTH_INVALID_CLOCK');
});

test('host proxy exceptions are sanitized and invalidation during input traps cannot resurrect state', () => {
  const h = harness();
  const before = h.session.review(input());
  error(
    () =>
      h.session.review(
        new Proxy(input(), {
          ownKeys() {
            throw new Error('PRIVATE_CALLER_TEXT');
          },
        }),
      ),
    'HOST_INPUT',
  );
  dead(h.session, before);
  let invalidated = false;
  const trapped = new Proxy(input(), {
    getOwnPropertyDescriptor(target, name) {
      if (!invalidated) {
        invalidated = true;
        h.session.invalidate('cancelled');
      }
      return Reflect.getOwnPropertyDescriptor(target, name);
    },
  });
  error(() => h.session.review(trapped), 'REVIEW_INVALIDATED');
  assert.equal(invalidated, true);
  assert.equal(h.session.inspect(h.session.review(input())).trust, 'unverified_declaration');
});

test('nested review or inspect during host traps is refused and leaves neither old nor nested review live', () => {
  for (const operation of ['review', 'inspect']) {
    const h = harness();
    const before = h.session.review(input());
    let inner;
    let invoked = false;
    const trapped = new Proxy(input(), {
      getOwnPropertyDescriptor(target, name) {
        if (!invoked) {
          invoked = true;
          inner = error(
            () => (operation === 'review' ? h.session.review(input()) : h.session.inspect(before)),
            'REENTRANT',
          );
        }
        return Reflect.getOwnPropertyDescriptor(target, name);
      },
    });
    error(() => h.session.review(trapped), 'REVIEW_INVALIDATED');
    assert.equal(inner.code, 'REENTRANT');
    dead(h.session, before);
    assert.equal(h.session.inspect(h.session.review(input())).simulation, 'not_provided');
  }
});

test('clock callback lifecycle and nested operations cannot let outer review or inspect revive a handle', () => {
  for (const operation of ['invalidate', 'foreground', 'review', 'inspect']) {
    let session;
    let trigger = false;
    let previous;
    let nestedCode;
    session = createAccountDeclarationReviewSession(defaultAuthorizationLimits(), () => {
      if (trigger) {
        trigger = false;
        if (operation === 'invalidate') session.invalidate('account-changed');
        else if (operation === 'foreground') session.setForeground(true);
        else
          nestedCode = error(
            () => (operation === 'review' ? session.review(input()) : session.inspect(previous)),
            'REENTRANT',
          ).code;
      }
      return 1_000;
    });
    session.setForeground(true);
    previous = session.review(input());
    trigger = true;
    error(() => session.inspect(previous), ['REVIEW_INVALIDATED', 'AUTH_INVALID_REVIEW']);
    dead(session, previous);
    if (operation === 'review' || operation === 'inspect') assert.equal(nestedCode, 'REENTRANT');
    const fresh = session.review(input());
    trigger = true;
    error(() => session.review(input()), ['REVIEW_INVALIDATED', 'AUTH_INVALID_REVIEW']);
    dead(session, fresh);
  }
});
