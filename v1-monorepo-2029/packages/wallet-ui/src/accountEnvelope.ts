/**
 * Candidate SFTXSEN1 envelope syntax. Canonical scalars do not prove a recovered
 * signer, trusted account state, user approval, or acceptance of a transaction.
 */

import {
  AccountIntentError,
  decodeAccountIntent,
  type AccountIntentErrorCode,
} from './accountIntent';

export interface UnverifiedAccountEnvelope {
  readonly version: number;
  readonly suite: number;
  readonly raw: Uint8Array;
  readonly signature: Uint8Array;
}

export interface AccountEnvelopeLimits {
  readonly maxInputBytes: number;
  readonly maxOutputBytes: number;
}

export type AccountEnvelopeErrorCode =
  | 'LIMIT_CONFIG'
  | 'HOST_ENVELOPE'
  | 'HOST_BYTES'
  | 'LIMIT_INPUT'
  | 'LIMIT_OUTPUT'
  | 'TRUNCATED'
  | 'DOMAIN'
  | 'VERSION'
  | 'SUITE'
  | 'RAW_LENGTH'
  | 'TRAILING'
  | 'SIGNATURE_LENGTH'
  | 'R_RANGE'
  | 'S_RANGE'
  | 'HIGH_S'
  | 'RECOVERY_ID'
  | 'INTENT_LAYOUT'
  | `INTENT_${AccountIntentErrorCode}`;

export class AccountEnvelopeError extends Error {
  constructor(readonly code: AccountEnvelopeErrorCode) {
    super(code);
    this.name = 'AccountEnvelopeError';
  }
}

const maximumBytes = 398;
const headerBytes = 16;
const signatureBytes = 65;
const transferRawBytes = 317;
const closeRawBytes = 285;
const domain = 'SFTXSEN1';
const envelopeNames = ['version', 'suite', 'raw', 'signature'] as const;
const rawLimits = Object.freeze({
  maxInputBytes: transferRawBytes,
  maxOutputBytes: transferRawBytes,
});
const intentCodes: Readonly<Record<AccountIntentErrorCode, AccountEnvelopeErrorCode>> =
  Object.freeze({
    LIMIT_CONFIG: 'INTENT_LIMIT_CONFIG',
    HOST_INTENT: 'INTENT_HOST_INTENT',
    HOST_BYTES: 'INTENT_HOST_BYTES',
    VERSION: 'INTENT_VERSION',
    KIND: 'INTENT_KIND',
    LIMIT_OUTPUT: 'INTENT_LIMIT_OUTPUT',
    UNUSED_AMOUNT: 'INTENT_UNUSED_AMOUNT',
    LIMIT_INPUT: 'INTENT_LIMIT_INPUT',
    TRUNCATED: 'INTENT_TRUNCATED',
    DOMAIN: 'INTENT_DOMAIN',
    PURPOSE: 'INTENT_PURPOSE',
    ENTRY: 'INTENT_ENTRY',
    TRAILING: 'INTENT_TRAILING',
  });

// Trusted-realm initialization captures intrinsic slots, as in the raw codec.
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length')!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer')!.get!;
const arrayBufferLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)!.get!;
const arrayBufferResizable = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'resizable',
)?.get;
const typedArraySet = Uint8Array.prototype.set;

// secp256k1 subgroup order, represented by small bytes rather than a JS integer.
const orderHex = 'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141';
const order: readonly number[] = Object.freeze(
  Array.from({ length: 32 }, (_, index) =>
    Number.parseInt(orderHex.slice(index * 2, index * 2 + 2), 16),
  ),
);
const halfOrder: readonly number[] = (() => {
  const result: number[] = [];
  let remainder = 0;
  for (const byte of order) {
    const value = remainder * 256 + byte;
    result.push(Math.floor(value / 2));
    remainder = value % 2;
  }
  return Object.freeze(result);
})();

function fail(code: AccountEnvelopeErrorCode): never {
  throw new AccountEnvelopeError(code);
}

/** Per-call codec budgets, independent of any future production chain limits. */
export function defaultAccountEnvelopeLimits(): AccountEnvelopeLimits {
  return { maxInputBytes: maximumBytes, maxOutputBytes: maximumBytes };
}

