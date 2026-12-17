import {
  formatSfastAmount,
  getSuperfastEvmChainId,
  normalizeSuperfastEndpoint,
  parseSfastAmount,
  SuperfastNetworkError,
  verifySuperfastNetwork,
} from '@/utils/superfastNetwork';

const input = {
  cosmosChainId: 'superfast-local-777',
  rpcUrl: 'http://127.0.0.1:18545',
  restUrl: 'http://localhost:11317',
};
const rpcResponse = { jsonrpc: '2.0', id: 1, result: '0x309' };
const restResponse = { default_node_info: { network: input.cosmosChainId } };

function response(value: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => value,
  } as Response;
}

function endpoints(rpc: unknown = rpcResponse, rest: unknown = restResponse) {
  return jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    response(init?.method === 'POST' ? rpc : rest)
  );
}

describe('superfast exact SFAST units', () => {
  test.each([
    ['0', 0n],
    ['0.000000000000000001', 1n],
    ['1', 1000000000000000000n],
    ['123.456789012345678901', 123456789012345678901n],
    ['10000000000', 10000000000000000000000000000n],
    [
      '9007199254740993.000000000000000001',
      9007199254740993000000000000000001n,
    ],
  ])('round trips %s without numeric rounding', (amount, units) => {
    expect(parseSfastAmount(amount)).toBe(units);
    expect(formatSfastAmount(units)).toBe(amount);
    expect(formatSfastAmount(units.toString())).toBe(amount);
  });

  test('normalizes only insignificant fractional zeros', () => {
    expect(formatSfastAmount(parseSfastAmount('1.2300'))).toBe('1.23');
  });

  test.each([
    '',
    '-1',
    '1e18',
    'NaN',
    '1.0000000000000000001',
    ' 1',
    '01',
    '.1',
    '1.',
    '1,000',
  ])('rejects invalid SFAST %s', (amount) => {
    expect(() => parseSfastAmount(amount)).toThrow();
  });

  test.each(['-1', '1.5', '1e18', '', '01', ' 1'])(
    'rejects invalid base units %s',
    (units) => {
      expect(() => formatSfastAmount(units)).toThrow();
    }
  );

  test('rejects negative bigint and runtime number values', () => {
    expect(() => formatSfastAmount(-1n)).toThrow();
    expect(() => formatSfastAmount((1 as unknown) as bigint)).toThrow();
  });
});

describe('superfast network identity and endpoint validation', () => {
  test.each([
    ['superfast-1', 1],
    ['superfast-local-777', 777],
    ['superfast-testnet-12345', 12345],
    ['superfast-999999999999999', 999999999999999],
  ])('derives the exact EVM ID from %s', (id, expected) => {
    expect(getSuperfastEvmChainId(id)).toBe(expected);
  });

  test.each([
    'superfast-0',
    'superfast-01',
    'superfast-1000000000000000',
    'superfast-local-1-extra',
    'cosmos-1',
    'superfast-1.5',
    'superfast-1\n',
  ])('rejects unsupported chain ID %s', (id) => {
    expect(() => getSuperfastEvmChainId(id)).toThrow(SuperfastNetworkError);
  });

  test.each([
    ['http://127.0.0.1:8545/', 'http://127.0.0.1:8545'],
    ['http://localhost:1317', 'http://localhost:1317'],
    ['http://[::1]:8545/', 'http://[::1]:8545'],
    ['https://node.example/rpc/', 'https://node.example/rpc'],
  ])('accepts explicitly supplied endpoint %s', (url, expected) => {
    expect(normalizeSuperfastEndpoint(url, 'rpcUrl')).toBe(expected);
  });

  test.each([
    'http://node.example',
    'http://localhost.example',
    'http://192.168.1.2:8545',
    'https://user:password@node.example',
    'https://node.example?secret=value',
    'https://node.example/#fragment',
    'file:///tmp/node',
    'javascript:alert(1)',
    'ws://localhost:8546',
    'not-an-address',
    'https://node.\nexample',
    'https:\\node.example',
  ])('rejects unsafe or unsupported endpoint %s', (url) => {
    expect(() => normalizeSuperfastEndpoint(url, 'restUrl')).toThrow(
      SuperfastNetworkError
    );
  });
});

