jest.mock('@/utils/chain', () => ({
  findChain: jest.fn(),
}));

jest.mock('@/utils/token', () => ({
  customTestnetTokenToTokenItem: jest.fn(token => token),
}));

jest.mock('@/constant/chains', () => ({
  updateChainStore: jest.fn(),
}));

jest.mock('@/store/customTestnet', () => ({
  syncCustomTestnetStore: jest.fn(),
}));

jest.mock('../storage/mmkv', () => ({ appStorage: undefined }));

jest.mock('viem/actions', () => ({
  getTransactionReceipt: jest.fn(),
}));

import { createClient, http } from 'viem';
import type { TransactionReceipt } from 'viem';
import { getTransactionReceipt } from 'viem/actions';
import { findChain } from '@/utils/chain';
import { createTestnetChain } from '@/core/utils/customTestnetChain';
import { CustomTestnetService } from './customTestnetService';
import axios from 'axios';

const hash = `0x${'ab'.repeat(32)}` as const;
const chain = createTestnetChain({
  id: 123456,
  name: 'Custom network',
  nativeTokenSymbol: 'ETH',
  rpcUrl: 'https://rpc.example',
});

describe('superfast client transport identity boundary (unit)', () => {
  const originalFetch = global.fetch;
  const network = {
    id: 31337,
    name: 'superfast',
    nativeTokenSymbol: 'SFAST',
    rpcUrl: 'http://127.0.0.1:8545',
    cosmosChainId: 'superfast-local-31337',
    cosmosRestUrl: 'http://127.0.0.1:1317',
    cometRpcUrl: 'http://127.0.0.1:26657',
  };
  let mismatch: boolean;
  let changeAfterBalance: boolean;
  let service: CustomTestnetService;
  let methods: string[];

  beforeEach(async () => {
    jest.mocked(findChain).mockReturnValue(undefined);
    jest.spyOn(axios, 'post').mockResolvedValue({ data: { result: '0x7a69' } });
    methods = [];
    mismatch = false;
    changeAfterBalance = false;
    global.fetch = jest.fn(async (input, init) => {
      const url = String(input);
      const request = init?.body ? JSON.parse(String(init.body)) : null;
      if (request) methods.push(request.method);
      let body;
      if (request) {
        body = {
          jsonrpc: '2.0',
          id: request.id,
          result:
            request.method === 'eth_chainId'
              ? '0x7a69'
              : request.method === 'eth_getBalance'
              ? '0xde0b6b3a7640001'
              : hash,
        };
        if (request.method === 'eth_getBalance' && changeAfterBalance)
          mismatch = true;
      } else if (url.includes('1317')) {
        body = {
          default_node_info: {
            network: mismatch ? 'other-chain' : network.cosmosChainId,
          },
        };
      } else {
        body = { result: { node_info: { network: network.cosmosChainId } } };
      }
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    service = new CustomTestnetService();
    const added = await service.add(network);
    expect(added).not.toHaveProperty('error');
    methods = [];
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('uses the real viem transport and preserves exact RPC quantity', async () => {
    await expect(
      service.getClient(network.id).request({
        method: 'eth_getBalance',
        params: ['0x1111111111111111111111111111111111111111', 'latest'],
      }),
    ).resolves.toBe('0xde0b6b3a7640001');
    expect(methods).toEqual(['eth_chainId', 'eth_getBalance', 'eth_chainId']);
  });

  it('rejects a balance if identity changes while the request is in flight', async () => {
    changeAfterBalance = true;
    await expect(
      service.getClient(network.id).request({
        method: 'eth_getBalance',
        params: ['0x1111111111111111111111111111111111111111', 'latest'],
      }),
    ).rejects.toThrow('链身份不一致');
  });

  it('blocks raw broadcast before sending any transaction on an inconsistent network', async () => {
    mismatch = true;
    await expect(
      service.getClient(network.id).request({
        method: 'eth_sendRawTransaction',
        params: ['0xdead'],
      }),
    ).rejects.toThrow('链身份不一致');
    expect(methods).toEqual(['eth_chainId']);
  });
});

describe('CustomTestnetService.getTx receipt status', () => {
  let service: CustomTestnetService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(findChain).mockReturnValue(chain);
    service = new CustomTestnetService();
    service.chains[chain.id] = createClient({ transport: http(chain.rpcUrl) });
  });

  it.each([
    ['success', 1],
    ['reverted', 0],
  ] as const)(
    'preserves a mined %s receipt as status %i',
    async (status, expectedStatus) => {
      jest.mocked(getTransactionReceipt).mockResolvedValue({
        transactionHash: hash,
        status,
        gasUsed: 21000n,
      } as TransactionReceipt);

      await expect(
        service.getTx({ chainId: chain.id, hash }),
      ).resolves.toMatchObject({
        hash,
        code: 0,
        status: expectedStatus,
        gas_used: 21000,
      });
    },
  );

  it('keeps an unavailable receipt unresolved instead of completing the transaction', async () => {
    jest
      .mocked(getTransactionReceipt)
      .mockRejectedValue(new Error('Receipt unavailable'));

    await expect(
      service.getTx({ chainId: chain.id, hash }),
    ).resolves.toMatchObject({
      hash,
      code: -1,
      status: 0,
      gas_used: 0,
    });
  });
});
