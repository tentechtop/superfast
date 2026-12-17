const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const vm = require('node:vm');
const { test } = require('node:test');
const projection = require(
  process.env.SUPERFAST_ACCOUNT_PROJECTION_MODULE ||
    '../.build/shared/wallet-ui/src/accountProjection.js',
);
const facts = JSON.parse(
  fs.readFileSync('tests/vectors/transactions/account-plan-v0.1.json', 'utf8'),
);
const clone = (value) => JSON.parse(JSON.stringify(value));
const bytes = (value) => Uint8Array.from(Buffer.from(value, 'hex'));
const hex = (value) => Buffer.from(value).toString('hex');
const seed = facts.cases.find((entry) => entry.id === 'transfer-new-recipient');
const plan = (entry) =>
  projection.calculateDeclaredAccountProjection(
    bytes(entry.rawHex),
    { scope: entry.scope, sender: entry.sender, recipient: entry.recipient },
    entry.parameters,
  );
function error(action, expected) {
  assert.throws(action, (failure) => {
    assert.ok(failure instanceof projection.AccountProjectionError);
    assert.equal(failure.name, 'AccountProjectionError');
    assert.equal(failure.code, expected);
    assert.equal(failure.message, expected);
    assert.ok(!failure.message.includes('PRIVATE_PROJECTION_TEXT'));
    return true;
  });
}
function frozenTree(value) {
  if (value === null || typeof value !== 'object') return;
  assert.equal(Object.getPrototypeOf(value), Object.prototype);
  assert.ok(Object.isFrozen(value));
  assert.ok(!ArrayBuffer.isView(value));
  for (const nested of Object.values(value)) frozenTree(nested);
}
function boundaries(value) {
  assert.equal(value.meaning, 'candidate_plan');
  assert.equal(value.trust, 'unverified_given_state');
  assert.equal(value.applied, false);
  assert.equal(value.signatureVerified, false);
}

test('new TS consumer matches all 75 unchanged independent plan facts completely', async (t) => {
  assert.equal(facts.contract, 'account-plan-candidate/0.1.0');
  assert.equal(facts.candidateOnly, true);
  assert.equal(facts.cases.length, 75);
  for (const original of facts.cases)
    await t.test(original.id, () => {
      const entry = clone(original);
      const before = clone(entry);
      if (entry.expected.ok) {
        const got = plan(entry);
        assert.deepEqual(got, entry.expected.projection);
        frozenTree(got);
        boundaries(got);
      } else error(() => plan(entry), entry.expected.errorCode);
      assert.deepEqual(entry, before, 'given declarations are never applied or mutated');
    });
});

test('new classifier matches all 16 unchanged account metadata and minimum facts', async (t) => {
  assert.equal(facts.classifications.length, 16);
  for (const original of facts.classifications)
    await t.test(original.id, () => {
      const entry = clone(original);
      const before = clone(entry);
      if (entry.expected.ok)
        assert.equal(
          projection.classifyDeclaredAccount(entry.account, entry.minimumBalanceLEHex),
          entry.expected.class,
        );
      else
        error(
          () => projection.classifyDeclaredAccount(entry.account, entry.minimumBalanceLEHex),
          entry.expected.errorCode,
        );
      assert.deepEqual(entry, before);
    });
});

test('projection contains exactly frozen value copies, no raw/state aliases or funds capability', () => {
  const entry = clone(seed);
  const raw = bytes(entry.rawHex);
  const given = { scope: entry.scope, sender: entry.sender, recipient: entry.recipient };
  const first = projection.calculateDeclaredAccountProjection(raw, given, entry.parameters);
  const second = projection.calculateDeclaredAccountProjection(raw, given, entry.parameters);
  assert.deepEqual(first, seed.expected.projection);
  assert.notEqual(first, second);
  for (const name of [
    'scope',
    'parameters',
    'senderBefore',
    'senderAfter',
    'recipientBefore',
    'recipientAfter',
  ]) {
    assert.notEqual(first[name], second[name]);
    assert.notEqual(first[name], given.scope);
    assert.notEqual(first[name], given.sender);
    assert.notEqual(first[name], given.recipient);
    assert.notEqual(first[name], entry.parameters);
  }
  raw.fill(0);
  given.scope.height = '101';
  given.sender.balanceLEHex = 'ff'.repeat(32);
  given.recipient.nextNonce = '99';
  entry.parameters.transferUnits = '4';
  assert.deepEqual(first, seed.expected.projection);
  frozenTree(first);
  for (const name of [
    'Apply',
    'Commit',
    'confirm',
    'consume',
    'Sign',
    'sign',
    'submit',
    'permit',
    'trusted',
  ])
    assert.equal(first[name], undefined);
  assert.equal(Object.hasOwn(projection, 'accountAmounts'), false);
});

