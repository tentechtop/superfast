/** Keep public wallet APIs while disabling upstream analytics identities. */
export const isSuperfastBuild = () => process.env.SUPERFAST_BUILD === 'true';
export function assertSuperfastServiceAllowed(value: string) {
  if (!isSuperfastBuild()) return;
  const hostname = new URL(value).hostname.toLowerCase().replace(/\.+$/, '');
  if (['matomo.debank.com', 'google-analytics.com', 'sentry.io'].some(domain => hostname === domain || hostname.endsWith(`.${domain}`))) {
    throw new Error('Analytics are disabled in superfast Wallet');
  }
}
