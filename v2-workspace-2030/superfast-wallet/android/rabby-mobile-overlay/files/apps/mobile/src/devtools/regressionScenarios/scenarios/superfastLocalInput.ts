import type { TestnetChainBase } from '@/types/customTestnet';

/** Public fixture metadata only. Explicitly limited to a new USB-loopback chain. */
export function readSuperfastLocalInput(
  params: Readonly<Record<string, string>>,
) {
  const match = /^superfast-local-([1-9]\d{0,14})$/.exec(
    params.localCosmosChainId || '',
  );
  if (!match || params.chain !== `custom_${match[1]}`) {
    throw new Error(
      'Local scenario requires matching explicit superfast-local and EVM IDs',
    );
  }
  const endpoints = [params.localRpc, params.localRest, params.localComet];
  for (const endpoint of endpoints) {
    const port = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(endpoint || '');
    if (!port || +port[1] > 65535)
      throw new Error('Local scenario accepts USB loopback endpoints only');
  }
  const amount = params.amount || '';
  if (!/^(0|1|2)(?:\.\d{1,18})?$/.test(amount))
    throw new Error('Invalid exact SFAST test amount');
  const [whole, fraction = ''] = amount.split('.');
  const raw =
    BigInt(whole) * BigInt('1000000000000000000') +
    BigInt(fraction.padEnd(18, '0'));
  if (raw <= BigInt(0) || raw > BigInt('2000000000000000000'))
    throw new Error('Local test amount must be between 1 asfast and 2 SFAST');
  for (const address of [params.fromAddress, params.toAddress]) {
    if (
      !/^0x[0-9a-fA-F]{40}$/.test(address || '') ||
      BigInt(address) <= BigInt(65535)
    ) {
      throw new Error(
        'Local scenario requires explicit ordinary sender and recipient addresses',
      );
    }
  }
  const chain: TestnetChainBase = {
    id: Number(match[1]),
    name: params.localCosmosChainId,
    nativeTokenSymbol: 'SFAST',
    rpcUrl: params.localRpc,
    cosmosChainId: params.localCosmosChainId,
    cosmosRestUrl: params.localRest,
    cometRpcUrl: params.localComet,
  };
  return {
    chain,
    amount,
    raw,
    fromAddress: params.fromAddress,
    toAddress: params.toAddress,
  };
}
