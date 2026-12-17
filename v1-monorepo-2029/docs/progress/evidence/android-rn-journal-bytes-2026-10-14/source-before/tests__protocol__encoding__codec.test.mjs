import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { CodecError, decode, encode, fromJsonValue, HARD_LIMITS, toJsonValue } from './codec.mjs';

const vectors = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url), 'utf8'));
const fromHex = (hex) => new Uint8Array(Buffer.from(hex, 'hex'));
const hexOf = (bytes) => Buffer.from(bytes).toString('hex');
const rejects = (operation, code) =>
  assert.throws(operation, (error) => error instanceof CodecError && error.code === code);

test('literal fixtures have unique identifiers and strict nonempty expectations', () => {
  assert.equal(vectors.format, 'superfast.f2.literal-vectors.v1');
  assert.ok(vectors.valid.length > 0 && vectors.invalid.length > 0);
  const ids = [...vectors.valid, ...vectors.invalid].map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const item of vectors.valid) {
    assert.equal(typeof item.hex, 'string');
    assert.match(item.hex, /^(?:[0-9a-f]{2})*$/);
    assert.ok(Object.hasOwn(item, 'value'));
  }
  for (const item of vectors.invalid) {
    assert.match(item.errorCode, /^[A-Z][A-Z0-9_]*$/);
    assert.ok(['encode', 'decode', 'fromJsonValue'].includes(item.operation));
    assert.ok(Object.hasOwn(item, item.operation === 'decode' ? 'hex' : 'value'));
  }
});

for (const vector of vectors.valid) {
  test(`literal valid: ${vector.id}`, () => {
    const value = fromJsonValue(vector.schema, vector.value, vector.limits);
    assert.equal(hexOf(encode(vector.schema, value, vector.limits)), vector.hex);
    // Decode the independent literal, rather than the result of the encoder.
    assert.deepEqual(
      toJsonValue(decode(vector.schema, fromHex(vector.hex), vector.limits)),
      vector.value,
    );
  });
}

for (const vector of vectors.invalid) {
  test(`literal reject: ${vector.id}`, () => {
    rejects(() => {
      if (vector.operation === 'decode') {
        decode(vector.schema, fromHex(vector.hex), vector.limits);
      } else if (vector.operation === 'fromJsonValue') {
        fromJsonValue(vector.schema, vector.value, vector.limits);
      } else {
        encode(
          vector.schema,
          fromJsonValue(vector.schema, vector.value, vector.limits),
          vector.limits,
        );
      }
    }, vector.errorCode);
  });
}

test('all unsupported Boolean and Option discriminants reject, including wrapped roots', () => {
  for (let tag = 2; tag <= 255; tag += 1) {
    rejects(() => decode('bool', Uint8Array.of(tag)), 'TAG');
    rejects(() => decode({ type: 'option', value: 'unit' }, Uint8Array.of(tag)), 'TAG');
  }
  rejects(() => decode({ type: 'option', value: 'bool' }, Uint8Array.of(1, 2)), 'TAG');
  rejects(() => decode({ type: 'enum', variants: ['bool'] }, Uint8Array.of(0, 2)), 'TAG');
});

test('direct integer domains reject negative zero, nonfinite values, wrong JS types and signed BigInt', () => {
  for (const value of [NaN, Infinity, -Infinity, 0.5, 9007199254740992, 1n, null]) {
    rejects(() => encode('u32', value), 'TYPE');
  }
  rejects(() => encode('u8', -0), 'RANGE');
  rejects(() => encode('u64', -1n), 'RANGE');
  rejects(() => encode('u128', 1n << 128n), 'RANGE');
  rejects(() => encode('u64', '9007199254740993'), 'TYPE');
  rejects(() => encode('bool', new Boolean(true)), 'TYPE');
});

