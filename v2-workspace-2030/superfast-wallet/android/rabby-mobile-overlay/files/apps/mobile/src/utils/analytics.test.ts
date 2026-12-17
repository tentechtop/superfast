import {
  analytics,
  matomoLogScreenView,
  matomoRequestEvent,
  syncFirebaseAnalyticsCollectionWithOptOut,
} from './analytics';
import { stats } from './stats';

jest.mock('@react-native-firebase/analytics', () => {
  throw new Error('Analytics native SDK must not be loaded by superfast');
});
jest.mock('@debank/festats', () => {
  throw new Error('Upstream statistics SDK must not be constructed');
});

describe('superfast telemetry disabled', () => {
  it('does not send events or initialize a native reporter, even through an enable call', async () => {
    const originalFetch = global.fetch;
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;
    try {
      await analytics.setAnalyticsCollectionEnabled(true);
      await syncFirebaseAnalyticsCollectionWithOptOut();
      await analytics.logEvent('wallet_open', { source: 'test' });
      await analytics.logScreenView({ screen_name: 'Home' });
      await matomoRequestEvent({ category: 'wallet', action: 'unlock' });
      await matomoLogScreenView({ name: 'Home' });
      stats.report('processDuration', { type: 'test' });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });
});
