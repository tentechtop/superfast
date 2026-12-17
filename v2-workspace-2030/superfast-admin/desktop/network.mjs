import { readFile, stat } from "node:fs/promises";
import { parse } from "lossless-json";

// Only a public manifest is distributed. Runtime authority/identity validation
// remains in the core; these checks prevent packaging private node configs.
export function publicNetwork(raw) {
  if (Buffer.byteLength(raw) > 1 << 20)
    throw new Error("公开网络清单不能超过 1 MiB");
  const value = parse(raw);
  function inspect(item, depth = 0) {
    if (depth > 32) throw new Error("网络清单嵌套过深");
    if (!item || typeof item !== "object") return;
    for (const [key, child] of Object.entries(item)) {
      if (
        /^(seed|.*_seed|.*_private_key|private_key|privatekey|mnemonic|password|secret|.*_secret|.*_token)$/i.test(
          key,
        )
      )
        throw new Error("安装包只能包含公开网络信息，不能包含密钥或凭据");
      inspect(child, depth + 1);
    }
  }
  inspect(value);
  if (
    value?.ready !== true ||
    String(value.network_parameters?.version) !== "2" ||
    value.network_parameters?.consensus_protocol !== "hotstuff2_v1" ||
    typeof value.chain_id !== "string" ||
    !value.chain_id ||
    typeof value.chain_identity_hash !== "string" ||
    !value.chain_identity_hash ||
    !Array.isArray(value.bootstrap_peers) ||
    !value.bootstrap_peers.length
  )
    throw new Error("需要包含引导节点的 HotStuff-2 公开网络清单");
  return { available: true, chainID: value.chain_id };
}

export async function bundledNetwork(path) {
  try {
    const info = await stat(path);
    if (!info.isFile() || info.size > 1 << 20)
      throw new Error("安装包的公开网络清单无效");
    const raw = await readFile(path, "utf8");
    // A build without an assigned network is explicit and never reuses a
    // previous build's manifest or fabricates a running network.
    if (raw.trim() === '{"ready":false}') return { available: false };
    return publicNetwork(raw);
  } catch (error) {
    if (error.code === "ENOENT") return { available: false };
    throw error;
  }
}

export class NodeLauncher {
  constructor(store, processes, networkPath) {
    this.store = store;
    this.processes = processes;
    this.networkPath = networkPath;
    this.pending = undefined;
  }
  network() {
    return bundledNetwork(this.networkPath);
  }
  run() {
    if (this.pending) return this.pending;
    this.pending = this.runOnce().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }
  async runOnce() {
    let node = this.store.nodes[0];
    if (!node) {
      if (!(await this.network()).available)
        throw new Error("网络尚未开放，配置完成后即可运行节点。");
      const created = await this.store.import(this.networkPath);
      node = this.store.nodes.find((entry) => entry.id === created.id);
      if (!node) throw new Error("节点配置尚未准备完成，请重试");
    }
    if (!this.processes.status(node).owned) await this.processes.start(node);
    return { id: node.id, chainID: node.chainID };
  }
}
