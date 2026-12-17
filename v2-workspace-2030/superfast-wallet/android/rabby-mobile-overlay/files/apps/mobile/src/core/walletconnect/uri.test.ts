import {
  isRabbyWalletConnectDeeplink,
  parseWalletConnectUri,
  parseWalletConnectUriFromLink,
} from './uri';

const WC_URI =
  'wc:abc123@2?relay-protocol=irn&symKey=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('walletconnect uri', () => {
  it('accepts raw wc uri', () => {
    expect(parseWalletConnectUri(WC_URI).uri).toBe(WC_URI);
  });

  it('extracts encoded uri params from deep links', () => {
    const link = `superfast-wallet://walletconnect?uri=${encodeURIComponent(
      WC_URI,
    )}`;
    expect(parseWalletConnectUri(link).uri).toBe(WC_URI);
    expect(parseWalletConnectUriFromLink(link)).toBe(WC_URI);
  });

  it('identifies superfast WalletConnect deeplink targets', () => {
    const link = `superfast-wallet://walletconnect?uri=${encodeURIComponent(
      WC_URI,
    )}`;
    expect(isRabbyWalletConnectDeeplink(link)).toBe(true);
    expect(
      isRabbyWalletConnectDeeplink(
        `superfast-wallet://wc?uri=${encodeURIComponent(WC_URI)}`,
      ),
    ).toBe(true);
    expect(
      isRabbyWalletConnectDeeplink(`superfast-wallet://walletconnect`),
    ).toBe(true);
    expect(
      isRabbyWalletConnectDeeplink(
        'superfast-wallet://walletconnect?uri=wc%3Aabc123%402%3Frelay-protocol%3Dirn',
      ),
    ).toBe(true);
    expect(
      isRabbyWalletConnectDeeplink(
        `superfast-wallet://clear-app-cache?uri=${encodeURIComponent(WC_URI)}`,
      ),
    ).toBe(false);
    expect(
      isRabbyWalletConnectDeeplink(
        `https://walletconnect?uri=${encodeURIComponent(WC_URI)}`,
      ),
    ).toBe(false);
  });

  it('rejects empty and malformed input', () => {
    expect(isRabbyWalletConnectDeeplink('rabby://walletconnect')).toBe(false);
    expect(() => parseWalletConnectUri('')).toThrow(
      'WalletConnect URI cannot be empty.',
    );
    expect(() => parseWalletConnectUri('https://rabby.io')).toThrow(
      'WalletConnect URI must start with wc:<topic>@2.',
    );
    expect(() =>
      parseWalletConnectUri('wc:abc123@2?relay-protocol=irn'),
    ).toThrow('WalletConnect URI is missing symKey or relay-protocol.');
  });
});