function changedHost(value, mode) {
  if (mode === 'extra') return { ...value, verified: true };
  if (mode === 'symbol') return { ...value, [Symbol('PRIVATE_PROJECTION_TEXT')]: 1 };
  if (mode === 'prototype') return Object.create(value);
  if (mode === 'array') return Object.assign([], value);
  const out = { ...value };
  const name = Object.keys(out)[0];
  if (mode === 'getter')
    Object.defineProperty(out, name, {
      enumerable: true,
      get() {
        assert.fail('projection host accessor must not be invoked');
      },
    });
  if (mode === 'hidden') Object.defineProperty(out, name, { value: out[name], enumerable: false });
  if (mode === 'missing') delete out[name];
  return out;
}
test('strict given/scope/account/parameters records reject aliases, extras and accessors', async (t) => {
  for (const location of ['given', 'scope', 'sender', 'recipient', 'parameters'])
    for (const mode of ['extra', 'symbol', 'prototype', 'array', 'getter', 'hidden', 'missing'])
      await t.test(`${location}/${mode}`, () => {
        const entry = clone(seed);
        let given = { scope: entry.scope, sender: entry.sender, recipient: entry.recipient };
        let parameters = entry.parameters;
        if (location === 'given') given = changedHost(given, mode);
        else if (location === 'parameters') parameters = changedHost(parameters, mode);
        else given[location] = changedHost(given[location], mode);
        error(
          () =>
            projection.calculateDeclaredAccountProjection(bytes(entry.rawHex), given, parameters),
          {
            given: 'HOST_GIVEN',
            scope: 'HOST_SCOPE',
            sender: 'HOST_ACCOUNT',
            recipient: 'HOST_ACCOUNT',
            parameters: 'HOST_PARAMETERS',
          }[location],
        );
      });
});

test('strict hexadecimal and u64 host values reject coercion, prefixes, uppercase and unsafe forms', async (t) => {
  const cases = [
    ['scope/networkIDHex', 'AA'.repeat(32), 'HOST_SCOPE'],
    ['scope/chainIDLEHex', `0x${'22'.repeat(32)}`, 'HOST_SCOPE'],
    ['scope/genesisHashHex', '33'.repeat(31), 'HOST_SCOPE'],
    [
      'scope/rulesDigestHex',
      {
        toString() {
          assert.fail('scope coercion');
        },
      },
      'HOST_SCOPE',
    ],
    ['scope/height', '0100', 'HOST_SCOPE'],
    ['scope/height', '18446744073709551616', 'HOST_SCOPE'],
    ['scope/height', 100, 'HOST_SCOPE'],
    ['sender/addressHex', 'AA'.repeat(20), 'HOST_ACCOUNT'],
    ['sender/balanceLEHex', 'e8'.repeat(33), 'HOST_ACCOUNT'],
    ['sender/nextNonce', '+7', 'HOST_ACCOUNT'],
    ['sender/generation', '2e0', 'HOST_ACCOUNT'],
    ['sender/category', 1.25, 'HOST_ACCOUNT'],
    ['sender/presence', 256, 'HOST_ACCOUNT'],
    ['recipient/nextNonce', '-0', 'HOST_ACCOUNT'],
    ['parameters/minimumBalanceLEHex', '6400', 'HOST_PARAMETERS'],
    ['parameters/unitPriceLEHex', 'FF'.repeat(32), 'HOST_PARAMETERS'],
    ['parameters/transferUnits', 3, 'HOST_PARAMETERS'],
    ['parameters/closeUnits', ' 5', 'HOST_PARAMETERS'],
    ['parameters/maxValidSpan', '20.0', 'HOST_PARAMETERS'],
    ['parameters/maxTxUnits', '18446744073709551616', 'HOST_PARAMETERS'],
  ];
  for (const [location, value, expected] of cases)
    await t.test(`${location}/${typeof value}`, () => {
      const entry = clone(seed);
      const [record, field] = location.split('/');
      entry[record][field] = value;
      error(() => plan(entry), expected);
    });
});

