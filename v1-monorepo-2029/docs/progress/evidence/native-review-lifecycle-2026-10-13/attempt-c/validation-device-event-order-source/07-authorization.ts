/**
 * Isolated per-transaction review candidate. This module neither signs nor
 * proves a real user gesture, a valid simulation, or authenticated chain state.
 * Keep the session's confirming methods inside the trusted wallet UI boundary.
 */

export interface AuthorizationLimits {
  readonly maxUnsignedBytes: number;
  readonly maxEvidenceBytes: number;
  readonly maxAccountContextBytes: number;
  readonly maxReviewAgeMs: number;
}

const maximumLimits: AuthorizationLimits = Object.freeze({
  maxUnsignedBytes: 65_536,
  maxEvidenceBytes: 65_536,
  maxAccountContextBytes: 1_024,
  maxReviewAgeMs: 120_000,
});

/** Local work limits, not transaction schema or network protocol parameters. */
export function defaultAuthorizationLimits(): AuthorizationLimits {
  return { ...maximumLimits };
}

export interface AuthorizationContext {
  readonly networkID: Uint8Array;
  readonly genesisHash: Uint8Array;
  /** Exact 32-byte chain identifier carrier; no Number conversion. */
  readonly chainID: Uint8Array;
  readonly rulesHash: Uint8Array;
  /** Opaque canonical account/signing context; its schema is not frozen here. */
  readonly accountContextBytes: Uint8Array;
}

export interface PreparedAuthorization {
  readonly unsignedBytes: Uint8Array;
  readonly context: AuthorizationContext;
  readonly revision: number;
  /** Exact opaque binding to independently decoded display data. */
  readonly displayBindingBytes: Uint8Array;
  /** Exact opaque binding to the checked simulation and its state reference. */
  readonly simulationBindingBytes: Uint8Array;
  readonly expiresAtMs: number;
}

declare const reviewBrand: unique symbol;
declare const permitBrand: unique symbol;
export interface AuthorizationReview {
  readonly [reviewBrand]: true;
}
export interface AuthorizationPermit {
  readonly [permitBrand]: true;
}

export type AuthorizationInvalidation =
  | 'preparation-changed'
  | 'account-changed'
  | 'network-changed'
  | 'cancelled'
  | 'background'
  | 'reset';

export type AuthorizationErrorCode =
  | 'INVALID_LIMITS'
  | 'INVALID_PREPARATION'
  | 'INVALID_CLOCK'
  | 'CLOCK_ROLLBACK'
  | 'NOT_FOREGROUND'
  | 'INVALID_REVIEW'
  | 'INVALID_PERMIT'
  | 'EXPIRED'
  | 'PREPARATION_CHANGED'
  | 'INVALID_INVALIDATION_REASON';

export class AuthorizationError extends Error {
  constructor(readonly code: AuthorizationErrorCode) {
    // Never include supplied transaction, account, evidence, or callback text.
    super(code);
    this.name = 'AuthorizationError';
  }
}

export interface AuthorizationSession {
  review(prepared: PreparedAuthorization): AuthorizationReview;
  inspect(review: AuthorizationReview): PreparedAuthorization;
  /** Trusted UI calls this only after displaying this exact review and a gesture. */
  confirm(review: AuthorizationReview, currentPrepared: PreparedAuthorization): AuthorizationPermit;
  /** One attempt consumes the permit, including a failed or throwing attempt. */
  consume(
    permit: AuthorizationPermit,
    currentPrepared: PreparedAuthorization,
  ): PreparedAuthorization;
  invalidate(reason: AuthorizationInvalidation): void;
  /** Trusted lifecycle input; returning to foreground never restores authority. */
  setForeground(foreground: boolean): void;
}

