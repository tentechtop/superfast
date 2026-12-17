const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const QUANTITY = /^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/;
const MAX_RESPONSE_BYTES = 65536;

export function quantity(value, label = 'RPC 数值') {
  if (typeof value !== 'string' || !QUANTITY.test(value) || value.length > 66) {
    throw new Error(label + ' 格式不正确。');
  }
  return BigInt(value);
}

export function formatUnits18(value) {
  const amount = typeof value === 'bigint' ? value : BigInt(value);
  if (amount < 0n) throw new Error('余额不能为负。');
  const digits = amount.toString().padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/, '');
  return digits.slice(0, -18) + (fraction ? '.' + fraction : '');
}

export function validateNetworkInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['rpcUrl', 'expectedChainId', 'address'].includes(key))) {
    throw new Error('网络参数不正确。');
  }
  if (typeof input.rpcUrl !== 'string' || input.rpcUrl.length > 2048) throw new Error('RPC 地址不正确。');
  let url;
  try { url = new URL(input.rpcUrl); } catch { throw new Error('RPC 地址不正确。'); }
  if (url.username || url.password || url.hash || url.search) throw new Error('RPC 地址不能含凭据、查询参数或片段。');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('RPC 必须使用 HTTPS；本机回环地址可使用 HTTP。');
  }
  const expected = input.expectedChainId;
  if (typeof expected !== 'string' || expected.length > 78 ||
      !/^(?:[1-9][0-9]*|0x[1-9a-fA-F][0-9a-fA-F]*)$/.test(expected)) {
    throw new Error('请输入正整数 Chain ID，支持十进制或十六进制。');
  }
  const chainId = BigInt(expected);
  if (chainId > (1n << 256n) - 1n) throw new Error('Chain ID 超出范围。');
  if (input.address !== undefined && input.address !== '' &&
      (typeof input.address !== 'string' || !ADDRESS.test(input.address))) {
    throw new Error('请输入完整的 0x 开头 EVM 地址。');
  }
  return { rpcUrl: url.href, chainId, address: input.address || null };
}

async function readBoundedJson(response) {
  if (!response.ok) throw new Error('RPC HTTP 请求失败：' + response.status);
  if (Number(response.headers.get('content-length') || 0) > MAX_RESPONSE_BYTES) {
    throw new Error('RPC 响应超过限制。');
  }
  if (!response.body) throw new Error('RPC 返回空响应。');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error('RPC 响应超过限制。');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('RPC 返回无效 JSON。'); }
}

export async function rpc(rpcUrl, method, params, id, fetchFn) {
  let response;
  try {
    response = await fetchFn(rpcUrl, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(5000),
    });
  } catch { throw new Error('RPC 连接失败或超时。'); }
  const data = await readBoundedJson(response);
  if (!data || data.jsonrpc !== '2.0' || data.id !== id || data.error ||
      !Object.hasOwn(data, 'result')) throw new Error('RPC 返回错误或响应 ID 不匹配。');
  return data.result;
}

export async function inspectNetwork(input, fetchFn = fetch) {
  const { rpcUrl, chainId, address } = validateNetworkInput(input);
  const actual = quantity(await rpc(rpcUrl, 'eth_chainId', [], 1, fetchFn), 'Chain ID');
  if (actual !== chainId) throw new Error('RPC Chain ID 与填写的预期值不匹配，已停止查询。');
  const blockNumber = quantity(await rpc(rpcUrl, 'eth_blockNumber', [], 2, fetchFn), '区块高度');
  let balanceRaw = null;
  if (address) balanceRaw = quantity(await rpc(rpcUrl, 'eth_getBalance', [address, 'latest'], 3, fetchFn), '余额').toString();
  return {
    chainId: actual.toString(), chainIdHex: '0x' + actual.toString(16),
    blockNumber: blockNumber.toString(),
    address, balanceRaw, balanceSfast: balanceRaw === null ? null : formatUnits18(balanceRaw),
    decimals: 18,
    // RPC identification does not establish the identity or economic policy of a public chain.
    networkVerifiedAsSuperfast: false,
  };
}

