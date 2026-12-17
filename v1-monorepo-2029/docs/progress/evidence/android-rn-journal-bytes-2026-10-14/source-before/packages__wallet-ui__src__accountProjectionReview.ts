/** Local read-only binding of complete declarations to unverified projections. */

import {
  AccountIntentError,
  decodeAccountIntent,
  encodeAccountIntent,
  defaultAccountIntentLimits,
  type AccountIntentErrorCode,
} from './accountIntent';
import {
  AccountProjectionError,
  calculateDeclaredAccountProjection,
  type AccountProjectionErrorCode,
  type DeclaredAccount,
  type DeclaredAccountClass,
  type DeclaredAccountGiven,
  type DeclaredAccountParameters,
  type DeclaredAccountProjection,
} from './accountProjection';
import {
  createAccountDeclarationLifecycleController,
  NativeAccountReviewError,
  type AccountReviewLifecycleRuntime,
  type NativeAccountDeclarationReviewController,
  type NativeAccountReviewErrorCode,
} from './accountReviewLifecycle';
import type { AccountDeclarationDetails, AccountDeclarationReviewHandle } from './accountReview';
import type { AuthorizationInvalidation, AuthorizationLimits } from './authorization';

export interface AccountProjectionReviewInput {
  readonly unsignedBytes: Uint8Array;
  readonly given: DeclaredAccountGiven;
  readonly parameters: DeclaredAccountParameters;
  readonly sourceID: Uint8Array;
  readonly revision: number;
  readonly validForMs: number;
}

declare const projectionReviewBrand: unique symbol;
export interface AccountProjectionReviewHandle {
  readonly [projectionReviewBrand]: true;
}

export interface AccountProjectionReviewSnapshot {
  readonly unsignedBytes: Uint8Array;
  readonly sourceID: Uint8Array;
  readonly revision: number;
  readonly expiresAtMs: number;
  readonly details: AccountDeclarationDetails;
  readonly projection: DeclaredAccountProjection;
  readonly displayBindingBytes: Uint8Array;
  readonly accountBindingBytes: Uint8Array;
  readonly calculationBindingBytes: Uint8Array;
  readonly simulationBindingBytes: Uint8Array;
  readonly trust: 'unverified_given_state';
  readonly simulation: 'not_provided';
  readonly signing: 'unavailable';
}

export interface AccountProjectionReviewController {
  review(input: AccountProjectionReviewInput): AccountProjectionReviewHandle;
  inspect(handle: AccountProjectionReviewHandle): AccountProjectionReviewSnapshot;
  invalidate(reason: AuthorizationInvalidation): void;
  dispose(): void;
}

export type AccountProjectionReviewErrorCode =
  | 'HOST_LIMITS'
  | 'HOST_INPUT'
  | 'BINDING_LIMIT'
  | 'DISPOSED'
  | 'REENTRANT'
  | 'REVIEW_INVALIDATED'
  | 'RAW_INTERNAL'
  | `RAW_${AccountIntentErrorCode}`
  | `PLAN_${AccountProjectionErrorCode}`
  | `NATIVE_${NativeAccountReviewErrorCode}`;

export class AccountProjectionReviewError extends Error {
  constructor(readonly code: AccountProjectionReviewErrorCode) {
    super(code);
    this.name = 'AccountProjectionReviewError';
  }
}

