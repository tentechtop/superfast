/**
 * Complete review of an unverified account declaration. This adapter exposes
 * no confirmation, signing, submission, or authenticated state capability.
 */

import {
  AccountIntentError,
  decodeAccountIntent,
  defaultAccountIntentLimits,
  encodeAccountIntent,
  formatNativeAmountLE,
  type AccountIntentErrorCode,
  type UnverifiedAccountIntent,
} from './accountIntent';
import {
  AuthorizationError,
  createAuthorizationSession,
  type AuthorizationErrorCode,
  type AuthorizationInvalidation,
  type AuthorizationLimits,
  type AuthorizationReview,
} from './authorization';

export interface AccountDeclarationExpectation {
  readonly networkID: Uint8Array;
  readonly chainIDLE: Uint8Array;
  readonly genesisHash: Uint8Array;
  readonly rulesDigest: Uint8Array;
  readonly sender: Uint8Array;
  readonly generation: string;
  readonly nonce: string;
}

export interface AccountDeclarationReviewInput {
  readonly unsignedBytes: Uint8Array;
  /** Comparison input, not authenticated network or account state. */
  readonly expectation: AccountDeclarationExpectation;
  /** Local selection identity only; it does not authenticate the provider. */
  readonly sourceID: Uint8Array;
  readonly revision: number;
  readonly expiresAtMs: number;
}

declare const declarationReviewBrand: unique symbol;
export interface AccountDeclarationReviewHandle {
  readonly [declarationReviewBrand]: true;
}

export interface AccountDeclarationDetails {
  readonly version: number;
  readonly kind: number;
  readonly networkIDHex: string;
  readonly chainIDLEHex: string;
  readonly genesisHashHex: string;
  readonly rulesDigestHex: string;
  readonly senderHex: string;
  readonly generation: string;
  readonly nonce: string;
  readonly validFromHeight: string;
  readonly validThroughHeight: string;
  readonly maxFeeUnits: string;
  readonly resourceLimit: string;
  readonly maxUnitFeeUnits: string;
  readonly recipientHex: string;
  readonly amountUnits: string | null;
  readonly amountMode: 'declared' | 'all_releasable';
}

export interface AccountDeclarationReviewSnapshot {
  readonly unsignedBytes: Uint8Array;
  readonly sourceID: Uint8Array;
  readonly displayBindingBytes: Uint8Array;
  readonly accountBindingBytes: Uint8Array;
  readonly simulationBindingBytes: Uint8Array;
  readonly revision: number;
  readonly expiresAtMs: number;
  readonly details: AccountDeclarationDetails;
  readonly trust: 'unverified_declaration';
  readonly simulation: 'not_provided';
  readonly signing: 'unavailable';
}

export interface AccountDeclarationReviewSession {
  review(input: AccountDeclarationReviewInput): AccountDeclarationReviewHandle;
  inspect(handle: AccountDeclarationReviewHandle): AccountDeclarationReviewSnapshot;
  invalidate(reason: AuthorizationInvalidation): void;
  setForeground(foreground: boolean): void;
}

export type AccountDeclarationReviewErrorCode =
  | 'HOST_LIMITS'
  | 'HOST_INPUT'
  | 'HOST_EXPECTATION'
  | 'HOST_SOURCE'
  | 'SCOPE_MISMATCH'
  | 'REENTRANT'
  | 'REVIEW_INVALIDATED'
  | `RAW_${AccountIntentErrorCode}`
  | `AUTH_${AuthorizationErrorCode}`;

export class AccountDeclarationReviewError extends Error {
  constructor(readonly code: AccountDeclarationReviewErrorCode) {
    // Caller descriptors, bytes, and callback exception text stay private.
    super(code);
    this.name = 'AccountDeclarationReviewError';
  }
}

