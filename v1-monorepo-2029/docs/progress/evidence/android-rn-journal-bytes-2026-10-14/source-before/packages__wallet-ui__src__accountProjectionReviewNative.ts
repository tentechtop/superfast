/** Fixed RN ports for local, unverified account projection review only. */

import { AppState, Platform } from 'react-native';
import {
  AccountProjectionReviewError,
  createAccountProjectionReviewController,
  type AccountProjectionReviewController,
} from './accountProjectionReview';
import type { AuthorizationLimits } from './authorization';

export { AccountProjectionReviewError } from './accountProjectionReview';
export type {
  AccountProjectionReviewInput,
  AccountProjectionReviewHandle,
  AccountProjectionReviewSnapshot,
  AccountProjectionReviewController,
  AccountProjectionReviewErrorCode,
} from './accountProjectionReview';

export function createNativeAccountProjectionReviewController(
  limits: AuthorizationLimits,
): AccountProjectionReviewController {
  if (arguments.length !== 1) throw new AccountProjectionReviewError('HOST_INPUT');
  let nativeNow: unknown;
  try {
    nativeNow = (globalThis as typeof globalThis & { nativePerformanceNow?: unknown })
      .nativePerformanceNow;
  } catch {
    throw new AccountProjectionReviewError('NATIVE_CLOCK_UNAVAILABLE');
  }
  if (typeof nativeNow !== 'function')
    throw new AccountProjectionReviewError('NATIVE_CLOCK_UNAVAILABLE');
  const readNativeNow = nativeNow as () => number;
  let supportsInteractionFocus: boolean;
  try {
    supportsInteractionFocus = Platform.OS === 'android';
  } catch {
    throw new AccountProjectionReviewError('NATIVE_LIFECYCLE_FAILURE');
  }
  return createAccountProjectionReviewController(limits, {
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