function fail(code: AuthorizationErrorCode): never {
  throw new AuthorizationError(code);
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function object(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function dataRecord(
  input: unknown,
  names: readonly string[],
  code: 'INVALID_LIMITS' | 'INVALID_PREPARATION',
): { [name: string]: unknown } {
  if (!object(input)) fail(code);
  const prototype = Object.getPrototypeOf(input) as unknown;
  if (prototype !== Object.prototype && prototype !== null) fail(code);
  const result: { [name: string]: unknown } = Object.create(null);
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(input, name);
    if (descriptor === undefined || !Object.hasOwn(descriptor, 'value')) fail(code);
    result[name] = descriptor.value as unknown;
  }
  return result;
}

function limitsCopy(input: AuthorizationLimits): AuthorizationLimits {
  let fields: { [name: string]: unknown };
  try {
    fields = dataRecord(input, Object.keys(maximumLimits), 'INVALID_LIMITS');
  } catch {
    fail('INVALID_LIMITS');
  }
  const result = {
    maxUnsignedBytes: fields.maxUnsignedBytes,
    maxEvidenceBytes: fields.maxEvidenceBytes,
    maxAccountContextBytes: fields.maxAccountContextBytes,
    maxReviewAgeMs: fields.maxReviewAgeMs,
  };
  for (const key of Object.keys(maximumLimits) as (keyof AuthorizationLimits)[]) {
    const value = result[key];
    if (!positiveInteger(value) || value > maximumLimits[key]) {
      fail('INVALID_LIMITS');
    }
  }
  return Object.freeze(result) as AuthorizationLimits;
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype) as object;
const typedArrayLength = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'length')!.get!;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(typedArrayPrototype, 'buffer')!.get!;
const resizableBuffer = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'resizable')?.get;

function bytes(value: unknown, maximum: number, exact?: number): Uint8Array {
  if (!(value instanceof Uint8Array)) fail('INVALID_PREPARATION');
  // Use the intrinsic accessor: a hostile own "length" property cannot bypass
  // the budget. No allocation occurs until all carriers pass preflight below.
  const length = typedArrayLength.call(value) as number;
  const buffer = typedArrayBuffer.call(value) as unknown;
  if (length < 1 || length > maximum || (exact !== undefined && length !== exact)) {
    fail('INVALID_PREPARATION');
  }
  // Shared or resizable backing storage could change between preflight and
  // copy, including from a different worker. This local boundary excludes it.
  if (!(buffer instanceof ArrayBuffer) || resizableBuffer?.call(buffer) === true) {
    fail('INVALID_PREPARATION');
  }
  return value;
}

