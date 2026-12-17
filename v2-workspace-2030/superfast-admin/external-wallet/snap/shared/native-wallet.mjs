import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export const TRANSFER_FORMAT = "superfast.native-transfer.v1";
export const MAX_AMOUNT = 18446744073709551615n;
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function exactKeys(value, keys) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).sort().join() !== [...keys].sort().join()
  )
    throw new Error("请求字段无效");
}
export function lamports(value, positive = false) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,19})$/.test(value) ||
    BigInt(value) > MAX_AMOUNT ||
    (positive && value === "0")
  )
    throw new Error("金额必须是 uint64 范围内的精确整数 lamports");
  return BigInt(value);
}
export function parseSFAST(value) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,10})(\.[0-9]{1,9})?$/.test(value)
  )
    throw new Error("金额须为正数，最多 9 位小数");
  const [whole, fraction = ""] = value.split(".");
  const result = (
    BigInt(whole) * 1000000000n +
    BigInt(fraction.padEnd(9, "0"))
  ).toString();
  lamports(result, true);
  return result;
}
export function base58(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let result = "";
  while (n) {
    result = alphabet[Number(n % 58n)] + result;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    result = "1" + result;
  }
  return result;
}
export function decode58(value, length) {
  if (typeof value !== "string" || value.length > 90 || !value)
    throw new Error("地址或哈希无效");
  let n = 0n;
  for (const c of value) {
    const i = alphabet.indexOf(c);
    if (i < 0) throw new Error("地址或哈希无效");
    n = n * 58n + BigInt(i);
  }
  const out = [];
  while (n) {
    out.unshift(Number(n & 255n));
    n >>= 8n;
  }
  for (const c of value) {
    if (c !== "1") break;
    out.unshift(0);
  }
  if (out.length !== length) throw new Error("地址或哈希长度无效");
  return new Uint8Array(out);
}
export function address(value) {
  const bytes = decode58(value, 32);
  if (bytes.every((b) => b === 0)) throw new Error("不能使用系统程序地址");
  return base58(bytes);
}
export function chain(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value))
    throw new Error("网络名称无效");
  return value;
}
export const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};
export function transferMessage(intent) {
  exactKeys(intent, [
    "format",
    "requestID",
    "chainID",
    "chainIdentity",
    "from",
    "to",
    "amountLamports",
    "feeLamports",
    "recentBlockhash",
    "expiresAt",
  ]);
  if (
    intent.format !== TRANSFER_FORMAT ||
    typeof intent.requestID !== "string" ||
    !/^[0-9a-f-]{36}$/.test(intent.requestID) ||
    !Number.isSafeInteger(intent.expiresAt)
  )
    throw new Error("转账意图无效");
  chain(intent.chainID);
  decode58(intent.chainIdentity, 32);
  decode58(intent.recentBlockhash, 32);
  if (
    address(intent.from) !== intent.from ||
    address(intent.to) !== intent.to ||
    intent.from === intent.to
  )
    throw new Error("收发地址无效或相同");
  const amount = lamports(intent.amountLamports, true);
  lamports(intent.feeLamports, true);
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, amount, true);
  return concat(
    new Uint8Array([1, 0, 1, 3]),
    decode58(intent.from, 32),
    decode58(intent.to, 32),
    new Uint8Array(32),
    decode58(intent.recentBlockhash, 32),
    new Uint8Array([1, 2, 2, 0, 1, 12]),
    data,
  );
}
export function validateFresh(intent, now = Date.now()) {
  transferMessage(intent);
  if (intent.expiresAt <= now || intent.expiresAt > now + 120000)
    throw new Error("转账报价已过期，请重新预估");
}
const digest = (value) => bytesToHex(sha256(new TextEncoder().encode(value)));
export function receiveURI({
  chainID,
  chainIdentity,
  publicKey,
  amountLamports,
}) {
  chain(chainID);
  decode58(chainIdentity, 32);
  const raw = address(publicKey);
  const params = new URLSearchParams({
    chain: chainID,
    identity: chainIdentity,
    address: "T" + raw,
  });
  if (amountLamports !== undefined && amountLamports !== "") {
    lamports(amountLamports, true);
    params.set("amount", amountLamports);
  }
  const body = "superfast://receive/v1?" + params.toString();
  return body + "&checksum=" + digest(body);
}
export function parseRecipient(value, network) {
  if (typeof value !== "string" || value.length > 1024)
    throw new Error("收款信息无效");
  if (!value.startsWith("superfast:")) {
    if (value.startsWith("raw:")) return { to: address(value.slice(4)) };
    let raw, display;
    try {
      raw = address(value);
    } catch {}
    if (value.startsWith("T"))
      try {
        display = address(value.slice(1));
      } catch {}
    if (raw && display && raw !== display)
      throw new Error("地址格式有歧义，请使用 raw:原始公钥 或收款二维码");
    if (!raw && !display) throw new Error("收款地址无效");
    return { to: display || raw };
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("收款二维码无效");
  }
  const p = url.searchParams;
  if (
    url.origin !== "null" ||
    url.protocol !== "superfast:" ||
    url.host !== "receive" ||
    url.pathname !== "/v1" ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error("收款二维码版本无效");
  if (
    [...p.keys()].some(
      (k) =>
        !["chain", "identity", "address", "amount", "checksum"].includes(k),
    ) ||
    new Set(p.keys()).size !== [...p.keys()].length
  )
    throw new Error("收款二维码字段无效");
  if (!p.get("address")?.startsWith("T")) throw new Error("收款二维码地址无效");
  const item = {
    chainID: p.get("chain"),
    chainIdentity: p.get("identity"),
    publicKey: p.get("address").slice(1),
    ...(p.has("amount") ? { amountLamports: p.get("amount") } : {}),
  };
  if (receiveURI(item) !== value) throw new Error("收款二维码校验和无效");
  if (
    item.chainID !== network.chainID ||
    item.chainIdentity !== network.chainIdentity
  )
    throw new Error("收款二维码属于其他网络");
  return { to: address(item.publicKey), amountLamports: item.amountLamports };
}
