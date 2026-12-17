import type { TestnetChainBase } from '@/types/customTestnet';

/** Public network metadata only. No keyring, account or signing dependencies. */
export const isSuperfastNetwork = (chain: Partial<TestnetChainBase>) =>
  chain.nativeTokenSymbol?.toUpperCase() === 'SFAST' ||
  /^superfast(?:\b|-)/i.test(chain.name || '') ||
  !!(chain.cosmosChainId || chain.cosmosRestUrl || chain.cometRpcUrl);

export function formatSfastRaw(raw: string) {
  if (!/^(0|[1-9]\d*)$/.test(raw) || BigInt(raw) >= BigInt(1) << BigInt(256)) {
    throw new Error('无效 asfast 整数');
  }
  const digits = raw.padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/, '');
  return `${digits.slice(0, -18)}${fraction ? `.${fraction}` : ''}`;
}

export function normalizeSuperfastEndpoint(value: string) {
  const url = new URL(value);
  if (
    value.length > 2048 ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('节点 URL 不能包含凭据、查询参数或片段');
  }
  const host = url.hostname.toLowerCase();
  const octets = host.split('.');
  const privateIpv4 =
    octets.length === 4 &&
    octets.every(item => /^(0|[1-9]\d{0,2})$/.test(item) && +item < 256) &&
    (+octets[0] === 127 ||
      +octets[0] === 10 ||
      (+octets[0] === 192 && +octets[1] === 168) ||
      (+octets[0] === 172 && +octets[1] >= 16 && +octets[1] <= 31));
  if (
    url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      (host === 'localhost' || host === '[::1]' || privateIpv4)
    )
  ) {
    throw new Error('公网节点必须 HTTPS；HTTP 只允许本机或私有网络');
  }
  return url.toString().replace(/\/$/, '');
}

export function validateSuperfastNetwork(chain: TestnetChainBase) {
  const match = /^superfast-(?:(?:local|testnet)-)?([1-9]\d{0,14})$/.exec(
    chain.cosmosChainId || '',
  );
  if (
    !match ||
    !Number.isSafeInteger(+chain.id) ||
    BigInt(match[1]) !== BigInt(chain.id)
  ) {
    throw new Error('Cosmos 链 ID 的数字后缀必须与 EVM Chain ID 完全一致');
  }
  if (chain.nativeTokenSymbol !== 'SFAST') {
    throw new Error('superfast 原生币必须为 SFAST，精度固定为 18');
  }
  return {
    evm: normalizeSuperfastEndpoint(chain.rpcUrl),
    rest: normalizeSuperfastEndpoint(chain.cosmosRestUrl || ''),
    comet: normalizeSuperfastEndpoint(chain.cometRpcUrl || ''),
    cosmosChainId: chain.cosmosChainId!,
    evmChainId: BigInt(chain.id),
  };
}

async function readJson(url: string, body?: object) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      credentials: 'omit',
      redirect: 'error',
      signal: abort.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok || (response.url && response.url !== url)) {
      throw new Error('节点 HTTP 错误或发生重定向');
    }
    if (Number(response.headers.get('content-length')) > 1024 * 1024) {
      throw new Error('节点响应过大');
    }
    const text = await response.text();
    if (text.length > 1024 * 1024) {
      throw new Error('节点响应过大');
    }
    return JSON.parse(text);
  } finally {
    clearTimeout(timeout);
  }
}

// Coalesce simultaneous checks, never cache a previous successful identity.
const pending = new Map<string, Promise<void>>();
export async function verifySuperfastNetwork(chain: TestnetChainBase) {
  if (!isSuperfastNetwork(chain)) {
    return;
  }
  const config = validateSuperfastNetwork(chain);
  const binding = [
    config.cosmosChainId,
    config.evm,
    config.rest,
    config.comet,
  ].join('\n');
  const existing = pending.get(binding);
  if (existing) {
    return existing;
  }
  const work = (async () => {
    const [evm, rest, comet] = await Promise.all([
      readJson(config.evm, {
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      }),
      readJson(`${config.rest}/cosmos/base/tendermint/v1beta1/node_info`),
      readJson(`${config.comet}/status`),
    ]);
    if (
      evm.jsonrpc !== '2.0' ||
      evm.id !== 1 ||
      evm.error ||
      typeof evm.result !== 'string' ||
      !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(evm.result) ||
      BigInt(evm.result) !== config.evmChainId ||
      rest?.default_node_info?.network !== config.cosmosChainId ||
      comet?.result?.node_info?.network !== config.cosmosChainId
    ) {
      throw new Error('EVM、Cosmos REST 与 CometBFT 链身份不一致，已停止请求');
    }
  })();
  pending.set(binding, work);
  try {
    await work;
  } finally {
    if (pending.get(binding) === work) pending.delete(binding);
  }
}