test('hexadecimal and u64 host validators reject every trailing JS line terminator', async (t) => {
  const terminators = [
    ['LF', '\n'],
    ['CR', '\r'],
    ['LS', '\u2028'],
    ['PS', '\u2029'],
  ];
  for (const [label, terminator] of terminators) {
    for (const [record, field, expected] of [
      ['scope', 'networkIDHex', 'HOST_SCOPE'],
      ['sender', 'addressHex', 'HOST_ACCOUNT'],
      ['parameters', 'minimumBalanceLEHex', 'HOST_PARAMETERS'],
    ])
      await t.test(`hex/${record}/${label}`, () => {
        const entry = clone(seed);
        // Keep the exact carrier width. A JS $ anchor may accept the final
        // terminator unless the validator checks the complete character set.
        entry[record][field] = entry[record][field].slice(0, -1) + terminator;
        error(() => plan(entry), expected);
      });
    for (const [record, field, expected] of [
      ['scope', 'height', 'HOST_SCOPE'],
      ['sender', 'nextNonce', 'HOST_ACCOUNT'],
      ['parameters', 'transferUnits', 'HOST_PARAMETERS'],
    ])
      await t.test(`u64/${record}/${label}`, () => {
        const entry = clone(seed);
        entry[record][field] += terminator;
        error(() => plan(entry), expected);
      });
    await t.test(`minimum/${label}`, () => {
      const minimum = seed.parameters.minimumBalanceLEHex.slice(0, -1) + terminator;
      error(() => projection.classifyDeclaredAccount(clone(seed.sender), minimum), 'HOST_MINIMUM');
    });
  }
});

test('null-prototype own data records are accepted without relaxing strict input values', () => {
  const entry = clone(seed);
  const nullRecord = (value) => Object.assign(Object.create(null), value);
  const got = projection.calculateDeclaredAccountProjection(
    bytes(entry.rawHex),
    nullRecord({
      scope: nullRecord(entry.scope),
      sender: nullRecord(entry.sender),
      recipient: nullRecord(entry.recipient),
    }),
    nullRecord(entry.parameters),
  );
  assert.deepEqual(got, seed.expected.projection);
  frozenTree(got);
});

test('classifier minimum has its own fixed host error and never coerces caller objects', async (t) => {
  for (const value of [
    null,
    100,
    '0x' + '00'.repeat(32),
    'AA'.repeat(32),
    '00',
    {
      toString() {
        assert.fail('minimum coercion');
      },
    },
  ])
    await t.test(typeof value, () =>
      error(() => projection.classifyDeclaredAccount(clone(seed.sender), value), 'HOST_MINIMUM'),
    );
  const malformed = changedHost(seed.sender, 'getter');
  error(
    () => projection.classifyDeclaredAccount(malformed, seed.parameters.minimumBalanceLEHex),
    'HOST_ACCOUNT',
  );
});

test('raw declaration carrier uses the existing bounded strict decoder rather than host display fields', () => {
  const entry = clone(seed);
  const given = { scope: entry.scope, sender: entry.sender, recipient: entry.recipient };
  error(
    () =>
      projection.calculateDeclaredAccountProjection(
        Buffer.from(entry.rawHex, 'hex'),
        given,
        entry.parameters,
      ),
    'RAW_HOST_BYTES',
  );
  error(
    () =>
      projection.calculateDeclaredAccountProjection(new Uint8Array(318), given, entry.parameters),
    'RAW_LIMIT_INPUT',
  );
  const raw = bytes(entry.rawHex);
  Object.defineProperty(raw, 'slice', {
    value() {
      assert.fail('caller raw slice executed');
    },
  });
  error(
    () => projection.calculateDeclaredAccountProjection(raw, given, entry.parameters),
    'RAW_HOST_BYTES',
  );
});

