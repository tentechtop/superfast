// Offline F2 primitive reference only; this is not a production protocol codec.
import { types } from 'node:util';

export const VERSION = '0.1.0';

export const HARD_LIMITS = Object.freeze({
  maxInputBytes: 65536,
  maxOutputBytes: 65536,
  maxCollectionBytes: 16384,
  maxStringBytes: 8192,
  maxFixedBytes: 16384,
  maxEnumVariants: 64,
});

const UINT_BYTES = Object.freeze({ u8: 1, u16: 2, u32: 4, u64: 8, u128: 16 });
const LEAVES = new Set([...Object.keys(UINT_BYTES), 'bool', 'bytes', 'string', 'unit']);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length').get;
const typedBuffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer').get;
const typedOffset = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'byteOffset').get;
const typedSet = Uint8Array.prototype.set;
const typedValues = Uint8Array.prototype.values;

export class CodecError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.name = 'CodecError';
    this.code = code;
  }
}

function fail(code, detail) {
  throw new CodecError(code, detail);
}

function objectWithKeys(value, keys, code, name) {
  if (
    value === null ||
    typeof value !== 'object' ||
    types.isProxy(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Reflect.ownKeys(value).length !== keys.length ||
    keys.some(
      (key) =>
        !Object.hasOwn(value, key) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), 'value'),
    )
  ) {
    fail(code, `${name} requires exactly ${keys.join(', ')}`);
  }
}

function limitsFor(supplied = {}) {
  if (
    supplied === null ||
    typeof supplied !== 'object' ||
    types.isProxy(supplied) ||
    Object.getPrototypeOf(supplied) !== Object.prototype
  ) {
    fail('LIMIT_CONFIG', 'limits must be a plain object');
  }
  const result = { ...HARD_LIMITS };
  const keys = Reflect.ownKeys(supplied);
  if (keys.length > Object.keys(HARD_LIMITS).length) fail('LIMIT_CONFIG', 'too many limit fields');
  for (const key of keys) {
    if (
      typeof key !== 'string' ||
      !Object.hasOwn(HARD_LIMITS, key) ||
      !Object.hasOwn(Object.getOwnPropertyDescriptor(supplied, key), 'value')
    ) {
      fail('LIMIT_CONFIG', 'unknown or accessor limit field');
    }
    const value = supplied[key];
    if (
      !Object.hasOwn(HARD_LIMITS, key) ||
      !Number.isSafeInteger(value) ||
      value < (key === 'maxEnumVariants' ? 1 : 0) ||
      value > HARD_LIMITS[key]
    ) {
      fail('LIMIT_CONFIG', `invalid or increased ${key}`);
    }
    result[key] = value;
  }
  return result;
}

function leafSchema(schema, limits) {
  if (typeof schema === 'string' && LEAVES.has(schema)) return { type: schema };
  objectWithKeys(schema, ['type', 'length'], 'SCHEMA', 'fixedbytes schema');
  if (
    schema.type !== 'fixedbytes' ||
    !Number.isSafeInteger(schema.length) ||
    schema.length < 0 ||
    schema.length > limits.maxFixedBytes
  ) {
    fail('SCHEMA', 'invalid fixedbytes length or unsupported leaf');
  }
  return { type: 'fixedbytes', length: schema.length };
}

function schemaFor(schema, limits) {
  if (schema !== null && typeof schema === 'object') {
    if (types.isProxy(schema) || Object.getPrototypeOf(schema) !== Object.prototype) {
      fail('SCHEMA', 'schema must be a plain non-proxy object or supported leaf name');
    }
    const type = Object.getOwnPropertyDescriptor(schema, 'type');
    if (!type || !Object.hasOwn(type, 'value')) fail('SCHEMA', 'schema requires an own data type');
  }
  if (schema !== null && typeof schema === 'object' && schema.type === 'option') {
    objectWithKeys(schema, ['type', 'value'], 'SCHEMA', 'option schema');
    return { type: 'option', value: leafSchema(schema.value, limits) };
  }
  if (schema !== null && typeof schema === 'object' && schema.type === 'enum') {
    objectWithKeys(schema, ['type', 'variants'], 'SCHEMA', 'enum schema');
    if (
      types.isProxy(schema.variants) ||
      !Array.isArray(schema.variants) ||
      Object.getPrototypeOf(schema.variants) !== Array.prototype ||
      schema.variants.length < 1 ||
      schema.variants.length > limits.maxEnumVariants ||
      Reflect.ownKeys(schema.variants).length !== schema.variants.length + 1
    ) {
      fail('SCHEMA', 'enum variants exceed schema bounds');
    }
    const variants = [];
    for (let index = 0; index < schema.variants.length; index += 1) {
      if (
        !Object.hasOwn(schema.variants, index) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(schema.variants, index), 'value')
      ) {
        fail('SCHEMA', 'enum variants must be dense data properties');
      }
      variants.push(leafSchema(schema.variants[index], limits));
    }
    return { type: 'enum', variants };
  }
  return leafSchema(schema, limits);
}

