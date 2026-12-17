/** Fixed React Native lifecycle and direct JSI monotonic clock adapter. */

import { AppState, Platform } from 'react-native';
import {
  createAccountDeclarationLifecycleController,
  NativeAccountReviewError,
  type NativeAccountDeclarationReviewController,
} from './accountReviewLifecycle';
import type { AuthorizationLimits } from './authorization';

export { NativeAccountReviewError } from './accountReviewLifecycle';
export type {
  NativeAccountDeclarationReviewInput,
  NativeAccountDeclarationReviewController,
  NativeAccountReviewErrorCode,
} from './accountReviewLifecycle';

/**
 * No caller clock or foreground switches. This controller only reviews
 * unverified declarations and exposes no confirmation or signing capability.
 */
export function createNativeAccountDeclarationReviewController(
  limits: AuthorizationLimits,
): NativeAccountDeclarationReviewController {
  if (arguments.length !== 1) throw new NativeAccountReviewError('HOST_INPUT');
  let nativeNow: unknown;
  try {
    nativeNow = (globalThis as typeof globalThis & { nativePerformanceNow?: unknown })
      .nativePerformanceNow;
  } catch {
    throw new NativeAccountReviewError('CLOCK_UNAVAILABLE');
  }
  if (typeof nativeNow !== 'function') {
    throw new NativeAccountReviewError('CLOCK_UNAVAILABLE');
  }
  // Capture the installed JSI function once. performance.now may use Date.now
  // in this RN version, so it is never an acceptable fallback here.
  const readNativeNow = nativeNow as () => number;
  let supportsInteractionFocus: boolean;
  try {
    supportsInteractionFocus = Platform.OS === 'android';
  } catch {
    throw new NativeAccountReviewError('LIFECYCLE_FAILURE');
  }
  return createAccountDeclarationLifecycleController(limits, {
    readNativeNow: () => readNativeNow(),
    available: () => AppState.isAvailable === true,
    readState: () => AppState.currentState,
    supportsInteractionFocus,
    subscribe: (event, listener) => {
      if (event === 'change') return AppState.addEventListener('change', listener);
      return AppState.addEventListener(event, () => listener());
    },
  });
}
