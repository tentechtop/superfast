/**
 * Isolated SFTXPRE1 unsigned account declaration codec. These values do not
 * authorize funds, prove account state, or provide signing or submission.
 */

export interface UnverifiedAccountIntent {
  readonly version: number;
  readonly kind: number;
  readonly networkID: Uint8Array;
  readonly chainIDLE: Uint8Array;
  readonly genesisHash: Uint8Array;
  readonly rulesDigest: Uint8Array;
  readonly sender: Uint8Array;
  readonly generation: string;
  readonly nonce: string;
  readonly validFromHeight: string;
  readonly validThroughHeight: string;
  readonly maxFeeLE: Uint8Array;
  readonly resourceLimit: string;
  readonly maxUnitFeeLE: Uint8Array;
  readonly recipient: Uint8Array;
  readonly amountLE: Uint8Array;
}

export interface AccountIntentLimits {
  readonly maxInputBytes: number;
  readonly maxOutputBytes: number;
}

export type AccountIntentErrorCode =
  | 'LIMIT_CONFIG'
  | 'HOST_INTENT'
  | 'HOST_BYTES'
  | 'VERSION'
  | 'KIND'
  | 'LIMIT_OUTPUT'
  | 'UNUSED_AMOUNT'
  | 'LIMIT_INPUT'
  | 'TRUNCATED'
  | 'DOMAIN'
  | 'PURPOSE'
  | 'ENTRY'
  | 'TRAILING';

export class AccountIntentError extends Error {
  constructor(readonly code: AccountIntentErrorCode) {
    // Do not include caller bytes, accounts, descriptor or exception text.
    super(code);
    this.name = 'AccountIntentError';
  }
}

const maximumBytes = 317;
const closeBytes = 285;
const headerBytes = 13;
const maximumU64 = '18446744073709551615';
const domain = 'SFTXPRE1';
const intentNames = [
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
] as const;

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

function fail(code: AccountIntentErrorCode): never {
  throw new AccountIntentError(code);
}

/** Per-call codec work budgets; they are not production transaction limits. */
export function defaultAccountIntentLimits(): AccountIntentLimits {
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

function limitsCopy(input: AccountIntentLimits): AccountIntentLimits {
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

interface ByteCarrier {
  readonly bytes: Uint8Array;
  readonly length: number;
}

// Read intrinsic slots before any byte allocation or own-index enumeration.
function carrier(input: unknown, code: 'HOST_INTENT' | 'HOST_BYTES'): ByteCarrier {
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
    // The intrinsic length is zero for both an empty and a detached view.
    // Constructing an empty view distinguishes them without copying its bytes.
    new Uint8Array(buffer, 0, 0);
    return { bytes: input, length };
  } catch {
    fail(code);
  }
}

function snapshot(value: ByteCarrier, code: 'HOST_INTENT' | 'HOST_BYTES'): Uint8Array {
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
    fail(code);
  }
}

function fixed(input: unknown, length: number): Uint8Array {
  const value = carrier(input, 'HOST_INTENT');
  if (value.length !== length) fail('HOST_INTENT');
  return snapshot(value, 'HOST_INTENT');
}

function u64(input: unknown): string {
  if (
    typeof input !== 'string' ||
    input.length < 1 ||
    input.length > 20 ||
    (input.length > 1 && input.charCodeAt(0) === 48)
  ) {
    fail('HOST_INTENT');
  }
  for (let digit = 0; digit < input.length; digit++) {
    const value = input.charCodeAt(digit);
    if (value < 48 || value > 57) fail('HOST_INTENT');
  }
  if (input.length === 20 && input > maximumU64) fail('HOST_INTENT');
  return input;
}

function intentCopy(input: UnverifiedAccountIntent): UnverifiedAccountIntent {
  try {
    const fields = dataRecord(input, intentNames);
    const version = fields.version;
    const kind = fields.kind;
    if (
      typeof version !== 'number' ||
      !Number.isInteger(version) ||
      version < 0 ||
      version > 65_535 ||
      typeof kind !== 'number' ||
      !Number.isInteger(kind) ||
      kind < 0 ||
      kind > 255
    ) {
      throw new Error();
    }
    return {
      version,
      kind,
      networkID: fixed(fields.networkID, 32),
      chainIDLE: fixed(fields.chainIDLE, 32),
      genesisHash: fixed(fields.genesisHash, 32),
      rulesDigest: fixed(fields.rulesDigest, 32),
      sender: fixed(fields.sender, 20),
      generation: u64(fields.generation),
      nonce: u64(fields.nonce),
      validFromHeight: u64(fields.validFromHeight),
      validThroughHeight: u64(fields.validThroughHeight),
      maxFeeLE: fixed(fields.maxFeeLE, 32),
      resourceLimit: u64(fields.resourceLimit),
      maxUnitFeeLE: fixed(fields.maxUnitFeeLE, 32),
      recipient: fixed(fields.recipient, 20),
      amountLE: fixed(fields.amountLE, 32),
    };
  } catch {
    fail('HOST_INTENT');
  }
}