function preparedCopy(
  input: PreparedAuthorization,
  limits: AuthorizationLimits,
): PreparedAuthorization {
  const fields = dataRecord(
    input,
    [
      'unsignedBytes',
      'context',
      'revision',
      'displayBindingBytes',
      'simulationBindingBytes',
      'expiresAtMs',
    ],
    'INVALID_PREPARATION',
  );
  const revision = fields.revision;
  const expiresAtMs = fields.expiresAtMs;
  if (!positiveInteger(revision) || !positiveInteger(expiresAtMs)) {
    fail('INVALID_PREPARATION');
  }
  const context = dataRecord(
    fields.context,
    ['networkID', 'genesisHash', 'chainID', 'rulesHash', 'accountContextBytes'],
    'INVALID_PREPARATION',
  );
  const unsigned = bytes(fields.unsignedBytes, limits.maxUnsignedBytes);
  const display = bytes(fields.displayBindingBytes, limits.maxEvidenceBytes);
  const simulation = bytes(fields.simulationBindingBytes, limits.maxEvidenceBytes);
  const network = bytes(context.networkID, 32, 32);
  const genesis = bytes(context.genesisHash, 32, 32);
  const chain = bytes(context.chainID, 32, 32);
  const rules = bytes(context.rulesHash, 32, 32);
  const account = bytes(context.accountContextBytes, limits.maxAccountContextBytes);
  return {
    unsignedBytes: new Uint8Array(unsigned),
    context: {
      networkID: new Uint8Array(network),
      genesisHash: new Uint8Array(genesis),
      chainID: new Uint8Array(chain),
      rulesHash: new Uint8Array(rules),
      accountContextBytes: new Uint8Array(account),
    },
    revision,
    displayBindingBytes: new Uint8Array(display),
    simulationBindingBytes: new Uint8Array(simulation),
    expiresAtMs,
  };
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function samePrepared(left: PreparedAuthorization, right: PreparedAuthorization): boolean {
  return (
    left.revision === right.revision &&
    left.expiresAtMs === right.expiresAtMs &&
    equalBytes(left.unsignedBytes, right.unsignedBytes) &&
    equalBytes(left.displayBindingBytes, right.displayBindingBytes) &&
    equalBytes(left.simulationBindingBytes, right.simulationBindingBytes) &&
    equalBytes(left.context.networkID, right.context.networkID) &&
    equalBytes(left.context.genesisHash, right.context.genesisHash) &&
    equalBytes(left.context.chainID, right.context.chainID) &&
    equalBytes(left.context.rulesHash, right.context.rulesHash) &&
    equalBytes(left.context.accountContextBytes, right.context.accountContextBytes)
  );
}

interface Record {
  readonly kind: 'review' | 'permit';
  readonly handle: object;
  readonly prepared: PreparedAuthorization;
  readonly epoch: object;
}

/**
 * Volatile candidate only. The clock must be a trusted elapsed-time source,
 * rounded to integer milliseconds. A clock failure permanently closes this
 * instance; persisted handles or a new instance cannot restore any authority.
 */
export function createAuthorizationSession(
  suppliedLimits: AuthorizationLimits,
  readMonotonicMs: () => number,
): AuthorizationSession {
  const limits = limitsCopy(suppliedLimits);
  if (typeof readMonotonicMs !== 'function') fail('INVALID_CLOCK');
  const reviews = new WeakMap<object, Record>();
  const permits = new WeakMap<object, Record>();
  let active: Record | undefined;
  let epoch: object = Object.freeze({});
  let foreground = false;
  let clockFailed = false;
  let readingClock = false;
  let lastTime: number | undefined;

  function clear(): void {
    if (active !== undefined) {
      reviews.delete(active.handle);
      permits.delete(active.handle);
    }
    active = undefined;
    epoch = Object.freeze({});
  }

  function now(): number {
    if (clockFailed || readingClock) {
      clockFailed = true;
      clear();
      fail('INVALID_CLOCK');
    }
    let value: unknown;
    readingClock = true;
    try {
      value = readMonotonicMs();
    } catch {
      clockFailed = true;
      clear();
      fail('INVALID_CLOCK');
    } finally {
      readingClock = false;
    }
    if (clockFailed || typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      clockFailed = true;
      clear();
      fail('INVALID_CLOCK');
    }
    if (lastTime !== undefined && value < lastTime) {
      clockFailed = true;
      clear();
      fail('CLOCK_ROLLBACK');
    }
    lastTime = value;
    return value;
  }

  function requireForeground(): void {
    if (clockFailed) fail('INVALID_CLOCK');
    if (!foreground) fail('NOT_FOREGROUND');
  }

  function live(record: Record, code: 'INVALID_REVIEW' | 'INVALID_PERMIT'): void {
    requireForeground();
    const time = now();
    if (record !== active || record.epoch !== epoch) fail(code);
    if (time >= record.prepared.expiresAtMs) {
      clear();
      fail('EXPIRED');
    }
  }

  function find(
    map: WeakMap<object, Record>,
    handle: unknown,
    code: 'INVALID_REVIEW' | 'INVALID_PERMIT',
  ): Record {
    if (!object(handle)) fail(code);
    const record = map.get(handle);
    if (record === undefined || record !== active || record.epoch !== epoch) fail(code);
    return record;
  }

  function currentCopy(input: PreparedAuthorization, record: Record): PreparedAuthorization {
    let copied: PreparedAuthorization;
    try {
      copied = preparedCopy(input, limits);
    } catch {
      clear();
      fail('INVALID_PREPARATION');
    }
    // Reject even a reentrant lifecycle/preparation invalidation during input
    // access. Raw bytes, references, and revision must all still match.
    if (record.epoch !== epoch || !samePrepared(record.prepared, copied)) {
      clear();
      fail('PREPARATION_CHANGED');
    }
    return copied;
  }

  return Object.freeze({
    review(prepared: PreparedAuthorization): AuthorizationReview {
      requireForeground();
      clear();
      const startingEpoch = epoch;
      let copied: PreparedAuthorization;
      try {
        copied = preparedCopy(prepared, limits);
      } catch {
        clear();
        fail('INVALID_PREPARATION');
      }
      const time = now();
      if (!foreground || epoch !== startingEpoch) fail('INVALID_REVIEW');
      const remaining = copied.expiresAtMs - time;
      if (remaining <= 0) fail('EXPIRED');
      if (remaining > limits.maxReviewAgeMs) fail('INVALID_PREPARATION');
      const handle = Object.freeze(Object.create(null)) as AuthorizationReview;
      const record: Record = { kind: 'review', handle, prepared: copied, epoch };
      reviews.set(handle, record);
      active = record;
      return handle;
    },

    inspect(handle: AuthorizationReview): PreparedAuthorization {
      const record = find(reviews, handle, 'INVALID_REVIEW');
      live(record, 'INVALID_REVIEW');
      return preparedCopy(record.prepared, limits);
    },

    confirm(handle: AuthorizationReview, current: PreparedAuthorization): AuthorizationPermit {
      const record = find(reviews, handle, 'INVALID_REVIEW');
      live(record, 'INVALID_REVIEW');
      const copied = currentCopy(current, record);
      // A second time check covers work done while reading/copying input.
      live(record, 'INVALID_REVIEW');
      reviews.delete(handle);
      const permit = Object.freeze(Object.create(null)) as AuthorizationPermit;
      const permitted: Record = { kind: 'permit', handle: permit, prepared: copied, epoch };
      permits.set(permit, permitted);
      active = permitted;
      return permit;
    },

    consume(handle: AuthorizationPermit, current: PreparedAuthorization): PreparedAuthorization {
      const record = find(permits, handle, 'INVALID_PERMIT');
      // Burn before reading the clock or untrusted current preparation. Any
      // failure requires a fresh display and confirmation; no retry permit.
      permits.delete(handle);
      active = undefined;
      const consumingEpoch = epoch;
      try {
        requireForeground();
        const time = now();
        if (record.epoch !== epoch || epoch !== consumingEpoch) fail('INVALID_PERMIT');
        if (time >= record.prepared.expiresAtMs) fail('EXPIRED');
        const copied = currentCopy(current, record);
        const finalTime = now();
        if (!foreground || record.epoch !== epoch) fail('INVALID_PERMIT');
        if (finalTime >= record.prepared.expiresAtMs) fail('EXPIRED');
        return copied;
      } finally {
        // If a callback tried creating another review during consumption,
        // invalidate it as well. This attempt grants no retained authority.
        clear();
      }
    },

    invalidate(reason: AuthorizationInvalidation): void {
      clear();
      if (
        ![
          'preparation-changed',
          'account-changed',
          'network-changed',
          'cancelled',
          'background',
          'reset',
        ].includes(reason)
      ) {
        fail('INVALID_INVALIDATION_REASON');
      }
      if (reason === 'background') foreground = false;
    },

    setForeground(value: boolean): void {
      if (typeof value !== 'boolean') {
        clear();
        fail('NOT_FOREGROUND');
      }
      foreground = value;
      if (!foreground) clear();
    },
  });
}
