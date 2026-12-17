/** Actual RN lifecycle diagnostic; public static data never authorizes funds. */
import { AppState, Platform } from 'react-native';
import {
  createNativeAccountDeclarationReviewController,
  NativeAccountReviewError,
  type NativeAccountDeclarationReviewController,
} from '../../../packages/wallet-ui/src/accountReviewNative';
import type { AccountDeclarationReviewHandle } from '../../../packages/wallet-ui/src/accountReview';
import { defaultAuthorizationLimits } from '../../../packages/wallet-ui/src/authorization';

interface Statement {
  id: string;
  rawHex: string;
  fields: Record<string, string | number>;
}
const wire = require('../../vectors/transactions/account-wire-v0.1.json') as {
  format: string;
  statements: Statement[];
};
const statement = wire.statements.find((entry) => entry.id === 'wide-transfer')!;
function bytes(value: string): Uint8Array {
  const out = new Uint8Array(value.length / 2);
  for (let index = 0; index < out.length; index++)
    out[index] = parseInt(value.slice(index * 2, index * 2 + 2), 16);
  return out;
}
function input(validForMs: number) {
  const fields = statement.fields;
  return {
    unsignedBytes: bytes(statement.rawHex),
    expectation: {
      networkID: bytes(fields.networkIDHex as string),
      chainIDLE: bytes(fields.chainIDLEHex as string),
      genesisHash: bytes(fields.genesisHashHex as string),
      rulesDigest: bytes(fields.rulesDigestHex as string),
      sender: bytes(fields.senderHex as string),
      generation: fields.generation as string,
      nonce: fields.nonce as string,
    },
    sourceID: Uint8Array.from({ length: 32 }, (_, index) => index),
    revision: 1,
    validForMs,
  };
}