function dataRecord(input: unknown, names: readonly string[]): Record<string, unknown> {
  if (typeof input !== 'object' || input === null) throw new Error();
  const prototype = Object.getPrototypeOf(input) as unknown;
  if (prototype !== Object.prototype && prototype !== null) throw new Error();
  const keys = Reflect.ownKeys(input);
  if (
    keys.length !== names.length ||
    keys.some((key) => typeof key !== 'string' || !names.includes(key))
  ) {
    throw new Error();
  }
  const result: Record<string, unknown> = Object.create(null);
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(input, name);
    if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) {
      throw new Error();
    }
    result[name] = descriptor.value as unknown;
  }
  return result;
}

function limitsCopy(input: AccountEnvelopeLimits): AccountEnvelopeLimits {
  try {
    const fields = dataRecord(input, ['maxInputBytes', 'maxOutputBytes']);
    const maxInputBytes = fields.maxInputBytes;
    const maxOutputBytes = fields.maxOutputBytes;
    for (const value of [maxInputBytes, maxOutputBytes]) {
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > maximumBytes
      ) {
        throw new Error();
      }
    }
    return { maxInputBytes: maxInputBytes as number, maxOutputBytes: maxOutputBytes as number };
  } catch {
    fail('LIMIT_CONFIG');
  }
}

function envelopeCopy(input: UnverifiedAccountEnvelope): Record<string, unknown> {
  try {
    return dataRecord(input, envelopeNames);
  } catch {
    fail('HOST_ENVELOPE');
  }
}

interface ByteCarrier {
  readonly bytes: Uint8Array;
  readonly length: number;
}

// Read slots before bounded copying or own-index enumeration; never read getters.
function carrier(input: unknown): ByteCarrier {
  try {
    if (!(input instanceof Uint8Array) || Object.getPrototypeOf(input) !== Uint8Array.prototype) {
      throw new Error();
    }
    const length = typedArrayLength.call(input) as number;
    const buffer = typedArrayBuffer.call(input) as unknown;
    if (
      !(buffer instanceof ArrayBuffer) ||
      Object.getPrototypeOf(buffer) !== ArrayBuffer.prototype
    ) {
      throw new Error();
    }
    arrayBufferLength.call(buffer);
    if (arrayBufferResizable?.call(buffer) === true) throw new Error();
    // Unlike intrinsic length, construction distinguishes detached from empty.
    new Uint8Array(buffer, 0, 0);
    return { bytes: input, length };
  } catch {
    fail('HOST_BYTES');
  }
}

function snapshot(value: ByteCarrier): Uint8Array {
  try {
    const keys = Reflect.ownKeys(value.bytes);
    if (keys.length !== value.length) throw new Error();
    for (let index = 0; index < value.length; index++) {
      const name = String(index);
      if (keys[index] !== name) throw new Error();
      const descriptor = Object.getOwnPropertyDescriptor(value.bytes, name);
      if (
        descriptor === undefined ||
        !descriptor.enumerable ||
        !Object.hasOwn(descriptor, 'value')
      ) {
        throw new Error();
      }
    }
    const result = new Uint8Array(value.length);
    typedArraySet.call(result, value.bytes);
    return result;
  } catch {
    fail('HOST_BYTES');
  }
}

function validateRaw(raw: Uint8Array): void {
  try {
    decodeAccountIntent(raw, rawLimits);
  } catch (error: unknown) {
    let code: AccountEnvelopeErrorCode = 'INTENT_LAYOUT';
    try {
      if (error instanceof AccountIntentError) {
        const descriptor = Object.getOwnPropertyDescriptor(error, 'code');
        if (
          descriptor !== undefined &&
          Object.hasOwn(descriptor, 'value') &&
          typeof descriptor.value === 'string' &&
          Object.hasOwn(intentCodes, descriptor.value)
        ) {
          code = intentCodes[descriptor.value as AccountIntentErrorCode];
        }
      }
    } catch {
      // No foreign exception, getter, or provider text enters an emitted error.
    }
    fail(code);
  }
}