const inputNames = ['unsignedBytes', 'expectation', 'sourceID', 'revision', 'expiresAtMs'];
const expectationNames = [
  'networkID',
  'chainIDLE',
  'genesisHash',
  'rulesDigest',
  'sender',
  'generation',
  'nonce',
];
const limitNames = [
  'maxUnsignedBytes',
  'maxEvidenceBytes',
  'maxAccountContextBytes',
  'maxReviewAgeMs',
];
const typedArraySet = Uint8Array.prototype.set;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length')!.get!;

function fail(code: AccountDeclarationReviewErrorCode): never {
  throw new AccountDeclarationReviewError(code);
}

function dataRecord(
  input: unknown,
  names: readonly string[],
  code: 'HOST_LIMITS' | 'HOST_INPUT' | 'HOST_EXPECTATION',
): Record<string, unknown> {
  try {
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
      if (
        descriptor === undefined ||
        !descriptor.enumerable ||
        !Object.hasOwn(descriptor, 'value')
      ) {
        throw new Error();
      }
      result[name] = descriptor.value as unknown;
    }
    return result;
  } catch {
    fail(code);
  }
}

function translated(error: unknown): never {
  if (error instanceof AccountDeclarationReviewError) throw error;
  if (error instanceof AccountIntentError) fail(`RAW_${error.code}`);
  if (error instanceof AuthorizationError) fail(`AUTH_${error.code}`);
  fail('REVIEW_INVALIDATED');
}

function copyOwned(bytes: Uint8Array): Uint8Array {
  const result = new Uint8Array(typedArrayLength.call(bytes) as number);
  typedArraySet.call(result, bytes);
  return result;
}

/** Reuse the codec's complete fixed-carrier and canonical-u64 host checks. */
function expectationCopy(
  input: unknown,
  decoded: UnverifiedAccountIntent,
): AccountDeclarationExpectation {
  const fields = dataRecord(input, expectationNames, 'HOST_EXPECTATION');
  try {
    // This scratch declaration only validates and owns the seven host fields;
    // it never becomes the reviewed raw, displayed details, or a signature input.
    const scratch = decodeAccountIntent(
      encodeAccountIntent(
        {
          ...decoded,
          networkID: fields.networkID as Uint8Array,
          chainIDLE: fields.chainIDLE as Uint8Array,
          genesisHash: fields.genesisHash as Uint8Array,
          rulesDigest: fields.rulesDigest as Uint8Array,
          sender: fields.sender as Uint8Array,
          generation: fields.generation as string,
          nonce: fields.nonce as string,
        },
        defaultAccountIntentLimits(),
      ),
      defaultAccountIntentLimits(),
    );
    return {
      networkID: scratch.networkID,
      chainIDLE: scratch.chainIDLE,
      genesisHash: scratch.genesisHash,
      rulesDigest: scratch.rulesDigest,
      sender: scratch.sender,
      generation: scratch.generation,
      nonce: scratch.nonce,
    };
  } catch {
    fail('HOST_EXPECTATION');
  }
}

