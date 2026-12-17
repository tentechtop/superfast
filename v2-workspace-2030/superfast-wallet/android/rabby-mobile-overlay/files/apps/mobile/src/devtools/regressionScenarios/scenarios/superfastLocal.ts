import { apiCustomTestnet } from '@/core/apis/customTestnet';
import { verifySuperfastNetwork } from '@/core/utils/superfastNetwork';
import { customTestnetTokenToTokenItem } from '@/utils/token';
import { addressUtils } from '@rabby-wallet/base-utils';
import { readSuperfastLocalInput } from './superfastLocalInput';

export async function resolveSuperfastLocalPlan(
  params: Readonly<Record<string, string>>,
  accountAddress: string,
) {
  const input = readSuperfastLocalInput(params);
  if (!addressUtils.isSameAddress(accountAddress, input.fromAddress))
    throw new Error('Selected test account does not match the explicit sender');
  const existing = (await apiCustomTestnet.getCustomTestnetList()).find(
    chain => chain.id === input.chain.id,
  );
  if (
    existing &&
    [
      existing.rpcUrl,
      existing.cosmosChainId,
      existing.cosmosRestUrl,
      existing.cometRpcUrl,
    ].some(
      (value, index) =>
        value !==
        [
          input.chain.rpcUrl,
          input.chain.cosmosChainId,
          input.chain.cosmosRestUrl,
          input.chain.cometRpcUrl,
        ][index],
    )
  ) {
    throw new Error('Existing custom network does not match the local fixture');
  }
  const chain =
    existing || (await apiCustomTestnet.addCustomTestnet(input.chain));
  if ('error' in chain) throw new Error('Local network registration failed');
  await verifySuperfastNetwork(chain);
  const token = await apiCustomTestnet.getCustomTestnetToken({
    chainId: chain.id,
    address: accountAddress,
  });
  if (token.decimals !== 18 || BigInt(token.rawAmount) <= input.raw)
    throw new Error('Local account is not sufficiently funded');
  return {
    chain,
    token: customTestnetTokenToTokenItem(token),
    amount: input.amount,
    actualUsd: '0',
  };
}