describe('superfast read-only dual endpoint verification', () => {
  test('produces only the existing wallet service input after both IDs match', async () => {
    const fetcher = endpoints();
    await expect(verifySuperfastNetwork(input, { fetcher })).resolves.toEqual({
      id: 777,
      name: 'superfast (superfast-local-777)',
      nativeTokenSymbol: 'SFAST',
      rpcUrl: input.rpcUrl,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenCalledWith(
      input.rpcUrl,
      expect.objectContaining({
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_chainId',
          params: [],
        }),
      })
    );
    expect(fetcher).toHaveBeenCalledWith(
      `${input.restUrl}/cosmos/base/tendermint/v1beta1/node_info`,
      expect.objectContaining({ method: 'GET' })
    );
  });

  test('preserves REST path prefixes', async () => {
    const fetcher = endpoints();
    await verifySuperfastNetwork(
      { ...input, restUrl: 'https://node.example/rest/' },
      { fetcher }
    );
    expect(fetcher).toHaveBeenCalledWith(
      'https://node.example/rest/cosmos/base/tendermint/v1beta1/node_info',
      expect.anything()
    );
  });

  test('does not contact endpoints when configuration is invalid', async () => {
    const fetcher = endpoints();
    await expect(
      verifySuperfastNetwork(
        { ...input, cosmosChainId: 'superfast-0' },
        { fetcher }
      )
    ).rejects.toMatchObject({ field: 'cosmosChainId' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  test('rejects an EVM mismatch and a Cosmos mismatch separately', async () => {
    await expect(
      verifySuperfastNetwork(input, {
        fetcher: endpoints({ ...rpcResponse, result: '0x1' }),
      })
    ).rejects.toMatchObject({ field: 'rpcUrl' });
    await expect(
      verifySuperfastNetwork(input, {
        fetcher: endpoints(rpcResponse, {
          default_node_info: { network: 'superfast-local-778' },
        }),
      })
    ).rejects.toMatchObject({ field: 'restUrl' });
  });

  test.each([
    null,
    777,
    [],
    {},
    { result: '0x309' },
    { ...rpcResponse, id: 2 },
    { ...rpcResponse, result: '777' },
    { ...rpcResponse, error: { message: 'failure' } },
  ])('rejects a malformed JSON-RPC envelope %#', async (rpc) => {
    await expect(
      verifySuperfastNetwork(input, { fetcher: endpoints(rpc) })
    ).rejects.toMatchObject({
      field: 'rpcUrl',
      message: 'EVM RPC 未返回有效的 eth_chainId',
    });
  });

  test('rejects missing node metadata', async () => {
    await expect(
      verifySuperfastNetwork(input, { fetcher: endpoints(rpcResponse, {}) })
    ).rejects.toMatchObject({ field: 'restUrl' });
  });

  test('reports HTTP and JSON failures without reflecting untrusted response content', async () => {
    const httpFailure = jest.fn(async () => response({}, 503));
    await expect(
      verifySuperfastNetwork(input, { fetcher: httpFailure })
    ).rejects.toThrow('HTTP 503');
    const invalidJson = jest.fn(
      async () =>
        (({
          ok: true,
          json: async () => {
            throw new Error('untrusted');
          },
        } as unknown) as Response)
    );
    await expect(
      verifySuperfastNetwork(input, { fetcher: invalidJson })
    ).rejects.toThrow('未返回有效的 JSON');
  });

  test('times out a stalled fetch even if the transport ignores AbortSignal', async () => {
    jest.useFakeTimers();
    try {
      const fetcher = jest.fn(() => new Promise<Response>(() => undefined));
      const verification = verifySuperfastNetwork(input, {
        fetcher,
        timeoutMs: 50,
      });
      const rejection = expect(verification).rejects.toThrow('请求超时');
      jest.advanceTimersByTime(50);
      await rejection;
      expect(fetcher.mock.calls.length).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });

  test('includes reading the response body in the timeout', async () => {
    jest.useFakeTimers();
    try {
      const fetcher = jest.fn(
        async () =>
          (({
            ok: true,
            json: () => new Promise(() => undefined),
          } as unknown) as Response)
      );
      const verification = verifySuperfastNetwork(input, {
        fetcher,
        timeoutMs: 50,
      });
      const rejection = expect(verification).rejects.toThrow('请求超时');
      await Promise.resolve();
      jest.advanceTimersByTime(50);
      await rejection;
    } finally {
      jest.useRealTimers();
    }
  });

  test('aborts pending requests and never starts a pre-cancelled request', async () => {
    const controller = new AbortController();
    const fetcher = jest.fn(() => new Promise<Response>(() => undefined));
    const verification = verifySuperfastNetwork(input, {
      fetcher,
      signal: controller.signal,
    });
    controller.abort();
    await expect(verification).rejects.toThrow('已取消');
    fetcher.mockClear();
    await expect(
      verifySuperfastNetwork(input, { fetcher, signal: controller.signal })
    ).rejects.toThrow('已取消');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