// Decimal division keeps the working integer at most 2559; no u64 Number is made.
function writeU64(output: Uint8Array, offset: number, decimal: string): void {
  for (let index = 0; index < 8; index++) {
    let remainder = 0;
    let quotient = '';
    for (let digit = 0; digit < decimal.length; digit++) {
      const value = remainder * 10 + decimal.charCodeAt(digit) - 48;
      const next = Math.floor(value / 256);
      remainder = value % 256;
      if (quotient.length !== 0 || next !== 0) quotient += String.fromCharCode(48 + next);
    }
    output[offset + index] = remainder;
    decimal = quotient;
  }
}

// Decimal multiplication handles any fixed unsigned LE view without precision loss.
function unsignedDecimal(input: Uint8Array, offset: number, length: number): string {
  let decimal = '0';
  for (let byte = offset + length - 1; byte >= offset; byte--) {
    let carry = input[byte]!;
    let next = '';
    for (let digit = decimal.length - 1; digit >= 0; digit--) {
      const value = (decimal.charCodeAt(digit) - 48) * 256 + carry;
      next = String.fromCharCode(48 + (value % 10)) + next;
      carry = Math.floor(value / 10);
    }
    while (carry > 0) {
      next = String.fromCharCode(48 + (carry % 10)) + next;
      carry = Math.floor(carry / 10);
    }
    decimal = next;
  }
  return decimal;
}

/** Return exact native smallest units, without asset precision or balance claims. */
export function formatNativeAmountLE(input: Uint8Array): string {
  const value = carrier(input, 'HOST_BYTES');
  if (value.length !== 32) fail('HOST_BYTES');
  return unsignedDecimal(snapshot(value, 'HOST_BYTES'), 0, 32);
}

/** Encode one complete unsigned declaration; this does not prepare a signature. */
export function encodeAccountIntent(
  input: UnverifiedAccountIntent,
  limits: AccountIntentLimits,
): Uint8Array {
  const budget = limitsCopy(limits);
  const intent = intentCopy(input);
  if (intent.version !== 1) fail('VERSION');
  if (intent.kind !== 0 && intent.kind !== 1) fail('KIND');
  const size = intent.kind === 0 ? maximumBytes : closeBytes;
  if (size > budget.maxOutputBytes) fail('LIMIT_OUTPUT');
  if (intent.kind === 1 && intent.amountLE.some((value) => value !== 0)) fail('UNUSED_AMOUNT');
  const output = new Uint8Array(size);
  for (let index = 0; index < domain.length; index++) output[index] = domain.charCodeAt(index);
  output[8] = 1;
  output[10] = 1;
  output[11] = 1;
  output[12] = intent.kind;
  typedArraySet.call(output, intent.networkID, 13);
  typedArraySet.call(output, intent.chainIDLE, 45);
  typedArraySet.call(output, intent.genesisHash, 77);
  typedArraySet.call(output, intent.rulesDigest, 109);
  typedArraySet.call(output, intent.sender, 141);
  writeU64(output, 161, intent.generation);
  writeU64(output, 169, intent.nonce);
  writeU64(output, 177, intent.validFromHeight);
  writeU64(output, 185, intent.validThroughHeight);
  typedArraySet.call(output, intent.maxFeeLE, 193);
  writeU64(output, 225, intent.resourceLimit);
  typedArraySet.call(output, intent.maxUnitFeeLE, 233);
  typedArraySet.call(output, intent.recipient, 265);
  if (intent.kind === 0) typedArraySet.call(output, intent.amountLE, 285);
  return output;
}

/** Decode exact syntax into fresh carriers, without accepting a funds operation. */
export function decodeAccountIntent(
  input: Uint8Array,
  limits: AccountIntentLimits,
): UnverifiedAccountIntent {
  const budget = limitsCopy(limits);
  const value = carrier(input, 'HOST_BYTES');
  if (value.length > budget.maxInputBytes) fail('LIMIT_INPUT');
  const bytes = snapshot(value, 'HOST_BYTES');
  if (bytes.length < headerBytes) fail('TRUNCATED');
  for (let index = 0; index < domain.length; index++) {
    if (bytes[index] !== domain.charCodeAt(index)) fail('DOMAIN');
  }
  if (bytes[8] !== 1 || bytes[9] !== 0) fail('VERSION');
  if (bytes[10] !== 1) fail('PURPOSE');
  if (bytes[11] !== 1) fail('ENTRY');
  const kind = bytes[12]!;
  if (kind !== 0 && kind !== 1) fail('KIND');
  const size = kind === 0 ? maximumBytes : closeBytes;
  if (bytes.length < size) fail('TRUNCATED');
  if (bytes.length > size) fail('TRAILING');
  function take(offset: number, length: number): Uint8Array {
    const result = new Uint8Array(length);
    for (let index = 0; index < length; index++) result[index] = bytes[offset + index]!;
    return result;
  }
  return {
    version: 1,
    kind,
    networkID: take(13, 32),
    chainIDLE: take(45, 32),
    genesisHash: take(77, 32),
    rulesDigest: take(109, 32),
    sender: take(141, 20),
    generation: unsignedDecimal(bytes, 161, 8),
    nonce: unsignedDecimal(bytes, 169, 8),
    validFromHeight: unsignedDecimal(bytes, 177, 8),
    validThroughHeight: unsignedDecimal(bytes, 185, 8),
    maxFeeLE: take(193, 32),
    resourceLimit: unsignedDecimal(bytes, 225, 8),
    maxUnitFeeLE: take(233, 32),
    recipient: take(265, 20),
    amountLE: kind === 0 ? take(285, 32) : new Uint8Array(32),
  };
}
