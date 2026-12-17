import { readFile, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { chainAt, defaultPorts, validatePorts } from "./node.mjs";

async function publicFile(file) {
  const info = await stat(file).catch((error) => {
    if (error.code === "ENOENT") return undefined;
    throw new Error("无法读取节点公开配置，请检查目录权限。");
  });
  if (!info) return undefined;
  if (!info.isFile() || info.size > 1048576)
    throw new Error("节点公开配置文件过大或格式无效。");
  return readFile(file, "utf8");
}

// Read only the exact public endpoint fields. No TOML evaluation or key files.
function endpoint(text, section, key, fallback) {
  if (text === undefined) return fallback;
  let current = "",
    value;
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\s*\[([^\]]+)\]\s*(?:#.*)?$/);
    if (header) current = header[1];
    if (current !== section || !new RegExp(`^\\s*${key}\\s*=`).test(line))
      continue;
    if (value !== undefined)
      throw new Error(`${section}.${key} 重复，请检查节点配置。`);
    const match = line.match(
      /^\s*[\w.-]+\s*=\s*["']((?:tcp:\/\/)?(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::\]):\d+)["']\s*(?:#.*)?$/,
    );
    if (!match) throw new Error(`${section}.${key} 不是可识别的本机监听地址。`);
    value = Number(match[1].slice(match[1].lastIndexOf(":") + 1));
  }
  return value ?? fallback;
}

export async function inspectExistingNode(home) {
  const chainId = await chainAt(home);
  // Earlier panel releases passed endpoints on the command line; their public
  // manifests preserve those values even when config.toml still has defaults.
  for (const name of ["panel-network.json", "panel-nodes.json"]) {
    const raw = await publicFile(join(dirname(home), name));
    if (!raw) continue;
    let records;
    try {
      const value = JSON.parse(raw);
      records = Array.isArray(value) ? value : value.nodes;
      if (!Array.isArray(records)) throw new Error();
    } catch {
      throw new Error(`${name} 格式无效，请检查节点公开记录。`);
    }
    const record = records.find(
      (n) =>
        n?.chainId === chainId &&
        typeof n.home === "string" &&
        basename(n.home).toLowerCase() === basename(home).toLowerCase(),
    );
    if (record)
      return {
        chainId,
        ports: validatePorts(record.ports),
        peerId: /^[a-f0-9]{40}$/i.test(record.peerId || "")
          ? record.peerId
          : undefined,
        portSource: "原面板公开记录",
        originalGroupId: record.groupId,
        originalRole: record.role,
      };
  }
  const config = await publicFile(join(home, "config/config.toml"));
  const app = await publicFile(join(home, "config/app.toml"));
  if (!config || !app)
    throw new Error("缺少 config.toml 或 app.toml，请选择完整的节点目录。");
  return {
    chainId,
    ports: validatePorts({
      comet: endpoint(config, "rpc", "laddr", defaultPorts.comet),
      p2p: endpoint(config, "p2p", "laddr", defaultPorts.p2p),
      grpc: endpoint(app, "grpc", "address", defaultPorts.grpc),
      evm: endpoint(app, "json-rpc", "address", defaultPorts.evm),
    }),
    portSource: "节点配置文件",
  };
}
