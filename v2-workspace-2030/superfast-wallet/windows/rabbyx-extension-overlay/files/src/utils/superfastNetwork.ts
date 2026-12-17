import type { TestnetChainBase } from '@/background/service/customTestnet';

export const SFAST_DECIMALS = 18;
export const SUPERFAST_REQUEST_TIMEOUT_MS = 10_000;
const SFAST_SCALE = 10n ** BigInt(SFAST_DECIMALS);

export interface SuperfastNetworkInput {
  cosmosChainId: string;
  rpcUrl: string;
  restUrl: string;
  cometRpcUrl: string;
}

export class SuperfastNetworkError extends Error {
  constructor(message: string, readonly field?: keyof SuperfastNetworkInput) {
    super(message);
    this.name = 'SuperfastNetworkError';
  }
}

/** Preserve the chain's integer base units; never pass a transaction amount through Number. */
export function parseSfastAmount(value: string): bigint {
  if (!/^(0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value)) {
    throw new Error('SFAST 金额须为非负十进制数，最多 18 位小数');
  }
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * SFAST_SCALE + BigInt(fraction.padEnd(18, '0'));
}

export function formatSfastAmount(value: bigint | string): string {
  if (typeof value !== 'string' && typeof value !== 'bigint') {
    throw new Error('asfast 金额必须使用字符串或 bigint，不能使用浮点数');
  }
  if (typeof value === 'string' && !/^(0|[1-9]\d*)$/.test(value)) {
    throw new Error('asfast 金额须为非负整数字符串');
  }
  const units = BigInt(value);
  if (units < 0n) throw new Error('asfast 金额不能为负数');
  const fraction = (units % SFAST_SCALE)
    .toString()
    .padStart(18, '0')
    .replace(/0+$/, '');
  return `${units / SFAST_SCALE}${fraction ? `.${fraction}` : ''}`;
}

export function getSuperfastEvmChainId(cosmosChainId: string): number {
  if (
    !/^superfast-(?:(?:local|testnet)-)?[1-9][0-9]{0,14}$/.test(cosmosChainId)
  ) {
    throw new SuperfastNetworkError(
      'Cosmos Chain ID 格式为 superfast-数字、superfast-local-数字或 superfast-testnet-数字；末段须为最多 15 位的正整数',
      'cosmosChainId'
    );
  }
  return Number(cosmosChainId.slice(cosmosChainId.lastIndexOf('-') + 1));
}

export function normalizeSuperfastEndpoint(
  value: string,
  field: 'rpcUrl' | 'restUrl' | 'cometRpcUrl'
): string {
  let url: URL;
  try {
    // URL silently normalizes backslashes and embedded control characters.
    if (
      value.includes('\\') ||
      [...value].some((character) => {
        const code = character.charCodeAt(0);
        return code <= 32 || code === 127;
      })
    ) {
      throw new Error();
    }
    url = new URL(value);
  } catch {
    throw new SuperfastNetworkError('请输入完整且有效的 HTTP(S) 地址', field);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new SuperfastNetworkError('仅支持 HTTP 或 HTTPS 地址', field);
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new SuperfastNetworkError(
      '地址不能包含用户名、密码、查询参数或片段',
      field
    );
  }
  const loopback =
    url.hostname === 'localhost' ||
    url.hostname === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(url.hostname);
  if (url.protocol === 'http:' && !loopback) {
    throw new SuperfastNetworkError(
      '公网地址必须使用 HTTPS；仅本机回环地址允许 HTTP',
      field
    );
  }
  return url.toString().replace(/\/$/, '');
}

