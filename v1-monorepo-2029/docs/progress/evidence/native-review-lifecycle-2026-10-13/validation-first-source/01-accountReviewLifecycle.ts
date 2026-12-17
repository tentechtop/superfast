/**
 * Read-only account declaration lifecycle. Ports are for platform adaptation
 * and isolated tests; they are not a same-realm security or signing boundary.
 */

import {
  AccountDeclarationReviewError,
  createAccountDeclarationReviewSession,
  type AccountDeclarationExpectation,
  type AccountDeclarationReviewErrorCode,
  type AccountDeclarationReviewHandle,
  type AccountDeclarationReviewSession,
  type AccountDeclarationReviewSnapshot,
} from './accountReview';
import type { AuthorizationInvalidation, AuthorizationLimits } from './authorization';

export interface NativeAccountDeclarationReviewInput {
  readonly unsignedBytes: Uint8Array;
  readonly expectation: AccountDeclarationExpectation;
  readonly sourceID: Uint8Array;
  readonly revision: number;
  /** Local review duration in native monotonic milliseconds, not a chain TTL. */
  readonly validForMs: number;
}

export interface NativeAccountDeclarationReviewController {
  review(input: NativeAccountDeclarationReviewInput): AccountDeclarationReviewHandle;
  inspect(handle: AccountDeclarationReviewHandle): AccountDeclarationReviewSnapshot;
  invalidate(reason: AuthorizationInvalidation): void;
  dispose(): void;
}

export type NativeAccountReviewErrorCode =
  | 'HOST_LIMITS'
  | 'HOST_INPUT'
  | 'TTL'
  | 'CLOCK_UNAVAILABLE'
  | 'CLOCK_INVALID'
  | 'LIFECYCLE_UNAVAILABLE'
  | 'LIFECYCLE_FAILURE'
  | 'DISPOSED'
  | 'REENTRANT'
  | 'REVIEW_INVALIDATED'
  | `DECL_${AccountDeclarationReviewErrorCode}`;

export class NativeAccountReviewError extends Error {
  constructor(readonly code: NativeAccountReviewErrorCode) {
    super(code);
    this.name = 'NativeAccountReviewError';
  }
}

export type AccountReviewLifecycleEvent = 'change' | 'blur' | 'focus';

export interface AccountReviewLifecycleRuntime {
  readNativeNow(): number;
  available(): boolean;
  readState(): unknown;
  subscribe(
    event: AccountReviewLifecycleEvent,
    listener: (state?: unknown) => void,
  ): { remove(): void };
  readonly supportsInteractionFocus: boolean;
}

const inputNames = ['unsignedBytes', 'expectation', 'sourceID', 'revision', 'validForMs'];
const limitNames = [
  'maxUnsignedBytes',
  'maxEvidenceBytes',
  'maxAccountContextBytes',
  'maxReviewAgeMs',
];
const internalErrors = new WeakMap<object, NativeAccountReviewErrorCode>();

function fail(code: NativeAccountReviewErrorCode): never {
  const error = new NativeAccountReviewError(code);
  internalErrors.set(error, code);
  throw error;
}