test('unknown decoder exception codes and getters are mapped to fixed RAW_INTERNAL', async (t) => {
  const modulePath = path.resolve(
    process.env.SUPERFAST_ACCOUNT_PROJECTION_MODULE ||
      '.build/shared/wallet-ui/src/accountProjection.js',
  );
  const localRequire = createRequire(modulePath);
  const codec = localRequire('./accountIntent');
  const source = fs.readFileSync(modulePath, 'utf8');
  const cases = [
    [
      'foreign-code',
      () => ({ code: 'PRIVATE_PROJECTION_TEXT', message: 'PRIVATE_PROJECTION_TEXT' }),
      'RAW_INTERNAL',
    ],
    [
      'unknown-real-error-code',
      () => new codec.AccountIntentError('PRIVATE_PROJECTION_TEXT'),
      'RAW_INTERNAL',
    ],
    [
      'code-getter-throws',
      () =>
        Object.defineProperty(new codec.AccountIntentError('DOMAIN'), 'code', {
          get() {
            throw new Error('PRIVATE_PROJECTION_TEXT');
          },
        }),
      'RAW_INTERNAL',
    ],
    [
      'known-code-private-message',
      () => {
        const failure = new codec.AccountIntentError('DOMAIN');
        failure.message = 'PRIVATE_PROJECTION_TEXT';
        return failure;
      },
      'RAW_DOMAIN',
    ],
  ];
  for (const [name, failure, expected] of cases)
    await t.test(name, () => {
      const freshModule = { exports: {} };
      // Only the new consumer's decoder dependency is substituted. No old module
      // is edited or rerun. Shared builtins preserve its strict current-realm host
      // checks while hostile dependency error shape is exercised independently.
      vm.runInNewContext(
        source,
        {
          module: freshModule,
          exports: freshModule.exports,
          require(specifier) {
            if (specifier === './accountIntent')
              return {
                ...codec,
                decodeAccountIntent() {
                  throw failure();
                },
              };
            return localRequire(specifier);
          },
          Object,
          Reflect,
          Number,
          String,
          Array,
          ArrayBuffer,
          Uint8Array,
          Error,
          WeakMap,
          WeakSet,
          Map,
          Set,
          Math,
        },
        { filename: modulePath },
      );
      const isolated = freshModule.exports;
      const entry = clone(seed);
      assert.throws(
        () =>
          isolated.calculateDeclaredAccountProjection(
            bytes(entry.rawHex),
            {
              scope: entry.scope,
              sender: entry.sender,
              recipient: entry.recipient,
            },
            entry.parameters,
          ),
        (caught) => {
          assert.ok(caught instanceof isolated.AccountProjectionError);
          assert.equal(caught.code, expected);
          assert.equal(caught.message, expected);
          return true;
        },
      );
    });
});

