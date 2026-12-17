import { readOwnCommission, readValidators } from './validators';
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
const operator = 'superfastvaloper17w0adeg64ky0daxwd2ugyuneellmjgnxzw3cgd';
const validator = {
  operator_address: operator,
  description: { moniker: 'Example' },
  status: 'BOND_STATUS_BONDED',
  jailed: false,
  tokens: '123456789012345678901234567890',
  commission: { commission_rates: { rate: '0.100000000000000001' } },
};

describe('validator queries', () => {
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
  const response = (data: unknown) => ({
    ok: true,
    url: '',
    headers: { get: () => null },
    text: async () => JSON.stringify(data),
  });

  it('reads validator state and decimal commission exactly', async () => {
    fetchMock.mockResolvedValue(
      response({ validators: [validator], pagination: { next_key: null } }),
    );
    const result = await readValidators(profile);
    expect(result).toEqual([
      {
        address: operator,
        moniker: 'Example',
        status: 'BOND_STATUS_BONDED',
        jailed: false,
        tokens: '123456789012.34567890123456789',
        commissionPercent: '10.0000000000000001',
      },
    ]);
    expect(verifySuperfastNetwork).toHaveBeenCalledTimes(2);
  });

  it('reads only the selected operator commission and preserves fractional asfast', async () => {
    fetchMock.mockResolvedValue(
      response({
        commission: {
          commission: [{ denom: 'asfast', amount: '1000000000000000000.5' }],
        },
      }),
    );
    await expect(readOwnCommission(profile, account)).resolves.toBe(
      '1.0000000000000000005',
    );
    expect(fetchMock.mock.calls[0][0]).toContain(
      `/validators/${operator}/commission`,
    );
  });

  it('does not turn errors into a zero commission', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      url: '',
      headers: { get: () => null },
    });
    await expect(readOwnCommission(profile, account)).rejects.toThrow();
  });

  it('rejects an invalid rate instead of presenting it as chain data', async () => {
    fetchMock.mockResolvedValue(
      response({
        validators: [
          { ...validator, commission: { commission_rates: { rate: '1.1' } } },
        ],
        pagination: {},
      }),
    );
    await expect(readValidators(profile)).rejects.toThrow(
      'Invalid commission rate',
    );
  });

  it('rejects duplicated validators instead of presenting a misleading list', async () => {
    fetchMock.mockResolvedValue(
      response({ validators: [validator, validator], pagination: {} }),
    );
    await expect(readValidators(profile)).rejects.toThrow(
      'Duplicate validator address',
    );
  });
});
