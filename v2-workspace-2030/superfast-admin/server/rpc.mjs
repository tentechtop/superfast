export const methods = new Set([
  "getNodeStatus",
  "getHealth",
  "getConsensusStatus",
  "getMetrics",
  "getPeerNetwork",
  "getValidatorSet",
  "getLatestBlockhash",
  "getBlock",
  "getTransaction",
  "getLocalValidatorIdentity",
  "getValidatorPairing",
  "completeValidatorPairing",
]);
const limit = 16 << 20;

export async function forwardRPC(node, request, signal, rawBody) {
  if (
    !request ||
    request.jsonrpc !== "2.0" ||
    !Number.isSafeInteger(request.id) ||
    !methods.has(request.method) ||
    !Array.isArray(request.params)
  )
    throw new Error("只接受面板声明的 RPC 方法");
  if (request.method === "completeValidatorPairing") {
    const allowed = new Set([
      "token",
      "staker_address",
      "validator_address",
      "consensus_address",
      "bls_public_key",
      "node_peer_id",
      "stake_lamports",
      "signature",
      "bootstrap_staker_signature",
    ]);
    const value = request.params[0];
    if (
      request.params.length !== 1 ||
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.has(key))
    )
      throw new Error("只接受协议声明的签名响应字段");
  }
  const response = await fetch(node.rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawBody ?? JSON.stringify(request),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error(`节点 HTTP ${response.status}`);
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("节点响应超过 16 MiB");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const body = Buffer.concat(chunks).toString("utf8");
  const envelope = JSON.parse(body);
  if (
    envelope.jsonrpc !== "2.0" ||
    envelope.id !== request.id ||
    "result" in envelope === "error" in envelope
  )
    throw new Error("节点 RPC 响应 ID 或封装不匹配");
  // Forward original bytes: parsing for validation must not round uint64 values.
  return { body, trace: response.headers.get("x-request-id") };
}
