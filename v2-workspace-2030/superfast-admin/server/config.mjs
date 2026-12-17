import { readFile, realpath } from "node:fs/promises";
import { resolve, isAbsolute, basename } from "node:path";

export function validateNodes(config) {
  if (!config || !Array.isArray(config.nodes) || config.nodes.length > 32)
    throw new Error("nodes 必须是最多 32 项的数组");
  const ids = new Set();
  return config.nodes.map((node) => {
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(node.id) || ids.has(node.id))
      throw new Error("节点 ID 无效或重复");
    ids.add(node.id);
    if (
      typeof node.name !== "string" ||
      !node.name.trim() ||
      node.name.length > 100
    )
      throw new Error("节点名称无效");
    const url = new URL(node.rpc);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("管理服务只接受本机 RPC，且不能包含凭据");
    for (const key of [
      "logsDirectory",
      "pairingImage",
      "executable",
      "configPath",
      "dataDirectory",
    ]) {
      if (
        node[key] !== undefined &&
        (typeof node[key] !== "string" || !isAbsolute(node[key]))
      )
        throw new Error(`${key} 必须是绝对路径`);
    }
    if (Boolean(node.executable) !== Boolean(node.configPath))
      throw new Error("启动程序和配置文件必须同时指定");
    return Object.freeze({
      id: node.id,
      name: node.name.trim(),
      rpc: url.href,
      logsDirectory: node.logsDirectory,
      pairingImage: node.pairingImage,
      executable: node.executable,
      configPath: node.configPath,
      dataDirectory: node.dataDirectory,
      chainID: typeof node.chainID === "string" ? node.chainID : undefined,
    });
  });
}

export async function loadNodes(path) {
  try {
    const raw = await readFile(path);
    if (raw.length > 64 * 1024) throw new Error("节点清单过大");
    return validateNodes(JSON.parse(raw));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

export async function regularFileInDirectory(directory, name) {
  if (name !== basename(name) || name.includes("/") || name.includes("\\"))
    throw new Error("不读取目录外文件");
  const root = await realpath(directory);
  const path = await realpath(resolve(root, name));
  if (path !== resolve(root, name))
    throw new Error("不读取目录外文件或符号链接");
  return path;
}