function sourceCopy(input: unknown, decoded: UnverifiedAccountIntent): Uint8Array {
  try {
    // maxFeeLE has the same strict fixed-32 carrier shape. Its use here is host
    // validation only and cannot change the actual fee or reviewed raw bytes.
    const scratch = decodeAccountIntent(
      encodeAccountIntent(
        { ...decoded, maxFeeLE: input as Uint8Array },
        defaultAccountIntentLimits(),
      ),
      defaultAccountIntentLimits(),
    );
    return scratch.maxFeeLE;
  } catch {
    fail('HOST_SOURCE');
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  const length = typedArrayLength.call(left) as number;
  if (length !== (typedArrayLength.call(right) as number)) return false;
  for (let index = 0; index < length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function sameScope(intent: UnverifiedAccountIntent, expected: AccountDeclarationExpectation) {
  return (
    equalBytes(intent.networkID, expected.networkID) &&
    equalBytes(intent.chainIDLE, expected.chainIDLE) &&
    equalBytes(intent.genesisHash, expected.genesisHash) &&
    equalBytes(intent.rulesDigest, expected.rulesDigest) &&
    equalBytes(intent.sender, expected.sender) &&
    intent.generation === expected.generation &&
    intent.nonce === expected.nonce
  );
}

function hex(bytes: Uint8Array): string {
  const digits = '0123456789abcdef';
  const length = typedArrayLength.call(bytes) as number;
  let result = '';
  for (let index = 0; index < length; index++) {
    const byte = bytes[index]!;
    result += digits[byte >>> 4]! + digits[byte & 15]!;
  }
  return result;
}

function details(intent: UnverifiedAccountIntent): AccountDeclarationDetails {
  return Object.freeze({
    version: intent.version,
    kind: intent.kind,
    networkIDHex: hex(intent.networkID),
    chainIDLEHex: hex(intent.chainIDLE),
    genesisHashHex: hex(intent.genesisHash),
    rulesDigestHex: hex(intent.rulesDigest),
    senderHex: hex(intent.sender),
    generation: intent.generation,
    nonce: intent.nonce,
    validFromHeight: intent.validFromHeight,
    validThroughHeight: intent.validThroughHeight,
    maxFeeUnits: formatNativeAmountLE(intent.maxFeeLE),
    resourceLimit: intent.resourceLimit,
    maxUnitFeeUnits: formatNativeAmountLE(intent.maxUnitFeeLE),
    recipientHex: hex(intent.recipient),
    amountUnits: intent.kind === 0 ? formatNativeAmountLE(intent.amountLE) : null,
    amountMode: intent.kind === 0 ? 'declared' : 'all_releasable',
  });
}

function binding(domain: string, raw: Uint8Array, source: Uint8Array): Uint8Array {
  const length = typedArrayLength.call(raw) as number;
  const result = new Uint8Array(length + 46);
  for (let index = 0; index < 8; index++) result[index] = domain.charCodeAt(index);
  result[8] = 1;
  for (let index = 0; index < 4; index++) result[10 + index] = length >>> (index * 8);
  typedArraySet.call(result, raw, 14);
  typedArraySet.call(result, source, 14 + length);
  return result;
}

interface ReviewRecord {
  readonly handle: object;
  readonly authorizationReview: AuthorizationReview;
  readonly sourceID: Uint8Array;
  readonly details: AccountDeclarationDetails;
  readonly epoch: object;
}

/** Trusted lifecycle and monotonic elapsed milliseconds must be supplied. */
export function createAccountDeclarationReviewSession(
  suppliedLimits: AuthorizationLimits,
  readMonotonicMs: () => number,
): AccountDeclarationReviewSession {
  const fields = dataRecord(suppliedLimits, limitNames, 'HOST_LIMITS');
  // Numeric validity remains the responsibility of the existing factory.
  const limits = {
    maxUnsignedBytes: fields.maxUnsignedBytes,
    maxEvidenceBytes: fields.maxEvidenceBytes,
    maxAccountContextBytes: fields.maxAccountContextBytes,
    maxReviewAgeMs: fields.maxReviewAgeMs,
  } as AuthorizationLimits;
  let authorization: ReturnType<typeof createAuthorizationSession>;
  try {
    authorization = createAuthorizationSession(limits, readMonotonicMs);
  } catch (error) {
    translated(error);
  }
  const rawLimits = {
    maxInputBytes: Math.min(317, limits.maxUnsignedBytes),
    maxOutputBytes: 317,
  };
  const reviews = new WeakMap<object, ReviewRecord>();
  let active: ReviewRecord | undefined;
  let epoch: object = Object.freeze({});
  let busy = false;

  function clear(): void {
    if (active !== undefined) reviews.delete(active.handle);
    active = undefined;
    epoch = Object.freeze({});
    authorization.invalidate('reset');
  }

  function requireUnchanged(startingEpoch: object): void {
    if (epoch !== startingEpoch) fail('REVIEW_INVALIDATED');
  }

  return Object.freeze({
    review(input: AccountDeclarationReviewInput): AccountDeclarationReviewHandle {
      // Even malformed or background attempts burn the previous review first.
      clear();
      if (busy) fail('REENTRANT');
      busy = true;
      const startingEpoch = epoch;
      try {
        const inputFields = dataRecord(input, inputNames, 'HOST_INPUT');
        const decoded = decodeAccountIntent(inputFields.unsignedBytes as Uint8Array, rawLimits);
        const raw = encodeAccountIntent(decoded, defaultAccountIntentLimits());
        const expected = expectationCopy(inputFields.expectation, decoded);
        const sourceID = sourceCopy(inputFields.sourceID, decoded);
        if (!sameScope(decoded, expected)) fail('SCOPE_MISMATCH');
        requireUnchanged(startingEpoch);
        const authorizationReview = authorization.review({
          unsignedBytes: raw,
          context: {
            networkID: decoded.networkID,
            genesisHash: decoded.genesisHash,
            chainID: decoded.chainIDLE,
            rulesHash: decoded.rulesDigest,
            accountContextBytes: binding('SFDACCT1', raw, sourceID),
          },
          revision: inputFields.revision as number,
          displayBindingBytes: binding('SFDVIEW1', raw, sourceID),
          simulationBindingBytes: binding('SFDNSIM1', raw, sourceID),
          expiresAtMs: inputFields.expiresAtMs as number,
        });
        requireUnchanged(startingEpoch);
        const handle = Object.freeze(Object.create(null)) as AccountDeclarationReviewHandle;
        const record: ReviewRecord = {
          handle,
          authorizationReview,
          sourceID,
          details: details(decoded),
          epoch,
        };
        reviews.set(handle, record);
        active = record;
        return handle;
      } catch (error) {
        clear();
        translated(error);
      } finally {
        busy = false;
      }
    },

    inspect(handle: AccountDeclarationReviewHandle): AccountDeclarationReviewSnapshot {
      if (busy) {
        clear();
        fail('REENTRANT');
      }
      // A forged, foreign, or stale handle cannot consume another live review.
      // WeakMap lookup does not read caller fields or execute its descriptors.
      if (typeof handle !== 'object' || handle === null) fail('AUTH_INVALID_REVIEW');
      const record = reviews.get(handle);
      if (record === undefined || record !== active || record.epoch !== epoch) {
        fail('AUTH_INVALID_REVIEW');
      }
      busy = true;
      const startingEpoch = epoch;
      try {
        const prepared = authorization.inspect(record.authorizationReview);
        requireUnchanged(startingEpoch);
        return {
          unsignedBytes: prepared.unsignedBytes,
          sourceID: copyOwned(record.sourceID),
          displayBindingBytes: prepared.displayBindingBytes,
          accountBindingBytes: prepared.context.accountContextBytes,
          simulationBindingBytes: prepared.simulationBindingBytes,
          revision: prepared.revision,
          expiresAtMs: prepared.expiresAtMs,
          details: Object.freeze({ ...record.details }),
          trust: 'unverified_declaration',
          simulation: 'not_provided',
          signing: 'unavailable',
        };
      } catch (error) {
        clear();
        translated(error);
      } finally {
        busy = false;
      }
    },

    invalidate(reason: AuthorizationInvalidation): void {
      clear();
      try {
        authorization.invalidate(reason);
      } catch (error) {
        translated(error);
      }
    },

    setForeground(value: boolean): void {
      // A lifecycle call during preprocessing or clock callbacks cannot revive
      // an in-flight review, including a reentrant foreground=true callback.
      if (busy || value !== true) clear();
      try {
        authorization.setForeground(value);
      } catch (error) {
        translated(error);
      }
    },
  });
}