interface VerifyOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function readEndpoint(
  url: string,
  field: 'rpcUrl' | 'restUrl' | 'cometRpcUrl',
  init: RequestInit,
  {
    fetcher = fetch,
    signal,
    timeoutMs = SUPERFAST_REQUEST_TIMEOUT_MS,
  }: VerifyOptions
): Promise<any> {
  const controller = new AbortController();
  const label = field === 'rpcUrl' ? 'EVM RPC' : field === 'restUrl' ? 'Cosmos REST' : 'CometBFT RPC';
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void = () => undefined;
  const stopped = new Promise<never>((_, reject) => {
    abort = () => {
      controller.abort();
      reject(new SuperfastNetworkError('已取消网络校验', field));
    };
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new SuperfastNetworkError(`${label} 请求超时，请检查节点地址`, field)
      );
    }, timeoutMs);
    if (signal?.aborted) abort();
  });
  try {
    if (signal?.aborted) return await stopped;
    return await Promise.race([
      stopped,
      (async () => {
        const response = await fetcher(url, {
          ...init,
          signal: controller.signal,
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
        });
        if (!response.ok) {
          throw new SuperfastNetworkError(
            `${label} 返回 HTTP ${response.status}`,
            field
          );
        }
        try {
          return await response.json();
        } catch {
          throw new SuperfastNetworkError(
            `${label} 未返回有效的 JSON 数据`,
            field
          );
        }
      })(),
    ]);
  } catch (error) {
    if (error instanceof SuperfastNetworkError) throw error;
    throw new SuperfastNetworkError(
      `${label} 连接失败，请检查节点、证书及访问权限`,
      field
    );
  } finally {
    clearTimeout(timer!);
    signal?.removeEventListener('abort', abort);
  }
}

/** Only reads public node metadata. This does not sign or authorize any wallet action. */
export async function verifySuperfastNetwork(
  input: SuperfastNetworkInput,
  options: VerifyOptions = {}
): Promise<TestnetChainBase> {
  const evmChainId = getSuperfastEvmChainId(input.cosmosChainId);
  const rpcUrl = normalizeSuperfastEndpoint(input.rpcUrl, 'rpcUrl');
  const restUrl = normalizeSuperfastEndpoint(input.restUrl, 'restUrl');
  const cometRpcUrl = normalizeSuperfastEndpoint(input.cometRpcUrl, 'cometRpcUrl');
  const [rpc, comet, cosmos] = await Promise.all([
    readEndpoint(
      rpcUrl,
      'rpcUrl',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_chainId',
          params: [],
        }),
      },
      options
    ),
    readEndpoint(`${cometRpcUrl}/status`, 'cometRpcUrl', { method: 'GET' }, options),
    readEndpoint(
      `${restUrl}/cosmos/base/tendermint/v1beta1/node_info`,
      'restUrl',
      { method: 'GET' },
      options
    ),
  ]);
  if (
    !rpc ||
    typeof rpc !== 'object' ||
    Array.isArray(rpc) ||
    rpc.jsonrpc !== '2.0' ||
    rpc.id !== 1 ||
    'error' in rpc ||
    typeof rpc.result !== 'string' ||
    !/^0x[0-9a-fA-F]{1,64}$/.test(rpc.result)
  ) {
    throw new SuperfastNetworkError(
      'EVM RPC 未返回有效的 eth_chainId',
      'rpcUrl'
    );
  }
  if (BigInt(rpc.result) !== BigInt(evmChainId)) {
    throw new SuperfastNetworkError(
      'EVM RPC 的链 ID 与 Cosmos Chain ID 末段不一致',
      'rpcUrl'
    );
  }
  if (cosmos?.default_node_info?.network !== input.cosmosChainId) {
    throw new SuperfastNetworkError(
      'Cosmos REST 的 network 与填写的 Cosmos Chain ID 不一致',
      'restUrl'
    );
  }
  if (comet?.result?.node_info?.network !== input.cosmosChainId || comet?.error) {
    throw new SuperfastNetworkError('CometBFT RPC 的 network 与 Cosmos Chain ID 不一致', 'cometRpcUrl');
  }
  if (options.signal?.aborted)
    throw new SuperfastNetworkError('已取消网络校验');
  return {
    id: evmChainId,
    name: `superfast (${input.cosmosChainId})`,
    nativeTokenSymbol: 'SFAST',
    rpcUrl,
    superfast: { cosmosChainId: input.cosmosChainId, restUrl, cometRpcUrl },
  };
}

export async function assertSuperfastChain(chain: TestnetChainBase) {
  if (!chain.superfast) return;
  const result = await verifySuperfastNetwork({ ...chain.superfast, rpcUrl: chain.rpcUrl });
  if (result.id !== chain.id || chain.nativeTokenSymbol !== 'SFAST') {
    throw new SuperfastNetworkError('superfast 网络元数据不一致，请重新添加网络');
  }
}