const inputNames = ['unsignedBytes', 'given', 'parameters', 'sourceID', 'revision', 'validForMs'];
const limitNames = [
  'maxUnsignedBytes',
  'maxEvidenceBytes',
  'maxAccountContextBytes',
  'maxReviewAgeMs',
];
const rawCodes: readonly AccountIntentErrorCode[] = [
  'LIMIT_CONFIG',
  'HOST_INTENT',
  'HOST_BYTES',
  'VERSION',
  'KIND',
  'LIMIT_OUTPUT',
  'UNUSED_AMOUNT',
  'LIMIT_INPUT',
  'TRUNCATED',
  'DOMAIN',
  'PURPOSE',
  'ENTRY',
  'TRAILING',
];
const authorizationCodes = [
  'INVALID_LIMITS',
  'INVALID_PREPARATION',
  'INVALID_CLOCK',
  'CLOCK_ROLLBACK',
  'NOT_FOREGROUND',
  'INVALID_REVIEW',
  'INVALID_PERMIT',
  'EXPIRED',
  'PREPARATION_CHANGED',
  'INVALID_INVALIDATION_REASON',
];
const declarationCodes = [
  'HOST_LIMITS',
  'HOST_INPUT',
  'HOST_EXPECTATION',
  'HOST_SOURCE',
  'SCOPE_MISMATCH',
  'REENTRANT',
  'REVIEW_INVALIDATED',
  ...rawCodes.map((code) => `RAW_${code}`),
  ...authorizationCodes.map((code) => `AUTH_${code}`),
];
const nativeCodes: readonly string[] = [
  'HOST_LIMITS',
  'HOST_INPUT',
  'TTL',
  'CLOCK_UNAVAILABLE',
  'CLOCK_INVALID',
  'LIFECYCLE_UNAVAILABLE',
  'LIFECYCLE_FAILURE',
  'DISPOSED',
  'REENTRANT',
  'REVIEW_INVALIDATED',
  ...declarationCodes.map((code) => `DECL_${code}`),
];
const planCodes: readonly string[] = [
  'HOST_GIVEN',
  'HOST_SCOPE',
  'HOST_ACCOUNT',
  'HOST_PARAMETERS',
  'HOST_MINIMUM',
  'PARAMETERS',
  'GIVEN_ACCOUNT',
  'SCOPE_MISMATCH',
  'VALIDITY',
  'SELF_CLOSE',
  'UNSUPPORTED_SELF_TRANSFER',
  'UNSUPPORTED_ZERO_TRANSFER',
  'SENDER_NOT_OPEN',
  'SENDER_INSUFFICIENT',
  'NONCE_EXHAUSTED',
  'GENERATION_EXHAUSTED',
  'RESOURCE_LIMIT',
  'UNIT_PRICE',
  'FEE_OVERFLOW',
  'MAX_FEE',
  'INSUFFICIENT_BALANCE',
  'REQUIRES_CLOSE_PATH',
  'SENDER_MINIMUM',
  'RECIPIENT_OVERFLOW',
  'RECIPIENT_MINIMUM',
  'UNSUPPORTED_ZERO_CLOSE_CREDIT',
  'INTERNAL_CONSERVATION',
  'RAW_INTERNAL',
  ...rawCodes.map((code) => `RAW_${code}`),
];
const internalErrors = new WeakMap<object, AccountProjectionReviewErrorCode>();
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length')!.get!;
const typedArraySet = Uint8Array.prototype.set;
const hexDigits = '0123456789abcdef';

function fail(code: AccountProjectionReviewErrorCode): never {
  const error = new AccountProjectionReviewError(code);
  internalErrors.set(error, code);
  throw error;
}

function dataRecord(
  input: unknown,
  names: readonly string[],
  code: 'HOST_LIMITS' | 'HOST_INPUT',
): Record<string, unknown> {
  try {
    if (typeof input !== 'object' || input === null) throw new Error();
    const prototype = Object.getPrototypeOf(input) as unknown;
    if (prototype !== Object.prototype && prototype !== null) throw new Error();
    const keys = Reflect.ownKeys(input);
    if (
      keys.length !== names.length ||
      keys.some((key) => typeof key !== 'string' || !names.includes(key))
    )
      throw new Error();
    const result: Record<string, unknown> = Object.create(null);
    for (const name of names) {
      const descriptor = Object.getOwnPropertyDescriptor(input, name);
      if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value'))
        throw new Error();
      result[name] = descriptor.value as unknown;
    }
    return result;
  } catch {
    fail(code);
  }
}

/** Never evaluate an exception's supplied code getter or interpolate its text. */
function knownCode(
  error: unknown,
  constructor: abstract new (...args: never[]) => Error,
  allowed: readonly string[],
): string | undefined {
  try {
    if (!(error instanceof constructor)) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(error, 'code');
    if (descriptor === undefined || !Object.hasOwn(descriptor, 'value')) return undefined;
    const value: unknown = descriptor.value;
    if (typeof value === 'string' && allowed.includes(value)) return value;
  } catch {
    // Proxy traps and modified errors produce only the fixed fallback.
  }
  return undefined;
}

