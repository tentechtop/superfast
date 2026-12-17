import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { basename, dirname, isAbsolute, join } from "node:path";
import { chainAt } from "./node.mjs";

export const networkFormat = "superfast-cosmos-network/v1";
const FundNamesForBundle = ["community", "airdrop", "ecosystem", "network", "team", "founder", "operations", "liquidity"];
// Fetch bad-port list >= 1024, matching the pinned Node runtime. Keep generated
// browser-facing endpoints usable by wallets too; existing ports are preserved.
const browserBlockedPorts = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666,
  6667, 6668, 6669, 6679, 6697, 10080,
]);
export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");
export function validName(value) {
  if (
    typeof value !== "string" ||
    !/^[\p{L}\p{N} _-]{1,40}$/u.test(value.trim())
  )
    throw new Error("名称请使用 1–40 个文字、数字、空格或短横线。");
  return value.trim();
}
export async function findNodeDirectories(selected) {
  if (typeof selected !== "string" || !isAbsolute(selected))
    throw new Error("请选择本机文件夹。");
  const info = await stat(selected).catch(() => undefined);
  if (!info?.isDirectory()) throw new Error("这个文件夹已不存在，请重新选择。");
  async function inspect(home) {
    const genesis = await stat(join(home, "config/genesis.json")).catch(
      () => undefined,
    );
    if (!genesis?.isFile()) return undefined;
    return { home, chain: await chainAt(home) };
  }
  const direct = await inspect(selected);
  if (direct) return [direct];
  if (["config", "data"].includes(basename(selected).toLowerCase())) {
    const parent = await inspect(dirname(selected));
    if (parent) return [parent];
  }
  const children = (await readdir(selected, { withFileTypes: true })).filter(
    (entry) => entry.isDirectory() && !entry.isSymbolicLink(),
  );
  const found = [];
  for (const child of children.slice(0, 64)) {
    const node = await inspect(join(selected, child.name)).catch(
      () => undefined,
    );
    if (node) found.push(node);
  }
  return found;
}
export async function allocatePorts(reserved = new Set()) {
  const ports = {};
  for (const name of ["comet", "p2p", "grpc", "evm"]) {
    for (;;) {
      const server = createServer();
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const port = server.address().port;
      await new Promise((resolve) => server.close(resolve));
      if (
        !reserved.has(port) &&
        port >= 1024 &&
        !browserBlockedPorts.has(port)
      ) {
        reserved.add(port);
        ports[name] = port;
        break;
      }
    }
  }
  return ports;
}
export function cli(executable, home, args, password = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...args, "--home", home], {
      windowsHide: true,
      shell: false,
      stdio: "pipe",
    });
    let output = "",
      failed = false;
    const timer = setTimeout(() => {
      failed = true;
      child.kill();
    }, 60_000);
    child.stdin.on("error", () => {});
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (output.length < 1_000_000) output += chunk;
    });
    // CLI diagnostics may include keyring details. Never forward them to the UI or logs.
    child.stderr.resume();
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("节点程序无法启动，请检查安装文件。"));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 || failed)
        reject(
          new Error(
            `节点初始化步骤 ${args[0]} 未完成，请检查磁盘空间、目录权限及输入内容。`,
          ),
        );
      else resolve(output.trim());
    });
    child.stdin.end(password ? `${password}\n${password}\n${password}\n` : "");
  });
}
export function peersOf(nodes, except) {
  return nodes
    .filter((n) => n.id !== except)
    .map((n) => `${n.peerId}@127.0.0.1:${n.ports.p2p}`)
    .join(",");
}
export async function configurePeers(home, peers) {
  const file = join(home, "config/config.toml");
  const config = await readFile(file, "utf8");
  if (!/^persistent_peers = .*$/m.test(config))
    throw new Error("节点配置缺少网络连接设置。");
  await writeFile(
    file,
    config.replace(/^persistent_peers = .*$/m, `persistent_peers = "${peers}"`),
  );
}
export function validateBundle(value) {
  if (
    !value ||
    value.format !== networkFormat ||
    typeof value.genesis !== "string" ||
    value.genesis.length > 8_000_000
  )
    throw new Error("请选择由创世组网模式导出的网络配置文件。");
  if (sha256(value.genesis) !== value.genesisSHA256)
    throw new Error("网络配置的创世文件校验不一致。");
  const genesis = JSON.parse(value.genesis);
  if (
    !/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/.test(value.chainId) ||
    genesis.chain_id !== value.chainId
  )
    throw new Error("网络配置的链 ID 无效。");
  if (
    !Array.isArray(value.peers) ||
    value.peers.length < 1 ||
    value.peers.length > 32 ||
    value.peers.some(
      (p) =>
        typeof p !== "string" ||
        !/^[a-f0-9]{40}@127\.0\.0\.1:([1-9]\d{0,4})$/.test(p) ||
        Number(p.split(":").at(-1)) > 65535,
    ) ||
    new Set(value.peers).size !== value.peers.length
  )
    throw new Error("当前面板支持本机组网，请使用包含本机连接地址的网络配置。");
  let plannedRecipients, plannedGovernance;
  if (value.plannedRecipients !== undefined) {
    if (!value.plannedRecipients || typeof value.plannedRecipients !== "object" || Array.isArray(value.plannedRecipients) ||
        Object.keys(value.plannedRecipients).some((key) => !FundNamesForBundle.includes(key)) ||
        Object.values(value.plannedRecipients).some((address) => typeof address !== "string" || address.length > 160))
      throw new Error("网络计划中的默认收款账户无效。");
    plannedRecipients = { ...value.plannedRecipients };
  }
  if (value.plannedGovernance !== undefined) {
    const p = value.plannedGovernance;
    if (!p || !Array.isArray(p.members) || p.members.length < 2 || p.members.length > 16 ||
        p.members.some((address) => typeof address !== "string" || address.length > 160) ||
        !Number.isInteger(p.threshold) || p.threshold < 2 || p.threshold > 11 ||
        !p.periods || !Number.isInteger(p.periods.voting_blocks) || !Number.isInteger(p.periods.waiting_blocks))
      throw new Error("网络计划中的治理成员或期限无效。");
    plannedGovernance = { members: [...p.members], threshold: p.threshold, periods: { ...p.periods } };
  }
  return {
    format: networkFormat,
    name: validName(value.name),
    chainId: value.chainId,
    genesis: value.genesis,
    genesisSHA256: value.genesisSHA256,
    peers: value.peers,
    ...(plannedRecipients ? { plannedRecipients } : {}),
    ...(plannedGovernance ? { plannedGovernance } : {}),
  };
}
async function createRoot(parent, prefix) {
  if (!isAbsolute(parent) || !(await stat(parent)).isDirectory())
    throw new Error("保存位置不可用，请重新选择。");
  return mkdtemp(join(parent, prefix));
}
export async function createGenesisNetwork({
  executable,
  parent,
  name,
  count,
  stake,
  password,
  reserved = new Set(),
  progress = () => {},
}) {
  name = validName(name);
  if (!Number.isInteger(count) || count < 4 || count > 8)
    throw new Error("创世网络需要 4–8 个独立验证者。");
  if (typeof stake !== "string" || !/^[1-9]\d{0,7}$/.test(stake))
    throw new Error("每个验证者的初始质押需为 1–99999999 SFAST 的整数。");
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128 ||
    /[\r\n\0]/.test(password)
  )
    throw new Error("密钥保护密码需为 12–128 个字符，不能包含换行。");
  if (Buffer.byteLength(password, "utf8") > 72)
    throw new Error("密钥保护密码过长，请缩短后重试。");
  const groupId = randomUUID(),
    chainId = "superfast-local-" + Date.now();
  const root = await createRoot(parent, "superfast-network-");
  const nodes = [];
  const run = (home, args, withPassword = false) =>
    cli(executable, home, args, withPassword ? password : "");
  try {
    for (let i = 0; i < count; i++) {
      progress(`正在创建验证者 ${i + 1} / ${count}`);
      const home = join(root, `validator-${i + 1}`);
      const node = {
        id: randomUUID(),
        name: `${name} · 验证者 ${i + 1}`,
        home,
        ports: await allocatePorts(reserved),
        groupId,
        role: "validator",
        chainId,
      };
      await run(home, [
        "init",
        `validator-${i + 1}`,
        "--chain-id",
        chainId,
        "--fixed-economy",
      ]);
      node.peerId = await run(home, ["comet", "show-node-id"]);
      if (!/^[a-f0-9]{40}$/.test(node.peerId))
        throw new Error("节点返回了无效的公开连接标识。");
      await run(
        home,
        [
          "keys",
          "add",
          "validator",
          "--algo",
          "eth_secp256k1",
          "--no-backup",
          "--keyring-backend",
          "file",
        ],
        true,
      );
      node.account = await run(
        home,
        ["keys", "show", "validator", "--address", "--keyring-backend", "file"],
        true,
      );
      if (!/^superfast1[0-9a-z]{38}$/.test(node.account))
        throw new Error("验证者公开地址无效。");
      nodes.push(node);
    }
    progress("正在按固定经济规则分配初始质押");
    const first = nodes[0],
      genesisPath = join(first.home, "config/genesis.json");
    const amount = (BigInt(stake) * 10n ** 18n).toString();
    for (const node of nodes)
      await run(first.home, [
        "genesis",
        "fund-validator",
        node.account,
        amount,
      ]);
    for (const node of nodes.slice(1))
      await copyFile(genesisPath, join(node.home, "config/genesis.json"));
    for (const [index, node] of nodes.entries()) {
      progress(`正在签署创世登记 ${index + 1} / ${count}`);
      await run(
        node.home,
        [
          "genesis",
          "gentx",
          "validator",
          amount + "asfast",
          "--chain-id",
          chainId,
          "--keyring-backend",
          "file",
        ],
        true,
      );
      if (node !== first)
        for (const file of await readdir(join(node.home, "config/gentx")))
          await copyFile(
            join(node.home, "config/gentx", file),
            join(first.home, "config/gentx", file),
          );
    }
    progress("正在校验并统一创世文件");
    await run(first.home, ["genesis", "collect-gentxs"]);
    await run(first.home, ["genesis", "validate-genesis"]);
    for (const node of nodes.slice(1))
      await copyFile(genesisPath, join(node.home, "config/genesis.json"));
    for (const node of nodes)
      await configurePeers(node.home, peersOf(nodes, node.id));
    const genesis = await readFile(genesisPath, "utf8");
    const bundle = validateBundle({
      format: networkFormat,
      name,
      chainId,
      genesis,
      genesisSHA256: sha256(genesis),
      peers: peersOf(nodes).split(","),
    });
    const bundlePath = join(root, "superfast-network.json");
    await writeFile(bundlePath, JSON.stringify(bundle, null, 2) + "\n", {
      flag: "wx",
    });
    const network = {
      id: groupId,
      name,
      chainId,
      home: root,
      bundlePath,
      genesisSHA256: bundle.genesisSHA256,
      validatorCount: count,
      stake,
      created: true,
    };
    await writeFile(
      join(root, "panel-network.json"),
      JSON.stringify({ network, nodes }, null, 2) + "\n",
      { flag: "wx" },
    );
    return { network, nodes };
  } catch (error) {
    throw new Error(
      `${error.message} 已生成的文件保留在 ${root}，原有节点未改动。`,
    );
  } finally {
    password = "";
  }
}
export async function createOrdinaryNodes({
  executable,
  parent,
  name,
  count,
  network,
  bundle,
  reserved = new Set(),
  progress = () => {},
}) {
  name = validName(name);
  if (!Number.isInteger(count) || count < 1 || count > 8)
    throw new Error("一次可创建 1–8 个普通节点。");
  bundle = validateBundle(bundle);
  const root = await createRoot(parent, "superfast-nodes-");
  const nodes = [];
  try {
    for (let i = 0; i < count; i++) {
      progress(`正在创建普通节点 ${i + 1} / ${count}`);
      const home = join(root, `node-${i + 1}`);
      await cli(executable, home, [
        "init",
        `node-${i + 1}`,
        "--chain-id",
        bundle.chainId,
        "--fixed-economy",
      ]);
      await writeFile(join(home, "config/genesis.json"), bundle.genesis);
      await cli(executable, home, ["genesis", "validate-genesis"]);
      await configurePeers(home, bundle.peers.join(","));
      const peerId = await cli(executable, home, ["comet", "show-node-id"]);
      nodes.push({
        id: randomUUID(),
        name: count === 1 ? name : `${name} ${i + 1}`,
        home,
        ports: await allocatePorts(reserved),
        peerId,
        groupId: network.id,
        role: "full",
        chainId: bundle.chainId,
      });
    }
    await writeFile(
      join(root, "panel-nodes.json"),
      JSON.stringify({ nodes }, null, 2) + "\n",
      { flag: "wx" },
    );
    return nodes;
  } catch (error) {
    throw new Error(`${error.message} 已生成的文件保留在 ${root}。`);
  }
}
