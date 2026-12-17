/** Public network identity only. Wallet keys remain in the local encrypted keyring. */
export interface SuperfastProfile {
  chainId: string;
  cosmosChainId: string;
  rpcUrl: string;
  cosmosRestUrl: string;
  cometRpcUrl: string;
}

export const SFAST_DECIMALS = 18;

export function isSuperfastNetwork(name?: string, symbol?: string): boolean {
  return (
    symbol?.toUpperCase() === 'SFAST' || /^superfast(?:\b|-)/iu.test(name ?? '')
  );
}

export function normalizeChainId(value: string): `0x${string}` {
  if (!/^(?:[1-9]\d{0,14}|0x[1-9a-f][0-9a-f]*)$/iu.test(value)) {
    throw new Error(
      'Chain ID must be a positive integer of at most 15 decimal digits.',
    );
  }
  const id = BigInt(value);
  if (id > BigInt('999999999999999')) {
    throw new Error('Chain ID exceeds the superfast limit.');
  }
  return `0x${id.toString(16)}`;
}

export function normalizeEndpoint(value: string): string {
  const url = new URL(value);
  if (
    value.length > 2048 ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Node URLs cannot contain credentials, query parameters or fragments.',
    );
  }
  // Matches the Android network-security-config; public nodes require HTTPS.
  const loopback = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(
    url.hostname,
  );
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('Use HTTPS, or an explicit local development endpoint.');
  }
  return url.toString().replace(/\/$/u, '');
}

export function validateProfile(profile: SuperfastProfile): SuperfastProfile {
  const chainId = normalizeChainId(profile.chainId);
  const match = /^superfast-(?:(?:local|testnet)-)?([1-9]\d{0,14})$/u.exec(
    profile.cosmosChainId,
  );
  if (!match || BigInt(match[1]) !== BigInt(chainId)) {
    throw new Error('Cosmos Chain ID must end in the matching EVM Chain ID.');
  }
  return {
    chainId,
    cosmosChainId: profile.cosmosChainId,
    rpcUrl: normalizeEndpoint(profile.rpcUrl),
    cosmosRestUrl: normalizeEndpoint(profile.cosmosRestUrl),
    cometRpcUrl: normalizeEndpoint(profile.cometRpcUrl),
  };
}

/** USB reverse and emulator host aliases can be reachable without Internet. */
export function isLocalForwardedProfile(input: SuperfastProfile): boolean {
  const profile = validateProfile(input);
  const localHosts = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'];
  return [profile.rpcUrl, profile.cosmosRestUrl, profile.cometRpcUrl].every(
    (endpoint) => localHosts.includes(new URL(endpoint).hostname),
  );
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Reject malformed persisted metadata; never interpret it as authorization. */
export function decodeProfile(value: unknown): SuperfastProfile {
  const obj = record(value);
  const fields = [
    'chainId',
    'cosmosChainId',
    'rpcUrl',
    'cosmosRestUrl',
    'cometRpcUrl',
  ] as const;
  if (
    Object.keys(obj).length !== fields.length ||
    fields.some((key) => typeof obj[key] !== 'string')
  ) {
    throw new Error('Malformed superfast network metadata.');
  }
  return validateProfile(obj as unknown as SuperfastProfile);
}

async function readJson(url: string, body?: object): Promise<unknown> {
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
      throw new Error('Node request failed or redirected.');
    }
    if (Number(response.headers.get('content-length')) > 1024 * 1024) {
      throw new Error('Node response exceeds the size limit.');
    }
    const text = await response.text();
    if (text.length > 1024 * 1024)
      throw new Error('Node response exceeds the size limit.');
    return JSON.parse(text) as unknown;
  } finally {
    clearTimeout(timeout);
  }
}

/** No cached success: every save, signing and publish check reads fresh identities. */
export async function verifySuperfastNetwork(
  input: SuperfastProfile,
): Promise<void> {
  const profile = validateProfile(input);
  const [evmValue, restValue, cometValue] = await Promise.all([
    readJson(profile.rpcUrl, {
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_chainId',
      params: [],
    }),
    readJson(
      `${profile.cosmosRestUrl}/cosmos/base/tendermint/v1beta1/node_info`,
    ),
    readJson(`${profile.cometRpcUrl}/status`),
  ]);
  const evm = record(evmValue);
  if (
    evm.jsonrpc !== '2.0' ||
    evm.id !== 1 ||
    'error' in evm ||
    typeof evm.result !== 'string' ||
    !/^0x(?:0|[1-9a-f][0-9a-f]*)$/iu.test(evm.result) ||
    BigInt(evm.result) !== BigInt(profile.chainId) ||
    record(record(restValue).default_node_info).network !==
      profile.cosmosChainId ||
    record(record(record(cometValue).result).node_info).network !==
      profile.cosmosChainId
  ) {
    throw new Error(
      'EVM, Cosmos REST and CometBFT network identities do not match.',
    );
  }
}

export function parseSfast(value: string): bigint {
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/u.test(value) || value.length > 100) {
    throw new Error(
      'SFAST requires a decimal string with at most 18 decimal places.',
    );
  }
  const [whole, fraction = ''] = value.split('.');
  const raw = BigInt(whole + fraction.padEnd(SFAST_DECIMALS, '0'));
  if (raw >= BigInt(1) << BigInt(256))
    throw new Error('Amount exceeds uint256.');
  return raw;
}

export function formatSfast(raw: bigint): string {
  if (raw < BigInt(0) || raw >= BigInt(1) << BigInt(256))
    throw new Error('Amount exceeds uint256.');
  const digits = raw.toString().padStart(SFAST_DECIMALS + 1, '0');
  const fraction = digits.slice(-SFAST_DECIMALS).replace(/0+$/u, '');
  return `${digits.slice(0, -SFAST_DECIMALS)}${fraction ? `.${fraction}` : ''}`;
}