function byteValue(value, maxBytes, limitCode) {
  if (
    types.isProxy(value) ||
    !(value instanceof Uint8Array) ||
    Object.getPrototypeOf(value) !== Uint8Array.prototype ||
    (typeof SharedArrayBuffer !== 'undefined' &&
      typedBuffer.call(value) instanceof SharedArrayBuffer)
  ) {
    fail('TYPE', 'bytes must be a plain non-shared Uint8Array');
  }
  try {
    // ValidateTypedArray rejects detached input before any decoding or copy.
    typedValues.call(value);
  } catch {
    fail('TYPE', 'detached byte array');
  }
  const size = typedLength.call(value);
  if (size > maxBytes) fail(limitCode, 'bytes exceed their budget');
  if (Reflect.ownKeys(value).length !== size)
    fail('TYPE', 'byte arrays cannot have extra own fields');
  return value;
}

function uintValue(type, value) {
  const width = UINT_BYTES[type];
  if (width <= 4) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      fail('TYPE', `${type} requires an integer Number`);
    }
    if (value < 0 || Object.is(value, -0) || value > 2 ** (width * 8) - 1) {
      fail('RANGE', `${type} is outside its unsigned range`);
    }
    return BigInt(value);
  }
  if (typeof value !== 'bigint') fail('TYPE', `${type} requires BigInt`);
  if (value < 0n || value >= 1n << BigInt(width * 8)) {
    fail('RANGE', `${type} is outside its unsigned range`);
  }
  return value;
}

function utf8Length(value, maxBytes) {
  if (typeof value !== 'string') fail('TYPE', 'string requires a String');
  // Each UTF-16 code unit needs at least one UTF-8 byte; stop before scanning oversized input.
  if (value.length > maxBytes) fail('LIMIT_STRING', 'string exceeds its byte budget');
  let size = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value.charCodeAt(index);
    if (char >= 0xd800 && char <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) fail('SURROGATE', 'unpaired high surrogate');
      index += 1;
      size += 4;
    } else if (char >= 0xdc00 && char <= 0xdfff) {
      fail('SURROGATE', 'unpaired low surrogate');
    } else {
      size += char < 0x80 ? 1 : char < 0x800 ? 2 : 3;
    }
    if (size > maxBytes) fail('LIMIT_STRING', 'string exceeds its UTF-8 byte budget');
  }
  return size;
}

function enumValue(schema, value) {
  objectWithKeys(value, ['index', 'value'], 'TYPE', 'enum value');
  if (
    !Number.isSafeInteger(value.index) ||
    value.index < 0 ||
    Object.is(value.index, -0) ||
    value.index >= schema.variants.length
  ) {
    fail('TAG', 'enum index is not a declared variant');
  }
  return schema.variants[value.index];
}