function compareScalar(signature: Uint8Array, offset: number, bound: readonly number[]): number {
  for (let index = 0; index < 32; index++) {
    const byte = signature[offset + index]!;
    if (byte < bound[index]!) return -1;
    if (byte > bound[index]!) return 1;
  }
  return 0;
}

function zeroScalar(signature: Uint8Array, offset: number): boolean {
  for (let index = 0; index < 32; index++) {
    if (signature[offset + index] !== 0) return false;
  }
  return true;
}

function validateSignature(signature: Uint8Array): void {
  if (zeroScalar(signature, 0) || compareScalar(signature, 0, order) >= 0) fail('R_RANGE');
  if (zeroScalar(signature, 32) || compareScalar(signature, 32, order) >= 0) fail('S_RANGE');
  if (compareScalar(signature, 32, halfOrder) > 0) fail('HIGH_S');
  if (signature[64] !== 0 && signature[64] !== 1) fail('RECOVERY_ID');
}

function validRawLength(length: number): boolean {
  return length === transferRawBytes || length === closeRawBytes;
}

/** Encode exact candidate syntax into a fresh packet, without signing or hashing. */
export function encodeAccountEnvelope(
  input: UnverifiedAccountEnvelope,
  limits: AccountEnvelopeLimits,
): Uint8Array {
  const budget = limitsCopy(limits);
  const fields = envelopeCopy(input);
  if (fields.version !== 1) fail('VERSION');
  if (fields.suite !== 1) fail('SUITE');
  const rawCarrier = carrier(fields.raw);
  if (!validRawLength(rawCarrier.length)) fail('RAW_LENGTH');
  const size = headerBytes + rawCarrier.length + signatureBytes;
  if (size > budget.maxOutputBytes) fail('LIMIT_OUTPUT');
  const raw = snapshot(rawCarrier);
  validateRaw(raw);
  const signatureCarrier = carrier(fields.signature);
  if (signatureCarrier.length !== signatureBytes) fail('SIGNATURE_LENGTH');
  const signature = snapshot(signatureCarrier);
  validateSignature(signature);
  const output = new Uint8Array(size);
  for (let index = 0; index < domain.length; index++) output[index] = domain.charCodeAt(index);
  output[8] = 1;
  output[10] = 1;
  for (let index = 0; index < 4; index++) {
    output[12 + index] = Math.floor(raw.length / 256 ** index) % 256;
  }
  typedArraySet.call(output, raw, headerBytes);
  typedArraySet.call(output, signature, headerBytes + raw.length);
  return output;
}

/** Decode to independent carriers; freezing the record does not freeze its bytes. */
export function decodeAccountEnvelope(
  input: Uint8Array,
  limits: AccountEnvelopeLimits,
): UnverifiedAccountEnvelope {
  const budget = limitsCopy(limits);
  const value = carrier(input);
  if (value.length > budget.maxInputBytes) fail('LIMIT_INPUT');
  const bytes = snapshot(value);
  if (bytes.length < headerBytes) fail('TRUNCATED');
  for (let index = 0; index < domain.length; index++) {
    if (bytes[index] !== domain.charCodeAt(index)) fail('DOMAIN');
  }
  if (bytes[8] !== 1 || bytes[9] !== 0) fail('VERSION');
  if (bytes[10] !== 1 || bytes[11] !== 0) fail('SUITE');
  // Arithmetic stays exact through u32 max; signed bitwise conversion is avoided.
  const rawLength = bytes[12]! + bytes[13]! * 256 + bytes[14]! * 65_536 + bytes[15]! * 16_777_216;
  if (!validRawLength(rawLength)) fail('RAW_LENGTH');
  const size = headerBytes + rawLength + signatureBytes;
  if (bytes.length < size) fail('TRUNCATED');
  if (bytes.length > size) fail('TRAILING');
  const raw = new Uint8Array(rawLength);
  for (let index = 0; index < rawLength; index++) raw[index] = bytes[headerBytes + index]!;
  validateRaw(raw);
  const signature = new Uint8Array(signatureBytes);
  for (let index = 0; index < signatureBytes; index++) {
    signature[index] = bytes[headerBytes + rawLength + index]!;
  }
  validateSignature(signature);
  return Object.freeze({ version: 1, suite: 1, raw, signature });
}