// Node BigInt is an independent test oracle only. Product helpers are bounded
// byte arithmetic and must remain executable on Hermes without BigInt/Buffer.
function le(value, count = 32) {
  let current = value;
  const out = new Uint8Array(count);
  for (let index = 0; index < count; index++) {
    out[index] = Number(current & 255n);
    current >>= 8n;
  }
  assert.equal(current, 0n);
  return hex(out);
}
function wideCase() {
  const entry = clone(seed);
  const raw = bytes(entry.rawHex);
  const units = (1n << 63n) + 37n;
  const price = (1n << 127n) + 91n;
  const fee = units * price;
  const amount = (1n << 200n) + 333n;
  const senderBalance = (1n << 255n) + 123456789000n;
  const recipientBalance = (1n << 255n) + (1n << 254n) + 987654321n;
  const height = (1n << 63n) + 500n;
  const nonce = (1n << 63n) + 123n;
  const generation = (1n << 63n) + 456n;
  for (const [offset, value, count] of [
    [161, generation, 8],
    [169, nonce, 8],
    [177, height - 9n, 8],
    [185, height + 11n, 8],
    [193, fee, 32],
    [225, units, 8],
    [233, price, 32],
    [285, amount, 32],
  ])
    raw.set(bytes(le(value, count)), offset);
  entry.rawHex = hex(raw);
  entry.scope.height = height.toString();
  Object.assign(entry.sender, {
    balanceLEHex: le(senderBalance),
    nextNonce: nonce.toString(),
    generation: generation.toString(),
  });
  Object.assign(entry.recipient, {
    balanceLEHex: le(recipientBalance),
    presence: 1,
    nextNonce: '9223372036854775907',
    generation: '3',
  });
  Object.assign(entry.parameters, {
    minimumBalanceLEHex: le((1n << 128n) + 17n),
    maxTxUnits: units.toString(),
    transferUnits: units.toString(),
    unitPriceLEHex: le(price),
  });
  const expected = {
    rawHex: entry.rawHex,
    scope: clone(entry.scope),
    parameters: clone(entry.parameters),
    senderBefore: clone(entry.sender),
    senderAfter: {
      ...entry.sender,
      balanceLEHex: le(senderBalance - amount - fee),
      nextNonce: (nonce + 1n).toString(),
    },
    recipientBefore: clone(entry.recipient),
    recipientAfter: { ...entry.recipient, balanceLEHex: le(recipientBalance + amount) },
    senderClassBefore: 'active',
    senderClassAfter: 'active',
    recipientClassBefore: 'active',
    recipientClassAfter: 'active',
    unitsCharged: units.toString(),
    feeDebitLEHex: le(fee),
    transferredLEHex: le(amount),
    meaning: 'candidate_plan',
    trust: 'unverified_given_state',
    applied: false,
    signatureVerified: false,
  };
  assert.ok(senderBalance + recipientBalance > (1n << 256n) - 1n);
  assert.equal(
    senderBalance + recipientBalance,
    senderBalance - amount - fee + recipientBalance + amount + fee,
  );
  return { entry, expected };
}

test('independent wide integers retain exact u64 inputs, u256 fees, carries and pair conservation', () => {
  const { entry, expected } = wideCase();
  const got = plan(entry);
  assert.deepEqual(got, expected);
  frozenTree(got);
});

test('a 257-bit amount-plus-fee debit refuses instead of wrapping to spendable balance', () => {
  const { entry } = wideCase();
  const raw = bytes(entry.rawHex);
  raw.set(bytes('ff'.repeat(32)), 285);
  entry.rawHex = hex(raw);
  entry.sender.balanceLEHex = 'ff'.repeat(32);
  error(() => plan(entry), 'INSUFFICIENT_BALANCE');
});

test('semantic error order is independent of transaction display and later state failures', async (t) => {
  const combinations = [
    [
      'parameters-before-raw-and-account',
      'PARAMETERS',
      (entry) => {
        entry.parameters.minimumBalanceLEHex = '00'.repeat(32);
        entry.rawHex = '00';
        entry.sender.category = 1;
      },
    ],
    [
      'raw-before-account',
      'RAW_DOMAIN',
      (entry) => {
        entry.rawHex = '00' + entry.rawHex.slice(2);
        entry.sender.category = 1;
      },
    ],
    [
      'account-before-scope',
      'GIVEN_ACCOUNT',
      (entry) => {
        entry.sender.category = 1;
        entry.scope.networkIDHex = '00'.repeat(32);
      },
    ],
    [
      'scope-before-validity',
      'SCOPE_MISMATCH',
      (entry) => {
        entry.scope.networkIDHex = '00'.repeat(32);
        entry.scope.height = '111';
      },
    ],
    [
      'fee-overflow-before-max-fee',
      'FEE_OVERFLOW',
      (entry) => {
        const raw = bytes(entry.rawHex);
        raw.set(bytes('00'.repeat(32)), 193);
        raw.set(bytes('ff'.repeat(32)), 233);
        entry.rawHex = hex(raw);
        entry.parameters.unitPriceLEHex = 'ff'.repeat(32);
      },
    ],
  ];
  for (const [name, expected, change] of combinations)
    await t.test(name, () => {
      const entry = clone(seed);
      change(entry);
      error(() => plan(entry), expected);
    });
});
