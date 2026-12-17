export function isUpstreamService(input: string) {
  let host: string;
  try { host = new URL(input).hostname.toLowerCase().replace(/\.+$/, ''); }
  catch { return false; }
  return ['matomo.debank.com', 'google-analytics.com', 'sentry.io', 'download.rabby.io'].some(domain =>
    host === domain || host.endsWith(`.${domain}`));
}
