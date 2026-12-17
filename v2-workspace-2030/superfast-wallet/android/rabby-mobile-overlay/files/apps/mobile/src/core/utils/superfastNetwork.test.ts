import {
  formatSfastRaw,
  isSuperfastNetwork,
  normalizeSuperfastEndpoint,
  validateSuperfastNetwork,
  verifySuperfastNetwork,
} from './superfastNetwork';

const network = {
  id: 31337,
  name: 'superfast',
  nativeTokenSymbol: 'SFAST',
  rpcUrl: 'http://127.0.0.1:8545',
  cosmosChainId: 'superfast-local-31337',
  cosmosRestUrl: 'http://127.0.0.1:1317',
  cometRpcUrl: 'http://127.0.0.1:26657',
};

describe('superfast public identity boundary (unit)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const setupNetwork = (mismatch?: 'evm' | 'rest' | 'comet') => {
    global.fetch = jest.fn(async (url: string) => ({
      ok: true,
      url,
      headers: { get: () => null },
      text: async () =>
        JSON.stringify(
          url.includes('8545')
            ? {
                jsonrpc: '2.0',
                id: 1,
                result: mismatch === 'evm' ? '0x1' : '0x7a69',
              }
            : url.includes('1317')
            ? {
                default_node_info: {
                  network:
                    mismatch === 'rest' ? 'other' : network.cosmosChainId,
                },
              }
            : {
                result: {
                  node_info: {
                    network:
                      mismatch === 'comet' ? 'other' : network.cosmosChainId,
                  },
                },
              },
        ),
    })) as unknown as typeof fetch;
  };

  it('preserves the smallest unit and values beyond JS safe integers', () => {
    expect(formatSfastRaw('1')).toBe('0.000000000000000001');
    expect(formatSfastRaw('1000000000000000001')).toBe('1.000000000000000001');
    expect(formatSfastRaw('10000000000000000000000000000')).toBe('10000000000');
    expect(() => formatSfastRaw('1e18')).toThrow();
  });

  it('requires SFAST and matching exact numeric chain suffix', () => {
    expect(validateSuperfastNetwork(network).evmChainId).toBe(BigInt(31337));
    expect(() => validateSuperfastNetwork({ ...network, id: 1 })).toThrow();
    expect(() =>
      validateSuperfastNetwork({
        ...network,
        cosmosChainId: 'superfast-local-031337',
      }),
    ).toThrow();
    expect(() =>
      validateSuperfastNetwork({ ...network, nativeTokenSymbol: 'ETH' }),
    ).toThrow();
    expect(isSuperfastNetwork({ nativeTokenSymbol: 'SFAST' })).toBe(true);
    expect(
      isSuperfastNetwork({ name: 'Other', nativeTokenSymbol: 'ETH' }),
    ).toBe(false);
  });

  it('accepts explicit LAN development endpoints but rejects insecure public endpoints and credentials', () => {
    expect(normalizeSuperfastEndpoint('http://192.168.1.10:8545/')).toBe(
      'http://192.168.1.10:8545',
    );
    for (const endpoint of [
      'http://example.com',
      'https://user:pass@example.com',
      'https://example.com?key=secret',
      'ftp://127.0.0.1',
    ]) {
      expect(() => normalizeSuperfastEndpoint(endpoint)).toThrow();
    }
  });

  it('checks all three identities and does not reuse a completed verification', async () => {
    setupNetwork();
    await verifySuperfastNetwork(network);
    expect(global.fetch).toHaveBeenCalledTimes(3);
    await verifySuperfastNetwork(network);
    expect(global.fetch).toHaveBeenCalledTimes(6);
  });

  it.each(['evm', 'rest', 'comet'] as const)(
    'rejects %s identity mismatch',
    async mismatch => {
      setupNetwork(mismatch);
      await expect(verifySuperfastNetwork(network)).rejects.toThrow(
        '链身份不一致',
      );
    },
  );

  it('rejects incomplete configuration before any network request', async () => {
    setupNetwork();
    await expect(
      verifySuperfastNetwork({ ...network, cosmosRestUrl: '' }),
    ).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