function encodedSize(schema, value, limits) {
  const type = schema.type;
  if (Object.hasOwn(UINT_BYTES, type)) {
    uintValue(type, value);
    return UINT_BYTES[type];
  }
  switch (type) {
    case 'unit':
      if (value !== null) fail('TYPE', 'unit requires null');
      return 0;
    case 'bool':
      if (typeof value !== 'boolean') fail('TYPE', 'bool requires a Boolean');
      return 1;
    case 'bytes': {
      const bytes = byteValue(value, limits.maxCollectionBytes, 'LIMIT_COLLECTION');
      return 4 + bytes.length;
    }
    case 'fixedbytes': {
      const bytes = byteValue(value, limits.maxFixedBytes, 'RANGE');
      if (bytes.length !== schema.length) fail('RANGE', 'fixedbytes length does not match schema');
      return schema.length;
    }
    case 'string':
      return 4 + utf8Length(value, limits.maxStringBytes);
    case 'option':
      if (value === null) return 1;
      objectWithKeys(value, ['some'], 'TYPE', 'Some value');
      return 1 + encodedSize(schema.value, value.some, limits);
    case 'enum':
      return 1 + encodedSize(enumValue(schema, value), value.value, limits);
    default:
      fail('SCHEMA', 'unsupported schema');
  }
}

function writeUint(output, offset, size, value) {
  for (let index = 0; index < size; index += 1) {
    output[offset + index] = Number(value & 255n);
    value >>= 8n;
  }
  return offset + size;
}

function writeValue(schema, value, output, offset) {
  const type = schema.type;
  if (Object.hasOwn(UINT_BYTES, type)) {
    return writeUint(output, offset, UINT_BYTES[type], uintValue(type, value));
  }
  switch (type) {
    case 'unit':
      return offset;
    case 'bool':
      output[offset] = value ? 1 : 0;
      return offset + 1;
    case 'fixedbytes':
      typedSet.call(output, value, offset);
      return offset + value.length;
    case 'bytes': {
      offset = writeUint(output, offset, 4, BigInt(value.length));
      typedSet.call(output, value, offset);
      return offset + value.length;
    }
    case 'string': {
      // encodedSize checked all limits and surrogate validity before this bounded allocation.
      const bytes = textEncoder.encode(value);
      offset = writeUint(output, offset, 4, BigInt(bytes.length));
      typedSet.call(output, bytes, offset);
      return offset + bytes.length;
    }
    case 'option':
      output[offset] = value === null ? 0 : 1;
      return value === null ? offset + 1 : writeValue(schema.value, value.some, output, offset + 1);
    case 'enum':
      output[offset] = value.index;
      return writeValue(schema.variants[value.index], value.value, output, offset + 1);
    default:
      fail('SCHEMA', 'unsupported schema');
  }
}

export function encode(schema, value, suppliedLimits) {
  const limits = limitsFor(suppliedLimits);
  const parsed = schemaFor(schema, limits);
  const size = encodedSize(parsed, value, limits);
  if (size > limits.maxOutputBytes) fail('LIMIT_OUTPUT', 'encoded value exceeds output budget');
  const output = new Uint8Array(size);
  writeValue(parsed, value, output, 0);
  return output;
}

class Reader {
  constructor(input, limits) {
    this.input = byteValue(input, limits.maxInputBytes, 'LIMIT_INPUT');
    this.offset = 0;
    this.limits = limits;
  }

  require(size) {
    if (size > this.input.length - this.offset) fail('TRUNCATED', 'missing encoded bytes');
  }

  uint(size) {
    this.require(size);
    let value = 0n;
    for (let index = size - 1; index >= 0; index -= 1) {
      value = (value << 8n) | BigInt(this.input[this.offset + index]);
    }
    this.offset += size;
    return value;
  }

  bytes(size) {
    this.require(size);
    const bytes = new Uint8Array(
      typedBuffer.call(this.input),
      typedOffset.call(this.input) + this.offset,
      size,
    );
    this.offset += size;
    return bytes;
  }

