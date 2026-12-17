import {
  verifyTransactionNetwork,
  NetworkBinding,
  requireTransactionSafety,
} from './transactionGuard';
import { loadSuperfastProfile } from './profileStorage';
import { verifySuperfastNetwork } from './network';

jest.mock('./profileStorage');
jest.mock('./network', () => ({
  ...jest.requireActual('./network'),
  verifySuperfastNetwork: jest.fn(),
}));

const stored = jest.mocked(loadSuperfastProfile);
const verify = jest.mocked(verifySuperfastNetwork);
const profile = {
  chainId: '0xdbba1',
  cosmosChainId: 'superfast-local-900001',
  rpcUrl: 'http://127.0.0.1:18545',
  cosmosRestUrl: 'http://127.0.0.1:11317',
  cometRpcUrl: 'http://127.0.0.1:26657',
};
const binding: NetworkBinding = {
  chainId: profile.chainId,
  rpcUrl: profile.rpcUrl,
  name: 'superfast',
  symbol: 'SFAST',
};

beforeEach(() => {
  jest.resetAllMocks();
  stored.mockResolvedValue(profile);
  verify.mockResolvedValue();
});

it('verifies the transaction RPC and reloads the saved binding', async () => {
  const read = jest.fn(() => binding);

  await expect(verifyTransactionNetwork(read)).resolves.toBe(true);

  expect(verify).toHaveBeenCalledWith(profile);
  expect(read).toHaveBeenCalledTimes(2);
  expect(stored).toHaveBeenCalledTimes(2);
});

it('rejects a missing profile before checking the network', async () => {
  stored.mockResolvedValue(undefined);

  await expect(verifyTransactionNetwork(() => binding)).rejects.toThrow(
    /Configure/u,
  );
  expect(verify).not.toHaveBeenCalled();
});

it('rejects an unverified fallback RPC', async () => {
  const fallback = { ...binding, rpcUrl: 'https://unverified.example' };

  await expect(verifyTransactionNetwork(() => fallback)).rejects.toThrow(
    /Configure/u,
  );
  expect(verify).not.toHaveBeenCalled();
});

it('rejects a provider change while identities are loading', async () => {
  const read = jest
    .fn()
    .mockReturnValueOnce(binding)
    .mockReturnValue({ ...binding, rpcUrl: 'https://changed.example' });

  await expect(verifyTransactionNetwork(read)).rejects.toThrow(/changed/u);
});

it('rejects deleted metadata while identities are loading', async () => {
  stored.mockResolvedValueOnce(profile).mockResolvedValueOnce(undefined);

  await expect(verifyTransactionNetwork(() => binding)).rejects.toThrow(
    /changed/u,
  );
});

it('propagates identity failures', async () => {
  verify.mockRejectedValue(new Error('identity mismatch'));

  await expect(verifyTransactionNetwork(() => binding)).rejects.toThrow(
    'identity mismatch',
  );
});

it('preserves ordinary EVM network behavior', async () => {
  stored.mockResolvedValue(undefined);
  const ethereum = {
    chainId: '0x1',
    rpcUrl: '',
    name: 'Ethereum',
    symbol: 'ETH',
  };

  await expect(verifyTransactionNetwork(() => ethereum)).resolves.toBe(false);

  expect(verify).not.toHaveBeenCalled();
});

it('blocks superfast preview signing and publishing until confirmation safety is complete', () => {
  expect(() => requireTransactionSafety(true)).toThrow(/not yet enabled/u);
  expect(() => requireTransactionSafety(false)).not.toThrow();
});

it('keeps enforcing a saved profile after its name is changed', async () => {
  const renamed = { ...binding, name: 'Other', symbol: 'ETH' };

  await expect(verifyTransactionNetwork(() => renamed)).rejects.toThrow(
    /Configure/u,
  );
});