test('output, decoded collections and source storage do not alias', () => {
  const source = Uint8Array.of(1, 2, 3);
  const encoded = encode('bytes', source);
  source[0] = 9;
  assert.equal(hexOf(encoded), '03000000010203');
  const decoded = decode('bytes', encoded);
  encoded[4] = 8;
  assert.equal(hexOf(decoded), '010203');
  decoded[1] = 7;
  assert.equal(hexOf(encoded), '03000000080203');
  const fixedInput = Uint8Array.of(4, 5);
  const fixed = decode({ type: 'fixedbytes', length: 2 }, fixedInput);
  fixedInput[0] = 6;
  assert.equal(hexOf(fixed), '0405');
});

test('hidden fields, symbols, accessor values and exotic prototypes reject without invoking getters', () => {
  const option = { type: 'option', value: 'bool' };
  let calls = 0;
  const accessor = Object.defineProperty({}, 'some', {
    enumerable: true,
    get() {
      calls += 1;
      return calls === 1 ? false : 'not a bool';
    },
  });
  rejects(() => encode(option, accessor), 'TYPE');
  const stringAccessor = Object.defineProperty({}, 'some', {
    enumerable: true,
    get() {
      calls += 1;
      return calls === 1 ? 'aaa' : '\ud800';
    },
  });
  rejects(() => encode({ type: 'option', value: 'string' }, stringAccessor), 'TYPE');
  const hidden = Object.defineProperty({ some: false }, 'extra', { value: 1 });
  rejects(() => encode(option, hidden), 'TYPE');
  rejects(() => encode(option, { some: false, [Symbol('extra')]: 1 }), 'TYPE');
  const nullPrototype = Object.assign(Object.create(null), { some: false });
  rejects(() => encode(option, nullPrototype), 'TYPE');
  const schemaGetter = Object.defineProperty({}, 'type', {
    get() {
      calls += 1;
      return 'option';
    },
  });
  rejects(() => encode(schemaGetter, null), 'SCHEMA');
  const inherited = Object.create({
    get type() {
      calls += 1;
      return 'option';
    },
  });
  rejects(() => encode(inherited, null), 'SCHEMA');
  const limitsGetter = Object.defineProperty({}, 'maxOutputBytes', {
    enumerable: true,
    get() {
      calls += 1;
      return 10;
    },
  });
  rejects(() => encode('u8', 1, limitsGetter), 'LIMIT_CONFIG');
  assert.equal(calls, 0);
});

test('Proxy inputs reject before reading any traps', () => {
  let calls = 0;
  const proxied = (value) =>
    new Proxy(value, {
      get() {
        calls += 1;
        throw new Error('unexpected trap');
      },
      getPrototypeOf() {
        calls += 1;
        throw new Error('unexpected trap');
      },
      ownKeys() {
        calls += 1;
        throw new Error('unexpected trap');
      },
    });
  rejects(() => encode(proxied({ type: 'option', value: 'bool' }), null), 'SCHEMA');
  rejects(() => encode({ type: 'option', value: 'bool' }, proxied({ some: true })), 'TYPE');
  rejects(() => encode('bool', true, proxied({ maxOutputBytes: 1 })), 'LIMIT_CONFIG');
  rejects(() => decode('u8', proxied(Uint8Array.of(1))), 'TYPE');
  rejects(
    () => encode({ type: 'enum', variants: proxied(['unit']) }, { index: 0, value: null }),
    'SCHEMA',
  );
  rejects(() => fromJsonValue('u64', proxied({ decimal: '1' })), 'VALUE_JSON');
  assert.equal(calls, 0);
});

test('byte arrays reject subclass, Buffer, own shadow methods, shared and detached memory', () => {
  class DerivedBytes extends Uint8Array {}
  rejects(() => decode('u8', new DerivedBytes([1])), 'TYPE');
  rejects(() => decode('u8', Buffer.from([1])), 'TYPE');
  for (const key of ['length', 'subarray', 'slice', 'buffer', 'byteOffset']) {
    const input = Uint8Array.of(1);
    Object.defineProperty(input, key, { value: key === 'length' ? 0 : () => Uint8Array.of(0) });
    rejects(() => decode('u8', input), 'TYPE');
    rejects(() => encode('bytes', input), 'TYPE');
  }
  rejects(() => decode('u8', new Uint8Array(new SharedArrayBuffer(1))), 'TYPE');
  const detached = Uint8Array.of(1);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  rejects(() => decode('u8', detached), 'TYPE');
});