  value(schema) {
    const type = schema.type;
    if (Object.hasOwn(UINT_BYTES, type)) {
      const value = this.uint(UINT_BYTES[type]);
      return UINT_BYTES[type] <= 4 ? Number(value) : value;
    }
    switch (type) {
      case 'unit':
        return null;
      case 'bool': {
        const tag = Number(this.uint(1));
        if (tag !== 0 && tag !== 1) fail('TAG', 'bool tag must be zero or one');
        return tag === 1;
      }
      case 'fixedbytes':
        return new Uint8Array(this.bytes(schema.length));
      case 'bytes': {
        const size = Number(this.uint(4));
        if (size > this.limits.maxCollectionBytes)
          fail('LIMIT_COLLECTION', 'declared bytes exceed budget');
        return new Uint8Array(this.bytes(size));
      }
      case 'string': {
        const size = Number(this.uint(4));
        if (size > this.limits.maxStringBytes)
          fail('LIMIT_STRING', 'declared string exceeds budget');
        const bytes = this.bytes(size);
        try {
          return textDecoder.decode(bytes);
        } catch {
          fail('UTF8', 'invalid UTF-8 sequence');
        }
        break;
      }
      case 'option': {
        const tag = Number(this.uint(1));
        if (tag !== 0 && tag !== 1) fail('TAG', 'option tag must be zero or one');
        return tag === 0 ? null : { some: this.value(schema.value) };
      }
      case 'enum': {
        const index = Number(this.uint(1));
        if (index >= schema.variants.length) fail('TAG', 'unknown enum discriminant');
        return { index, value: this.value(schema.variants[index]) };
      }
      default:
        fail('SCHEMA', 'unsupported schema');
    }
  }
}

export function decode(schema, input, suppliedLimits) {
  const limits = limitsFor(suppliedLimits);
  const parsed = schemaFor(schema, limits);
  const reader = new Reader(input, limits);
  const value = reader.value(parsed);
  if (reader.offset !== reader.input.length) fail('TRAILING', 'bytes remain after the root value');
  return value;
}

// This explicit conversion belongs only to JSON test fixtures, never a network payload fallback.
export function fromJsonValue(schema, value, suppliedLimits) {
  const limits = limitsFor(suppliedLimits);
  const parsed = schemaFor(schema, limits);
  function convert(item, json) {
    if (item.type === 'u64' || item.type === 'u128') {
      if (typeof json === 'number' || typeof json === 'string') return json;
      objectWithKeys(json, ['decimal'], 'VALUE_JSON', 'large integer fixture');
      if (typeof json.decimal !== 'string') {
        fail('VALUE_JSON', 'decimal fixture must be canonical nonnegative text');
      }
      // u128 is at most 39 decimal digits; reject before allocating a potentially unbounded BigInt.
      if (json.decimal.length > 39)
        fail('RANGE', 'decimal fixture exceeds supported integer width');
      if (!/^(0|[1-9][0-9]*)$/.test(json.decimal)) {
        fail('VALUE_JSON', 'decimal fixture must be canonical nonnegative text');
      }
      return BigInt(json.decimal);
    }
    if (item.type === 'bytes' || item.type === 'fixedbytes') {
      objectWithKeys(json, ['hexBytes'], 'VALUE_JSON', 'byte fixture');
      if (typeof json.hexBytes !== 'string') {
        fail('VALUE_JSON', 'byte fixture must be lowercase even-length hex');
      }
      const size = json.hexBytes.length / 2;
      const cap = item.type === 'bytes' ? limits.maxCollectionBytes : limits.maxFixedBytes;
      if (size > cap)
        fail(item.type === 'bytes' ? 'LIMIT_COLLECTION' : 'SCHEMA', 'byte fixture exceeds budget');
      if (!/^(?:[0-9a-f]{2})*$/.test(json.hexBytes)) {
        fail('VALUE_JSON', 'byte fixture must be lowercase even-length hex');
      }
      const bytes = new Uint8Array(size);
      for (let index = 0; index < size; index += 1) {
        bytes[index] = Number.parseInt(json.hexBytes.slice(index * 2, index * 2 + 2), 16);
      }
      return bytes;
    }
    if (item.type === 'option') {
      if (json === null) return null;
      objectWithKeys(json, ['some'], 'TYPE', 'Some fixture');
      return { some: convert(item.value, json.some) };
    }
    if (item.type === 'enum') {
      const selected = enumValue(item, json);
      return { index: json.index, value: convert(selected, json.value) };
    }
    return json;
  }
  return convert(parsed, value);
}

export function toJsonValue(value) {
  if (typeof value === 'bigint') return { decimal: value.toString(10) };
  if (value instanceof Uint8Array) return { hexBytes: Buffer.from(value).toString('hex') };
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJsonValue(item)]));
  }
  return value;
}