function nativeError(error: unknown): never {
  const code = knownCode(error, NativeAccountReviewError, nativeCodes);
  if (code !== undefined) fail(`NATIVE_${code as NativeAccountReviewErrorCode}`);
  fail('REVIEW_INVALIDATED');
}

function copyOwned(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(typedArrayLength.call(bytes) as number);
  typedArraySet.call(out, bytes);
  return out;
}

function projectionBytes(projection: DeclaredAccountProjection): Uint8Array {
  const out = new Uint8Array(592);
  let offset = 0;
  function writeHex(value: string): void {
    for (let index = 0; index < value.length; index += 2) {
      out[offset++] = hexDigits.indexOf(value[index]!) * 16 + hexDigits.indexOf(value[index + 1]!);
    }
  }
  function writeU64(value: string): void {
    // The calculator already validated a canonical bounded decimal u64.
    // Each multiply/carry is at most 2559, never a whole-u64 Number.
    const start = offset;
    for (let index = 0; index < value.length; index++) {
      let carry = value.charCodeAt(index) - 48;
      for (let byte = 0; byte < 8; byte++) {
        const digit = out[start + byte]! * 10 + carry;
        out[start + byte] = digit & 255;
        carry = digit >>> 8;
      }
      if (carry !== 0) fail('REVIEW_INVALIDATED');
    }
    offset += 8;
  }
  function writeAccount(account: DeclaredAccount): void {
    writeHex(account.addressHex);
    out[offset++] = account.category;
    out[offset++] = account.presence;
    writeHex(account.balanceLEHex);
    writeU64(account.nextNonce);
    writeU64(account.generation);
  }
  function writeClass(value: DeclaredAccountClass): void {
    const classes: Record<DeclaredAccountClass, number> = {
      nonexistent: 0,
      active: 1,
      closed: 2,
      insufficient: 3,
    };
    out[offset++] = classes[value];
  }
  const { scope, parameters } = projection;
  writeHex(scope.networkIDHex);
  writeHex(scope.chainIDLEHex);
  writeHex(scope.genesisHashHex);
  writeHex(scope.rulesDigestHex);
  writeU64(scope.height);
  writeHex(parameters.minimumBalanceLEHex);
  writeU64(parameters.maxValidSpan);
  writeU64(parameters.maxTxUnits);
  writeU64(parameters.transferUnits);
  writeU64(parameters.closeUnits);
  writeHex(parameters.unitPriceLEHex);
  writeAccount(projection.senderBefore);
  writeAccount(projection.senderAfter);
  writeAccount(projection.recipientBefore);
  writeAccount(projection.recipientAfter);
  writeClass(projection.senderClassBefore);
  writeClass(projection.senderClassAfter);
  writeClass(projection.recipientClassBefore);
  writeClass(projection.recipientClassAfter);
  writeU64(projection.unitsCharged);
  writeHex(projection.feeDebitLEHex);
  writeHex(projection.transferredLEHex);
  // These four flags are fixed by the calculator and never upgrade trust.
  out[offset++] = 0;
  out[offset++] = 0;
  out[offset++] = 0;
  out[offset++] = 0;
  if (offset !== 592) fail('REVIEW_INVALIDATED');
  return out;
}

function binding(
  domain: string,
  raw: Uint8Array,
  sourceID: Uint8Array,
  projected: Uint8Array,
): Uint8Array {
  const rawLength = typedArrayLength.call(raw) as number;
  const out = new Uint8Array(rawLength + 638);
  for (let index = 0; index < 8; index++) out[index] = domain.charCodeAt(index);
  out[8] = 1;
  for (let index = 0; index < 4; index++) out[10 + index] = rawLength >>> (index * 8);
  typedArraySet.call(out, raw, 14);
  typedArraySet.call(out, sourceID, 14 + rawLength);
  typedArraySet.call(out, projected, 46 + rawLength);
  return out;
}