export interface NativeLifecycleDiagnosticReport {
  format: 'superfast.f8.android-review-lifecycle-result.v1';
  meaning: 'actual native lifecycle review diagnostic; no trusted state, signing or submission';
  result: 'passed' | 'failed';
  engine: {
    hermesInternalPresent: boolean;
    nativePerformanceNowPresent: boolean;
    runtimeProperties: Record<string, unknown>;
  };
  clockSamples: number[];
  counts: { assertions: number; events: number; rawFacts: number };
  stages: { name: string; result: 'passed' | 'failed' }[];
  nativeEventObservations: { event: string; state: string | null; phase: string }[];
  errors: { stage: string; code: string }[];
}
export interface NativeLifecycleDiagnosticEvent {
  format: 'superfast.f8.android-review-lifecycle-event.v1';
  phase: string;
  event?: string;
  state?: string | null;
}
export interface NativeLifecycleDiagnosticControl {
  disposeFromButton(): void;
  cleanup(): void;
}
class DiagnosticFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** No alternate clock or lifecycle ports are accepted by this actual device run. */
export function startNativeLifecycleDiagnostic(
  onEvent: (event: NativeLifecycleDiagnosticEvent) => void,
  onResult: (report: NativeLifecycleDiagnosticReport) => void,
): NativeLifecycleDiagnosticControl {
  const globalRuntime = globalThis as unknown as {
    nativePerformanceNow?: () => number;
    HermesInternal?: { getRuntimeProperties?: () => Record<string, unknown> };
  };
  let runtimeProperties: Record<string, unknown> = {};
  try {
    runtimeProperties = globalRuntime.HermesInternal?.getRuntimeProperties?.() ?? {};
  } catch {
    /* Observational properties never grant authority. */
  }
  const report: NativeLifecycleDiagnosticReport = {
    format: 'superfast.f8.android-review-lifecycle-result.v1',
    meaning: 'actual native lifecycle review diagnostic; no trusted state, signing or submission',
    result: 'failed',
    engine: {
      hermesInternalPresent: globalRuntime.HermesInternal !== undefined,
      nativePerformanceNowPresent: typeof globalRuntime.nativePerformanceNow === 'function',
      runtimeProperties,
    },
    clockSamples: [],
    counts: { assertions: 0, events: 0, rawFacts: 1 },
    stages: [],
    nativeEventObservations: [],
    errors: [],
  };
  let controller: NativeAccountDeclarationReviewController | undefined;
  let phase = 'initializing';
  let finished = false;
  let cleanedUp = false;
  let timedOut: ReturnType<typeof setTimeout> | undefined;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let expiryHandle: AccountDeclarationReviewHandle | undefined;
  let oldHandle: AccountDeclarationReviewHandle | undefined;
  let liveHandle: AccountDeclarationReviewHandle | undefined;
  let backgroundSeen = false;
  let resumeActiveSeen = false;
  let resumed = false;
  let blurAfterResume = false;
  let focusAfterResume = false;
  let disposed = false;
  let postDisposeBackground = false;
  const observers: { remove(): void }[] = [];
  function equal(actual: unknown, expected: unknown, code: string): void {
    report.counts.assertions++;
    if (actual !== expected) throw new DiagnosticFailure(code);
  }
  function sampleClock(): number {
    const value = globalRuntime.nativePerformanceNow!();
    equal(typeof value, 'number', 'CLOCK_TYPE');
    equal(
      Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER,
      true,
      'CLOCK_RANGE',
    );
    const prior = report.clockSamples[report.clockSamples.length - 1];
    if (prior !== undefined) equal(value >= prior, true, 'RAW_CLOCK_ROLLBACK');
    report.clockSamples.push(value);
    return value;
  }
  function emit(nextPhase: string, event?: string, state?: string | null): void {
    phase = nextPhase;
    onEvent({
      format: 'superfast.f8.android-review-lifecycle-event.v1',
      phase,
      ...(event === undefined ? {} : { event }),
      ...(state === undefined ? {} : { state }),
    });
  }
  function refused(action: () => unknown, codes: readonly string[]): void {
    try {
      action();
    } catch (failure) {
      equal(failure instanceof NativeAccountReviewError, true, 'ERROR_CLASS');
      const typed = failure as NativeAccountReviewError;
      if (!codes.includes(typed.code)) throw new DiagnosticFailure(`UNEXPECTED_${typed.code}`);
      equal(typed.message, typed.code, 'FIXED_ERROR_MESSAGE');
      return;
    }
    throw new DiagnosticFailure('EXPECTED_REFUSAL');
  }
  function oldRefused(): void {
    refused(
      () => controller!.inspect(oldHandle!),
      ['DECL_AUTH_INVALID_REVIEW', 'DECL_REVIEW_INVALIDATED', 'REVIEW_INVALIDATED'],
    );
  }
  function freshReview(): AccountDeclarationReviewHandle {
    const handle = controller!.review(input(60_000));
    const snapshot = controller!.inspect(handle);
    equal(snapshot.signing, 'unavailable', 'SIGNING_BOUNDARY');
    equal(snapshot.trust, 'unverified_declaration', 'TRUST_BOUNDARY');
    equal(snapshot.simulation, 'not_provided', 'SIMULATION_BOUNDARY');
    equal(snapshot.details.senderHex, statement.fields.senderHex, 'DECLARATION_SENDER');
    equal(snapshot.details.nonce, statement.fields.nonce, 'DECLARATION_NONCE');
    return handle;
  }
  function disposedRefused(): void {
    refused(() => controller!.review(input(1000)), ['DISPOSED']);
    refused(() => controller!.inspect(liveHandle!), ['DISPOSED']);
    refused(() => controller!.invalidate('reset'), ['DISPOSED']);
  }
  function beginExpiry(): void {
    if (expiryTimer !== undefined) clearTimeout(expiryTimer);
    expiryHandle = undefined;
    let expiresAtMs: number;
    try {
      expiryHandle = controller!.review(input(1000));
      expiresAtMs = controller!.inspect(expiryHandle).expiresAtMs;
    } catch (failure) {
      if (
        failure instanceof NativeAccountReviewError &&
        failure.code === 'DECL_AUTH_NOT_FOREGROUND'
      ) {
        emit('initializing');
        return;
      }
      throw failure;
    }
    emit('waiting-real-expiry');
    const expiring = expiryHandle;
    expiryTimer = setTimeout(() => {
      if (cleanedUp || finished) return;
      try {
        equal(sampleClock() >= expiresAtMs, true, 'REAL_CLOCK_REACHED_EXPIRY');
        refused(() => controller!.inspect(expiring), ['DECL_AUTH_EXPIRED']);
        report.stages.push({ name: 'real-native-clock-expiry', result: 'passed' });
        expiryHandle = undefined;
        liveHandle = freshReview();
        oldHandle = liveHandle;
        emit('ready');
      } catch (failure) {
        fail('actual-expiry', failure);
      }
    }, 1400);
  }
  function completeResumeWhenInteractive(event: string): void {
    oldRefused();
    try {
      liveHandle = freshReview();
    } catch (failure) {
      // Android can publish active before window focus. Waiting for an actual
      // focus does not count as the later notification-bar focus test.
      if (
        failure instanceof NativeAccountReviewError &&
        failure.code === 'DECL_AUTH_NOT_FOREGROUND'
      ) {
        emit('awaiting-resume-focus', event, 'active');
        return;
      }
      throw failure;
    }
    resumed = true;
    report.stages.push({
      name: 'real-active-does-not-restore-old-and-permits-new-review',
      result: 'passed',
    });
    emit('resumed', event, 'active');
  }
  function finish(): void {
    if (finished) return;
    finished = true;
    if (timedOut !== undefined) clearTimeout(timedOut);
    if (expiryTimer !== undefined) clearTimeout(expiryTimer);
    report.result = report.errors.length === 0 ? 'passed' : 'failed';
    emit('final');
    onResult(report);
  }
  function fail(stage: string, failure: unknown): void {
    report.stages.push({ name: stage, result: 'failed' });
    report.errors.push({
      stage,
      code: failure instanceof DiagnosticFailure ? failure.code : 'UNEXPECTED_DIAGNOSTIC_ERROR',
    });
    finish();
  }
  function observe(event: string, state?: unknown): void {
    if (cleanedUp || finished) return;
    const nativeState = typeof state === 'string' ? state : null;
    report.counts.events++;
    report.nativeEventObservations.push({ event, state: nativeState, phase });
    try {
      sampleClock();
      if (disposed) {
        disposedRefused();
        if (event === 'change' && nativeState !== 'active') {
          postDisposeBackground = true;
          emit('disposed-background-observed', event, nativeState);
        } else if (event === 'change' && nativeState === 'active' && postDisposeBackground) {
          report.stages.push({
            name: 'real-post-dispose-background-and-active-no-revival',
            result: 'passed',
          });
          finish();
        }
        return;
      }
      if (phase === 'initializing' || phase === 'waiting-real-expiry') {
        // Native startup can deliver active/focus after an initial review.
        // Prove that it revoked that object, then start a separate TTL probe.
        // A revoked object must never count as proof of clock expiry.
        if (expiryHandle !== undefined) {
          oldHandle = expiryHandle;
          oldRefused();
          report.stages.push({ name: 'real-startup-event-revokes-probe', result: 'passed' });
        }
        beginExpiry();
        return;
      }
      if (event === 'change' && nativeState !== 'active') {
        oldHandle = liveHandle;
        oldRefused();
        backgroundSeen = true;
        report.stages.push({ name: 'real-background-revokes-live-handle', result: 'passed' });
        emit('background-observed', event, nativeState);
      } else if (event === 'change' && nativeState === 'active' && backgroundSeen && !resumed) {
        resumeActiveSeen = true;
        completeResumeWhenInteractive(event);
      } else if (event === 'focus' && backgroundSeen && resumeActiveSeen && !resumed) {
        completeResumeWhenInteractive(event);
      } else if (event === 'blur' && resumed) {
        oldHandle = liveHandle;
        oldRefused();
        blurAfterResume = true;
        report.stages.push({
          name: 'real-android-blur-revokes-interaction-review',
          result: 'passed',
        });
        emit('interaction-blur-observed', event);
      } else if (event === 'focus' && resumed && blurAfterResume) {
        oldRefused();
        liveHandle = freshReview();
        focusAfterResume = true;
        report.stages.push({ name: 'real-android-focus-permits-new-only', result: 'passed' });
        emit('interaction-focus-observed', event);
      } else emit(phase, event, nativeState);
    } catch (failure) {
      fail(`native-${event}`, failure);
    }
  }
  try {
    equal(report.engine.hermesInternalPresent, true, 'ACTUAL_HERMES_REQUIRED');
    equal(report.engine.nativePerformanceNowPresent, true, 'ACTUAL_NATIVE_CLOCK_REQUIRED');
    equal(Platform.OS, 'android', 'ACTUAL_ANDROID_REQUIRED');
    equal(wire.format, 'superfast.f2f3.account-wire-vectors.v1', 'PUBLIC_DECLARATION_FORMAT');
    sampleClock();
    controller = createNativeAccountDeclarationReviewController(defaultAuthorizationLimits());
    equal(Object.isFrozen(controller), true, 'PUBLIC_FROZEN');
    equal(
      Object.keys(controller).sort().join(','),
      'dispose,inspect,invalidate,review',
      'FOUR_PUBLIC_METHODS',
    );
    // The controller is registered first. Observe synchronously after its
    // listener, so consecutive native events cannot be confused with a review
    // created by an earlier deferred observer after both events were handled.
    for (const event of ['change', 'blur', 'focus'] as const)
      observers.push(
        AppState.addEventListener(event, (state?: unknown) => {
          observe(event, state);
        }),
      );
    report.stages.push({ name: 'actual-native-hook-and-controller-installed', result: 'passed' });
    beginExpiry();
    timedOut = setTimeout(
      () => fail('real-lifecycle-sequence', new DiagnosticFailure('DEVICE_SEQUENCE_TIMEOUT')),
      180_000,
    );
  } catch (failure) {
    fail('initialization', failure);
  }
  return Object.freeze({
    disposeFromButton(): void {
      if (cleanedUp || finished || disposed) return;
      try {
        equal(resumed, true, 'REAL_BACKGROUND_AND_RESUME_REQUIRED');
        equal(blurAfterResume && focusAfterResume, true, 'REAL_ANDROID_BLUR_FOCUS_REQUIRED');
        controller!.dispose();
        disposed = true;
        disposedRefused();
        controller!.dispose();
        report.stages.push({
          name: 'actual-touch-dispose-all-methods-refused-and-idempotent',
          result: 'passed',
        });
        emit('disposed');
      } catch (failure) {
        fail('dispose-button', failure);
      }
    },
    cleanup(): void {
      if (cleanedUp) return;
      cleanedUp = true;
      if (timedOut !== undefined) clearTimeout(timedOut);
      if (expiryTimer !== undefined) clearTimeout(expiryTimer);
      controller?.dispose();
      for (const observer of observers) {
        try {
          observer.remove();
        } catch {
          /* No observer failure restores authority. */
        }
      }
    },
  });
}
