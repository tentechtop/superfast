import { formatDecimalAsfast, readCosmosOverview } from './cosmos';
import { verifySuperfastNetwork } from './network';

jest.mock('./network', () => ({
  ...jest.requireActual('./network'),
  verifySuperfastNetwork: jest.fn(),
}));

const profile = {
  chainId: '900001',
  cosmosChainId: 'superfast-local-900001',
  rpcUrl: 'http://127.0.0.1:18545',
  cosmosRestUrl: 'http://127.0.0.1:11317',
  cometRpcUrl: 'http://127.0.0.1:26657',
};
const account = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';
const validator = 'superfastvaloper17w0adeg64ky0daxwd2ugyuneellmjgnxzw3cgd';

describe('Cosmos overview', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeEach(() => {
    global.fetch = fetchMock;
    fetchMock.mockReset();
    jest
      .mocked(verifySuperfastNetwork)
      .mockReset()
      .mockResolvedValue(undefined);
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  function response(data: unknown) {
    return {
      ok: true,
      url: '',
      headers: { get: () => null },
      text: async () => JSON.stringify(data),
    };
  }

  it('preserves large balances, pagination, fractional rewards and actual unbonding time', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('spendable_balances'))
        return response({
          balance: {
            denom: 'asfast',
            amount: '123456789012345678901234567890',
          },
        });
      if (url.includes('/delegations/')) {
        if (url.includes('pagination.key='))
          return response({
            delegation_responses: [
              { balance: { denom: 'asfast', amount: '2' } },
            ],
            pagination: { next_key: null },
          });
        return response({
          delegation_responses: [
            { balance: { denom: 'asfast', amount: '1000000000000000000' } },
          ],
          pagination: { next_key: 'YQ==' },
        });
      }
      if (url.includes('unbonding_delegations'))
        return response({
          unbonding_responses: [
            {
              validator_address: validator,
              entries: [
                {
                  balance: '100000000000000001',
                  completion_time: '2030-01-02T00:00:00Z',
                },
              ],
            },
          ],
          pagination: { next_key: null },
        });
      if (url.includes('/rewards'))
        return response({
          total: [
            {
              denom: 'asfast',
              amount: '1000000000000000000.500000000000000000',
            },
          ],
        });
      if (url.endsWith('/params'))
        return response({ params: { unbonding_time: '604800s' } });
      throw new Error(`Unexpected request: ${url}`);
    });

    const result = await readCosmosOverview(profile, account);

    expect(result.available).toBe('123456789012.34567890123456789');
    expect(result.staked).toBe('1.000000000000000002');
    expect(result.unbonding).toBe('0.100000000000000001');
    expect(result.rewards).toBe('1.0000000000000000005');
    expect(result.unbondingTime).toBe('604800s');
    expect(result.entries[0].completionTime).toBe('2030-01-02T00:00:00Z');
    expect(verifySuperfastNetwork).toHaveBeenCalledTimes(2);
  });

  it('refuses data when identity verification fails', async () => {
    jest
      .mocked(verifySuperfastNetwork)
      .mockRejectedValueOnce(new Error('identity mismatch'));
    await expect(readCosmosOverview(profile, account)).rejects.toThrow(
      'identity mismatch',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a repeated pagination cursor rather than showing a partial total', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('spendable_balances'))
        return response({ balance: { denom: 'asfast', amount: '0' } });
      if (url.includes('/delegations/'))
        return response({
          delegation_responses: [],
          pagination: { next_key: 'YQ==' },
        });
      if (url.includes('unbonding_delegations'))
        return response({ unbonding_responses: [], pagination: {} });
      if (url.includes('/rewards')) return response({ total: [] });
      return response({ params: { unbonding_time: '604800s' } });
    });
    await expect(readCosmosOverview(profile, account)).rejects.toThrow(
      'pagination cursor',
    );
  });

  it.each([
    ['1', '0.000000000000000001'],
    ['0.000000000000000001', '0.000000000000000000000000000000000001'],
    ['123000000000000000000', '123'],
  ])('formats decimal asfast %s exactly', (input, output) => {
    expect(formatDecimalAsfast(input)).toBe(output);
  });
});
