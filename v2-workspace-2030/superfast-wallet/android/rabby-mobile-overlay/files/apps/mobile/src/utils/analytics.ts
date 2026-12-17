/** superfast has no analytics backend or upstream analytics identity. */
export const syncFirebaseAnalyticsCollectionWithOptOut = async () => undefined;
export const analytics = {
  logEvent: async (..._args: unknown[]) => undefined,
  logScreenView: async (..._args: unknown[]) => undefined,
  setAnalyticsCollectionEnabled: async (..._args: unknown[]) => undefined,
};
export const matomoRequestEvent = async (_data: {
  category: string;
  action: string;
  label?: string;
  value?: number;
  transport?: unknown;
}) => undefined;
export const matomoLogScreenView = async (_data: { name: string }) => undefined;
export const gaEvent = matomoRequestEvent;
