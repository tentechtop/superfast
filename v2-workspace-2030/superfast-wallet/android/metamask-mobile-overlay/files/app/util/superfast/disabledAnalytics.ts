import type { AnalyticsPlatformAdapter } from '@metamask/analytics-controller';

/** A production privacy policy, not a test adapter. No network or persistence. */
export const createDisabledAnalyticsAdapter = (): AnalyticsPlatformAdapter => ({
  track: () => undefined,
  identify: () => undefined,
  view: () => undefined,
  onSetupCompleted: () => undefined,
});