test('enum schema arrays are dense, bounded, data-only and reject undeclared properties', () => {
  for (const variants of [new Array(1), Object.assign(['unit'], { extra: 1 })]) {
    rejects(() => encode({ type: 'enum', variants }, { index: 0, value: null }), 'SCHEMA');
  }
  let calls = 0;
  const accessor = ['unit'];
  Object.defineProperty(accessor, '0', {
    get() {
      calls += 1;
      return 'unit';
    },
  });
  rejects(() => encode({ type: 'enum', variants: accessor }, { index: 0, value: null }), 'SCHEMA');
  assert.equal(calls, 0);
  const maximum = Array(HARD_LIMITS.maxEnumVariants).fill('unit');
  assert.equal(
    hexOf(encode({ type: 'enum', variants: maximum }, { index: 63, value: null })),
    '3f',
  );
  rejects(() => decode({ type: 'enum', variants: maximum }, Uint8Array.of(64)), 'TAG');
  rejects(
    () => encode({ type: 'enum', variants: [...maximum, 'unit'] }, { index: 0, value: null }),
    'SCHEMA',
  );
});

test('resource bounds reject before declared huge payload traversal and cannot be enlarged', () => {
  rejects(() => decode('unit', new Uint8Array(HARD_LIMITS.maxInputBytes + 1)), 'LIMIT_INPUT');
  rejects(
    () => encode('bytes', new Uint8Array(HARD_LIMITS.maxCollectionBytes + 1)),
    'LIMIT_COLLECTION',
  );
  rejects(() => encode('string', 'A'.repeat(HARD_LIMITS.maxStringBytes + 1)), 'LIMIT_STRING');
  assert.equal(
    encode('bytes', new Uint8Array(HARD_LIMITS.maxCollectionBytes)).length,
    HARD_LIMITS.maxCollectionBytes + 4,
  );
  assert.equal(
    encode('string', 'A'.repeat(HARD_LIMITS.maxStringBytes)).length,
    HARD_LIMITS.maxStringBytes + 4,
  );
  rejects(() => decode('bytes', Uint8Array.of(255, 255, 255, 255)), 'LIMIT_COLLECTION');
  rejects(() => decode('string', Uint8Array.of(255, 255, 255, 255)), 'LIMIT_STRING');
  rejects(() => encode('u8', 1, { maxOutputBytes: 0 }), 'LIMIT_OUTPUT');
  rejects(() => decode('u8', Uint8Array.of(1), { maxInputBytes: 0 }), 'LIMIT_INPUT');
  for (const key of Object.keys(HARD_LIMITS)) {
    rejects(() => encode('unit', null, { [key]: HARD_LIMITS[key] + 1 }), 'LIMIT_CONFIG');
  }
  rejects(() => fromJsonValue('u128', { decimal: '1'.repeat(1000) }), 'RANGE');
  rejects(
    () => fromJsonValue('bytes', { hexBytes: 'aa'.repeat(HARD_LIMITS.maxCollectionBytes + 1) }),
    'LIMIT_COLLECTION',
  );
});

test('report CLI rejects source-like, wrong-case and out-of-batch outputs before tests or writes', () => {
  const vectorPath = new URL('./vectors.json', import.meta.url);
  const before = createHash('sha256').update(readFileSync(vectorPath)).digest('hex');
  for (const target of [
    'tests/protocol/encoding/VECTORS.json',
    'package.json',
    'docs/progress/evidence/f2-codec-2026-10-12/sources.json',
    'docs/progress/evidence/f2-codec-2026-10-12/FINAL-node.json',
    '../outside-node.json',
  ]) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./run.mjs', import.meta.url)), '--output', target],
      { encoding: 'utf8', timeout: 5000, windowsHide: true },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /report must be/);
    assert.equal(result.stdout, '');
  }
  assert.equal(createHash('sha256').update(readFileSync(vectorPath)).digest('hex'), before);
});
