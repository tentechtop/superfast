/** Build-time fork policy: do not attach this product to upstream hosted services. */
export const isSuperfastBuild = () => process.env.SUPERFAST_BUILD === 'true';

export function assertSuperfastServiceAllowed(url: string) {
  if (!isSuperfastBuild()) return;
  const hostname = new URL(url).hostname.toLowerCase();
  if (
    ['rabby.io', 'debank.com'].some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    )
  ) {
    throw new Error(
      'superfast preview: upstream hosted service is unavailable'
    );
  }
}