function dataRecord(
  input: unknown,
  names: readonly string[],
  code: 'HOST_INPUT' | 'HOST_LIMITS',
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

/** Internal port factory; the production index only exposes the fixed RN adapter. */
export function createAccountDeclarationLifecycleController(
  suppliedLimits: AuthorizationLimits,
  runtime: AccountReviewLifecycleRuntime,
): NativeAccountDeclarationReviewController {
  if (arguments.length !== 2) fail('HOST_INPUT');
  const limitFields = dataRecord(suppliedLimits, limitNames, 'HOST_LIMITS');
  const limits = {
    maxUnsignedBytes: limitFields.maxUnsignedBytes,
    maxEvidenceBytes: limitFields.maxEvidenceBytes,
    maxAccountContextBytes: limitFields.maxAccountContextBytes,
    maxReviewAgeMs: limitFields.maxReviewAgeMs,
  } as AuthorizationLimits;

  let session: AccountDeclarationReviewSession | undefined;
  let disposed = false;
  let terminal: NativeAccountReviewErrorCode | undefined;
  let busy = false;
  let readingClock = false;
  let handlingEvent = false;
  let lastRawTime: number | undefined;
  let epoch: object = Object.freeze({});
  let state: unknown = null;
  let blurred = false;
  const removals: (() => void)[] = [];

  function clear(): void {
    epoch = Object.freeze({});
    session?.invalidate('reset');
  }

  function removeSubscriptions(): void {
    // Remove from our ownership before calling any external method, including
    // a remove that synchronously delivers a previously queued callback.
    const owned = removals.splice(0);
    for (const remove of owned) {
      try {
        remove();
      } catch {
        // Cleanup proceeds through every acquired subscription.
      }
    }
  }

  function close(code: NativeAccountReviewErrorCode): void {
    if (terminal === undefined) terminal = code;
    clear();
    session?.setForeground(false);
    removeSubscriptions();
  }

  function requireOpen(): void {
    if (disposed) fail('DISPOSED');
    if (terminal !== undefined) fail(terminal);
  }

  function requireUnchanged(startingEpoch: object): void {
    requireOpen();
    if (epoch !== startingEpoch) fail('REVIEW_INVALIDATED');
  }

  function translate(error: unknown): never {
    requireOpen();
    const fixedCode = internalErrors.get(error as object);
    if (fixedCode !== undefined) fail(fixedCode);
    if (error instanceof AccountDeclarationReviewError) fail(`DECL_${error.code}`);
    fail('REVIEW_INVALIDATED');
  }

  function now(): number {
    requireOpen();
    if (readingClock) {
      close('CLOCK_INVALID');
      fail('CLOCK_INVALID');
    }
    let raw: unknown;
    readingClock = true;
    try {
      raw = runtime.readNativeNow();
    } catch {
      close('CLOCK_INVALID');
      requireOpen();
      fail('CLOCK_INVALID');
    } finally {
      readingClock = false;
    }
    requireOpen();
    if (
      typeof raw !== 'number' ||
      !Number.isFinite(raw) ||
      raw < 0 ||
      raw > Number.MAX_SAFE_INTEGER ||
      (lastRawTime !== undefined && raw < lastRawTime)
    ) {
      close('CLOCK_INVALID');
      fail('CLOCK_INVALID');
    }
    // Compare the original floating sample before flooring: a sub-millisecond
    // rollback cannot hide behind the old authorization's integer coordinate.
    lastRawTime = raw;
    return Math.floor(raw);
  }

  function lifecycleAvailable(): void {
    let available: unknown;
    try {
      available = runtime.available();
    } catch {
      close('LIFECYCLE_FAILURE');
      fail('LIFECYCLE_FAILURE');
    }
    requireOpen();
    if (available !== true) {
      close('LIFECYCLE_UNAVAILABLE');
      fail('LIFECYCLE_UNAVAILABLE');
    }
  }

  function stateChecked(value: unknown): unknown {
    if (
      value !== null &&
      value !== 'active' &&
      value !== 'background' &&
      value !== 'inactive' &&
      value !== 'extension' &&
      value !== 'unknown'
    ) {
      close('LIFECYCLE_FAILURE');
      fail('LIFECYCLE_FAILURE');
    }
    return value;
  }

  function foreground(): boolean {
    return state === 'active' && !blurred;
  }

  function lifecycleEvent(event: AccountReviewLifecycleEvent, value?: unknown): void {
    // A removed listener may have already been queued by the native emitter.
    if (disposed || terminal !== undefined) return;
    if (handlingEvent) {
      close('LIFECYCLE_FAILURE');
      return;
    }
    handlingEvent = true;
    clear();
    try {
      lifecycleAvailable();
      if (event === 'change') state = stateChecked(value);
      else state = stateChecked(runtime.readState());
      if (event === 'blur') blurred = true;
      if (event === 'focus') blurred = false;
      requireOpen();
      // Even active/focus callbacks during a public operation changed epoch
      // above, so they can only allow a later, entirely new review attempt.
      session!.setForeground(foreground());
    } catch {
      if (!disposed && terminal === undefined) close('LIFECYCLE_FAILURE');
    } finally {
      handlingEvent = false;
    }
  }

  function subscribe(event: AccountReviewLifecycleEvent): void {
    const subscription = runtime.subscribe(event, (value) => lifecycleEvent(event, value));
    // Register cleanup ownership before reading the remove member. If that
    // access itself fails, initialization still attempts to remove this handle.
    let remove: unknown;
    removals.push(() => {
      const cleanup = typeof remove === 'function' ? remove : subscription?.remove;
      if (typeof cleanup === 'function') cleanup.call(subscription);
    });
    remove = subscription?.remove;
    if (typeof remove !== 'function') throw new Error();
    requireOpen();
  }

  try {
    // The existing session remains the numeric limits authority. Normalize
    // all invalid factory limits to the new adapter's fixed HOST_LIMITS code.
    try {
      session = createAccountDeclarationReviewSession(limits, now);
    } catch {
      fail('HOST_LIMITS');
    }
    if (
      runtime === null ||
      typeof runtime !== 'object' ||
      typeof runtime.readNativeNow !== 'function' ||
      typeof runtime.available !== 'function' ||
      typeof runtime.readState !== 'function' ||
      typeof runtime.subscribe !== 'function' ||
      typeof runtime.supportsInteractionFocus !== 'boolean'
    ) {
      fail('LIFECYCLE_FAILURE');
    }
    busy = true;
    lifecycleAvailable();
    now();
    subscribe('change');
    if (runtime.supportsInteractionFocus) {
      subscribe('blur');
      subscribe('focus');
    }
    // Subscribe before reading current state to avoid missing a transition
    // between the initial read and ownership of the change listener.
    state = stateChecked(runtime.readState());
    requireOpen();
    session.setForeground(foreground());
  } catch (error) {
    close(internalErrors.get(error as object) ?? 'LIFECYCLE_FAILURE');
    throw new NativeAccountReviewError(terminal!);
  } finally {
    busy = false;
  }

  return Object.freeze({
    review(input: NativeAccountDeclarationReviewInput): AccountDeclarationReviewHandle {
      requireOpen();
      // Invalid replacements burn the prior handle before any host traversal.
      clear();
      if (busy) fail('REENTRANT');
      busy = true;
      const startingEpoch = epoch;
      try {
        const fields = dataRecord(input, inputNames, 'HOST_INPUT');
        const ttl = fields.validForMs;
        if (
          typeof ttl !== 'number' ||
          !Number.isSafeInteger(ttl) ||
          ttl <= 0 ||
          ttl > limits.maxReviewAgeMs
        ) {
          fail('TTL');
        }
        requireUnchanged(startingEpoch);
        if (!foreground()) fail('DECL_AUTH_NOT_FOREGROUND');
        const currentTime = now();
        requireUnchanged(startingEpoch);
        if (currentTime > Number.MAX_SAFE_INTEGER - ttl) fail('TTL');
        const handle = session!.review({
          unsignedBytes: fields.unsignedBytes as Uint8Array,
          expectation: fields.expectation as AccountDeclarationExpectation,
          sourceID: fields.sourceID as Uint8Array,
          revision: fields.revision as number,
          expiresAtMs: currentTime + ttl,
        });
        requireUnchanged(startingEpoch);
        return handle;
      } catch (error) {
        const changed = epoch !== startingEpoch;
        clear();
        requireOpen();
        if (changed) fail('REVIEW_INVALIDATED');
        translate(error);
      } finally {
        busy = false;
      }
    },

    inspect(handle: AccountDeclarationReviewHandle): AccountDeclarationReviewSnapshot {
      requireOpen();
      if (busy) {
        clear();
        fail('REENTRANT');
      }
      busy = true;
      const startingEpoch = epoch;
      try {
        const snapshot = session!.inspect(handle);
        requireUnchanged(startingEpoch);
        return snapshot;
      } catch (error) {
        requireUnchanged(startingEpoch);
        translate(error);
      } finally {
        busy = false;
      }
    },

    invalidate(reason: AuthorizationInvalidation): void {
      requireOpen();
      clear();
      if (busy) fail('REENTRANT');
      try {
        session!.invalidate(reason);
      } catch (error) {
        translate(error);
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      clear();
      session!.setForeground(false);
      removeSubscriptions();
    },
  });
}
