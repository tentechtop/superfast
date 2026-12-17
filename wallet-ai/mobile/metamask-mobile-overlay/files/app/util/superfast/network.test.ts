import {
  decodeProfile,
  formatSfast,
  isLocalForwardedProfile,
  normalizeChainId,
  normalizeEndpoint,
  parseSfast,
  validateProfile,
  verifySuperfastNetwork,
  SuperfastProfile,
} from './network';

const profile: SuperfastProfile = {
  chainId: '900001',
  cosmosChainId: 'superfast-local-900001',
  rpcUrl: 'http://127.0.0.1:18545',
  cosmosRestUrl: 'http://127.0.0.1:11317',
  cometRpcUrl: 'http://127.0.0.1:26657',
};

describe('superfast amounts', () => {
  it.each([
    '0',
    '0.000000000000000001',
    '1.000000000000000001',
    '10000000000',
    '999999999999999999.123456789012345678',
  ])('round trips %s without floating point', (amount) => {
    const raw = parseSfast(amount);

    const display = formatSfast(raw);

    expect(display).toBe(amount);
  });

  it.each([
    '-1',
    '1e18',
    '1.0000000000000000001',
    ' 1',
    '01',
    'NaN',
    '1.',
    '9'.repeat(79),
  ])('rejects amount %s', (amount) => {
    expect(() => parseSfast(amount)).toThrow();
  });
});

describe('superfast endpoint validation', () => {
  it('recognizes USB forwarding only when all three endpoints are local', () => {
    expect(isLocalForwardedProfile(profile)).toBe(true);
    expect(
      isLocalForwardedProfile({
        ...profile,
        cosmosRestUrl: 'https://node.example',
      }),
    ).toBe(false);
  });
  it.each([
    'https://node.example',
    'http://localhost:8545',
    'http://127.0.0.1:8545',
    'http://[::1]:8545',
    'http://10.0.2.2:8545',
  ])('accepts %s', (url) => {
    expect(normalizeEndpoint(url)).toBe(url);
  });

  it.each([
    'http://node.example',
    'http://localhost.evil.test',
    'https://user:pass@node.example',
    'https://node.example?key=value',
    'https://node.example#fragment',
    'file:///tmp/node',
    'http://192.168.1.2:8545',
  ])('rejects %s', (url) => {
    expect(() => normalizeEndpoint(url)).toThrow();
  });

  it('normalizes EVM IDs without loss', () => {
    const input = '999999999999999';

    const normalized = normalizeChainId(input);

    expect(BigInt(normalized)).toBe(BigInt(input));
  });

  it('rejects a different Cosmos suffix', () => {
    const input = { ...profile, cosmosChainId: 'superfast-2' };

    expect(() => validateProfile(input)).toThrow(/matching/u);
  });

  it('rejects extra metadata fields', () => {
    const input = { ...profile, trusted: true };

    expect(() => decodeProfile(input)).toThrow(/Malformed/u);
  });
});

describe('three endpoint network verification', () => {
  const fetchMock = jest.fn();
  const originalFetch = global.fetch;
  beforeEach(() => {
    global.fetch = fetchMock;
    fetchMock.mockReset();
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  function responses(
    evmId = normalizeChainId(profile.chainId),
    cosmosId = profile.cosmosChainId,
  ) {
    const values = [
      { jsonrpc: '2.0', id: 1, result: evmId },
      { default_node_info: { network: cosmosId } },
      { result: { node_info: { network: profile.cosmosChainId } } },
    ];
    values.forEach((value) =>
      fetchMock.mockResolvedValueOnce({
        ok: true,
        headers: { get: () => null },
        text: async () => JSON.stringify(value),
      }),
    );
  }

  it('checks all endpoints again after a prior success', async () => {
    responses();
    responses();

    await verifySuperfastNetwork(profile);
    await verifySuperfastNetwork(profile);

    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('rejects an EVM mismatch', async () => {
    responses('0x1');

    await expect(verifySuperfastNetwork(profile)).rejects.toThrow(
      /identities/u,
    );
  });

  it('rejects a Cosmos REST mismatch', async () => {
    responses(normalizeChainId(profile.chainId), 'superfast-2');

    await expect(verifySuperfastNetwork(profile)).rejects.toThrow(
      /identities/u,
    );
  });

  it('rejects redirects', async () => {
    fetchMock.mockResolvedValue({ ok: true, url: 'https://different.example' });

    await expect(verifySuperfastNetwork(profile)).rejects.toThrow(
      /redirected/u,
    );
  });

  it('rejects an oversized response before parsing', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => '1048577' },
    });

    await expect(verifySuperfastNetwork(profile)).rejects.toThrow(
      /size limit/u,
    );
  });
});
