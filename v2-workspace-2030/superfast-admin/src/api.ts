import { parse, stringify } from "lossless-json";

export type Data = Record<string, unknown>;
export interface NodeEntry {
  id: string;
  name: string;
  rpc: string;
  chainID?: string;
  dataDirectory?: string;
  logsConfigured: boolean;
  pairingConfigured: boolean;
  process: {
    configurable: boolean;
    owned: boolean;
    state: string;
    pid?: number;
    error?: string;
  };
}
let token = "";
let requestID = 0;
export function authorize(value: string) {
  token = value;
}
export function readSession() {
  if (token) return true;
  const value = location.hash.slice(1);
  history.replaceState(null, "", location.pathname + location.search);
  if (/^[a-f0-9]{64}$/.test(value)) {
    authorize(value);
    return true;
  }
  return false;
}
export function parseExact(text: string): unknown {
  return parse(text, undefined, {
    parseNumber: (value) => {
      const number = Number(value);
      if (/^-?\d+$/.test(value) && !Number.isSafeInteger(number))
        return BigInt(value);
      if (!Number.isFinite(number)) throw new Error("数值超出可显示范围");
      return number;
    },
  });
}
export const record = (value: unknown): Data =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Data)
    : {};
export const list = (value: unknown): Data[] =>
  Array.isArray(value) ? value.map(record) : [];
export const text = (value: unknown, fallback = "—") =>
  value === undefined || value === null || value === ""
    ? fallback
    : String(value);
export const pretty = (value: unknown) =>
  JSON.stringify(
    value,
    (_, item: unknown) => (typeof item === "bigint" ? item.toString() : item),
    2,
  );
export function sfast(value: unknown) {
  try {
    const amount = BigInt(String(value));
    const fraction = (amount % 1_000_000_000n)
      .toString()
      .padStart(9, "0")
      .replace(/0+$/, "");
    return (
      (amount / 1_000_000_000n).toLocaleString("en-US") +
      (fraction ? "." + fraction : "")
    );
  } catch {
    return "—";
  }
}
export async function api(
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
  });
  const raw = await response.text();
  const value = parseExact(raw);
  if (!response.ok)
    throw new Error(text(record(value).error, `HTTP ${response.status}`));
  return value;
}
export async function rpc(
  node: string,
  method: string,
  params: unknown[] = [],
  signal?: AbortSignal,
): Promise<unknown> {
  const id = ++requestID;
  const value = record(
    await api(`/api/nodes/${encodeURIComponent(node)}/rpc`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  if (value.jsonrpc !== "2.0" || value.id !== id)
    throw new Error("响应 ID 不匹配");
  if (value.error) throw new Error(text(record(value.error).message));
  if (!("result" in value)) throw new Error("响应缺少 result");
  return value.result;
}