interface ReviewRecord {
  readonly handle: AccountProjectionReviewHandle;
  readonly nativeHandle: AccountDeclarationReviewHandle;
  readonly projection: DeclaredAccountProjection;
  readonly display: Uint8Array;
  readonly account: Uint8Array;
  readonly calculation: Uint8Array;
  readonly epoch: object;
}

/** Internal ports only; the production factory fixes RN lifecycle and clock. */
export function createAccountProjectionReviewController(
  suppliedLimits: AuthorizationLimits,
  runtime: AccountReviewLifecycleRuntime,
): AccountProjectionReviewController {
  if (arguments.length !== 2) fail('HOST_INPUT');
  const fields = dataRecord(suppliedLimits, limitNames, 'HOST_LIMITS');
  const limits = {
    maxUnsignedBytes: fields.maxUnsignedBytes,
    maxEvidenceBytes: fields.maxEvidenceBytes,
    maxAccountContextBytes: fields.maxAccountContextBytes,
    maxReviewAgeMs: fields.maxReviewAgeMs,
  } as AuthorizationLimits;
  let child: NativeAccountDeclarationReviewController | undefined;
  let disposed = false;
  let busy = false;
  let epoch: object = Object.freeze({});
  let active: ReviewRecord | undefined;
  const reviews = new WeakMap<object, ReviewRecord>();

  function clearLocal(): void {
    if (active !== undefined) reviews.delete(active.handle);
    active = undefined;
    epoch = Object.freeze({});
  }
  function burn(): void {
    clearLocal();
    try {
      child?.invalidate('reset');
    } catch {
      // A terminal or reentrant child already rejects the discarded handle.
    }
  }
  function requireOpen(): void {
    if (disposed) fail('DISPOSED');
  }
  function requireUnchanged(startingEpoch: object): void {
    requireOpen();
    if (epoch !== startingEpoch) fail('REVIEW_INVALIDATED');
  }
  function translate(error: unknown): never {
    requireOpen();
    const fixed = internalErrors.get(error as object);
    if (fixed !== undefined) fail(fixed);
    nativeError(error);
  }
  try {
    child = createAccountDeclarationLifecycleController(limits, {
      readNativeNow: () => runtime.readNativeNow(),
      available: () => runtime.available(),
      readState: () => runtime.readState(),
      supportsInteractionFocus: runtime.supportsInteractionFocus,
      subscribe: (event, listener) =>
        runtime.subscribe(event, (value) => {
          // Invalidate preprocessing as well as an existing handle before the
          // child processes every change, blur, focus or already queued event.
          clearLocal();
          listener(value);
        }),
    });
  } catch (error) {
    clearLocal();
    const code = knownCode(error, NativeAccountReviewError, nativeCodes);
    if (code === 'HOST_LIMITS') fail('HOST_LIMITS');
    nativeError(error);
  }

  return Object.freeze({
    review(input: AccountProjectionReviewInput): AccountProjectionReviewHandle {
      requireOpen();
      clearLocal();
      if (busy) {
        burn();
        fail('REENTRANT');
      }
      try {
        child!.invalidate('reset');
      } catch (error) {
        nativeError(error);
      }
      busy = true;
      const startingEpoch = epoch;
      try {
        const inputFields = dataRecord(input, inputNames, 'HOST_INPUT');
        let decoded: ReturnType<typeof decodeAccountIntent>;
        let raw: Uint8Array;
        try {
          decoded = decodeAccountIntent(inputFields.unsignedBytes as Uint8Array, {
            maxInputBytes: Math.min(317, limits.maxUnsignedBytes),
            maxOutputBytes: 317,
          });
          raw = encodeAccountIntent(decoded, defaultAccountIntentLimits());
        } catch (error) {
          const code = knownCode(error, AccountIntentError, rawCodes);
          if (code !== undefined) fail(`RAW_${code as AccountIntentErrorCode}`);
          fail('RAW_INTERNAL');
        }
        requireUnchanged(startingEpoch);
        const bindingLength = (typedArrayLength.call(raw) as number) + 638;
        if (
          bindingLength > limits.maxEvidenceBytes ||
          bindingLength > limits.maxAccountContextBytes
        )
          fail('BINDING_LIMIT');
        const nativeHandle = child!.review({
          unsignedBytes: raw,
          expectation: {
            networkID: decoded.networkID,
            chainIDLE: decoded.chainIDLE,
            genesisHash: decoded.genesisHash,
            rulesDigest: decoded.rulesDigest,
            sender: decoded.sender,
            generation: decoded.generation,
            nonce: decoded.nonce,
          },
          sourceID: inputFields.sourceID as Uint8Array,
          revision: inputFields.revision as number,
          validForMs: inputFields.validForMs as number,
        });
        requireUnchanged(startingEpoch);
        const owned = child!.inspect(nativeHandle);
        requireUnchanged(startingEpoch);
        let projection: DeclaredAccountProjection;
        try {
          projection = calculateDeclaredAccountProjection(
            owned.unsignedBytes,
            inputFields.given as DeclaredAccountGiven,
            inputFields.parameters as DeclaredAccountParameters,
          );
        } catch (error) {
          const code = knownCode(error, AccountProjectionError, planCodes);
          if (code !== undefined) fail(`PLAN_${code as AccountProjectionErrorCode}`);
          fail('REVIEW_INVALIDATED');
        }
        requireUnchanged(startingEpoch);
        const projected = projectionBytes(projection);
        const display = binding('SFPVIEW1', owned.unsignedBytes, owned.sourceID, projected);
        const account = binding('SFPACCT1', owned.unsignedBytes, owned.sourceID, projected);
        const calculation = binding('SFPCALC1', owned.unsignedBytes, owned.sourceID, projected);
        child!.inspect(nativeHandle);
        requireUnchanged(startingEpoch);
        const handle = Object.freeze(Object.create(null)) as AccountProjectionReviewHandle;
        const record: ReviewRecord = {
          handle,
          nativeHandle,
          projection,
          display,
          account,
          calculation,
          epoch,
        };
        reviews.set(handle, record);
        active = record;
        return handle;
      } catch (error) {
        const changed = epoch !== startingEpoch;
        burn();
        requireOpen();
        if (changed) fail('REVIEW_INVALIDATED');
        translate(error);
      } finally {
        busy = false;
      }
    },

    inspect(handle: AccountProjectionReviewHandle): AccountProjectionReviewSnapshot {
      requireOpen();
      if (busy) {
        burn();
        fail('REENTRANT');
      }
      if (typeof handle !== 'object' || handle === null) fail('REVIEW_INVALIDATED');
      const record = reviews.get(handle);
      if (record === undefined || record !== active || record.epoch !== epoch)
        fail('REVIEW_INVALIDATED');
      busy = true;
      const startingEpoch = epoch;
      try {
        const snapshot = child!.inspect(record.nativeHandle);
        requireUnchanged(startingEpoch);
        return {
          unsignedBytes: snapshot.unsignedBytes,
          sourceID: snapshot.sourceID,
          revision: snapshot.revision,
          expiresAtMs: snapshot.expiresAtMs,
          details: snapshot.details,
          projection: record.projection,
          displayBindingBytes: copyOwned(record.display),
          accountBindingBytes: copyOwned(record.account),
          calculationBindingBytes: copyOwned(record.calculation),
          simulationBindingBytes: snapshot.simulationBindingBytes,
          trust: 'unverified_given_state',
          simulation: 'not_provided',
          signing: 'unavailable',
        };
      } catch (error) {
        const changed = epoch !== startingEpoch;
        burn();
        requireOpen();
        if (changed) fail('REVIEW_INVALIDATED');
        translate(error);
      } finally {
        busy = false;
      }
    },

    invalidate(reason: AuthorizationInvalidation): void {
      requireOpen();
      clearLocal();
      if (busy) {
        burn();
        fail('REENTRANT');
      }
      try {
        child!.invalidate(reason);
      } catch (error) {
        nativeError(error);
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      clearLocal();
      child!.dispose();
    },
  });
}
