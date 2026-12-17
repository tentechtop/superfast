import { parse } from "lossless-json";
import { randomUUID } from "node:crypto";
export async function walletRPC(node, method, params = []) {
  const id = randomUUID();
  const response = await fetch(node.rpc, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal: AbortSignal.timeout(5000),
  });
  const reader = response.body.getReader(),
    chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 << 20) throw new Error("节点响应超限");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const value = parse(Buffer.concat(chunks).toString("utf8"));
  if (
    !response.ok ||
    value.jsonrpc !== "2.0" ||
    value.id !== id ||
    "result" in value === "error" in value
  )
    throw new Error("节点响应无效");
  if (value.error)
    throw new Error(
      [
        String(value.error.message || "节点请求失败"),
        typeof value.error.data === "string"
          ? value.error.data.slice(0, 2048)
          : "",
      ]
        .filter(Boolean)
        .join(": "),
    );
  return value.result;
}
