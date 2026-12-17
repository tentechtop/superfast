import {
  readFile,
  writeFile,
  rename,
  mkdir,
  stat,
  unlink,
} from "node:fs/promises";
import { join, dirname, basename, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parse } from "lossless-json";
import { validateNodes } from "../server/config.mjs";
import { freePort } from "./profiles.mjs";
import { publicNetwork } from "./network.mjs";

const execute = promisify(execFile);
const isID = (id) =>
  typeof id === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
const exact = (input, keys) => {
  if (
    !input ||
    typeof input !== "object" ||
    Object.keys(input).sort().join() !== [...keys].sort().join()
  )
    throw new Error("网络请求字段无效");
};

// All filesystem/executable paths come from the main-process stores, never a
// renderer request. Registry holds public metadata; no passwords/seeds/proofs.
export class GenesisNetworks {
  constructor(store, wallets, processes) {
    this.store = store;
    this.wallets = wallets;
    this.processes = processes;
    this.records = [];
  }
  async load() {
    try {
      const raw = await readFile(
        join(this.store.root, "networks.json"),
        "utf8",
      );
      parse(raw); // reject duplicate keys before using ordinary public numbers
      const value = JSON.parse(raw);
      if (!Array.isArray(value) || value.length > 8)
        throw new Error("invalid registry");
      const ids = new Set();
      for (const r of value) {
        if (
          !isID(r.id) ||
          !isID(r.walletID) ||
          ids.has(r.id) ||
          !["draft", "ready"].includes(r.state) ||
          r.draft?.nodes?.length !== 4 ||
          r.draft?.ownership?.length !== 4
        )
          throw new Error("invalid network record");
        const d = r.draft;
        if (
          !isAbsolute(d.directory) ||
          basename(d.directory) !== r.id ||
          basename(dirname(d.directory)) !== "superfast-created-networks" ||
          d.manifestPath !== join(d.directory, "network.json") ||
          !Array.isArray(r.ports) ||
          r.ports.length !== 8 ||
          new Set(r.ports).size !== 8 ||
          r.ports.some((p) => !Number.isInteger(p) || p < 1024 || p > 65535)
        )
          throw new Error("invalid network paths or ports");
        for (let i = 0; i < 4; i++)
          if (
            d.nodes[i].configPath !==
              join(d.directory, `node${i + 1}`, "node.json") ||
            !d.nodes[i].logsDirectory.startsWith(
              join(d.directory, `node${i + 1}`) +
                (process.platform === "win32" ? "\\" : "/"),
            )
          )
            throw new Error("invalid node paths");
        ids.add(r.id);
        validateNodes({ nodes: this.profiles(r) });
      }
      this.records = value;
    } catch (error) {
      if (error.code !== "ENOENT")
        throw new Error("新网络列表损坏，请保留数据并联系支持");
    }
  }
  profiles(r) {
    return r.draft.nodes.map((node, i) => ({
      ...node,
      id: `${r.id}-${i + 1}`,
      executable: this.store.executable,
      dataDirectory: dirname(node.logsDirectory),
    }));
  }
  get(id) {
    const r = this.records.find((r) => r.id === id);
    if (!r) throw new Error("未知的创建网络记录");
    return r;
  }
  list() {
    return this.records.map((r) => ({
      id: r.id,
      name: r.draft.name,
      state: r.state,
      chainID: r.draft.chainID,
      chainIdentity: r.draft.chainIdentity,
      genesisHash: r.draft.genesisHash,
      genesisStartMillis: r.draft.genesisStartMillis,
      treasuryPublicKey: r.draft.treasuryPublicKey,
      directory: r.draft.directory,
      ownerPublicKey: r.draft.ownership[0].owner_public_key,
      running: this.profiles(r).filter(
        (node) => this.processes.status(node).owned,
      ).length,
      nodeIDs: this.profiles(r).map((node) => node.id),
    }));
  }
  async save() {
    const temp = join(this.store.root, `networks-${randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify(this.records, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(temp, join(this.store.root, "networks.json"));
  }
  async exclusive(action) {
    if (this.store.pending) throw new Error("正在处理节点或网络，请稍候");
    this.store.pending = true;
    try {
      return await action();
    } finally {
      this.store.pending = false;
    }
  }
  async core(args) {
    try {
      const { stdout } = await execute(this.store.executable, args, {
        windowsHide: true,
        timeout: 30000,
        maxBuffer: 262144,
        env: Object.fromEntries(
          Object.entries(process.env).filter(
            ([key]) => !key.startsWith("LOG_"),
          ),
        ),
      });
      return stdout.trim() ? JSON.parse(stdout) : { ok: true };
    } catch (error) {
      throw new Error(
        error.stderr?.trim().slice(0, 600) ||
          "节点核心未完成网络配置，请保留文件并重试",
      );
    }
  }
  async prepare(input) {
    exact(input, ["name", "walletID"]);
    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      [...input.name.trim()].length > 48 ||
      /[\x00-\x1f\x7f]/.test(input.name)
    )
      throw new Error("网络名称须为 1–48 个字符");
    return this.exclusive(async () => {
      if (
        this.records.length >= 8 ||
        this.store.nodes.length +
          this.records.filter((r) => r.state === "draft").length * 4 >
          28
      )
        throw new Error("最多管理 32 个节点或 8 个新网络");
      if (!this.store.ledgerDirectory) throw new Error("请先选择账本保存位置");
      if (!(await stat(this.store.ledgerDirectory)).isDirectory())
        throw new Error("账本目录不可用");
      const wallet = await this.wallets.read(input.walletID);
      const id = randomUUID();
      const parent = join(
        this.store.ledgerDirectory,
        "superfast-created-networks",
      );
      await mkdir(parent, { recursive: true, mode: 0o700 });
      const ports = this.records.flatMap((r) => r.ports);
      ports.push(...this.store.nodes.map((n) => Number(new URL(n.rpc).port)));
      const allocated = [];
      for (let i = 0; i < 8; i++) {
        const port = await freePort([...ports, ...allocated]);
        allocated.push(port);
      }
      const options = join(this.store.root, `genesis-options-${id}.json`);
      let draft;
      try {
        await writeFile(
          options,
          JSON.stringify({
            name: input.name.trim(),
            ownerPublicKey: wallet.publicKey,
            rpcPorts: allocated.slice(0, 4),
            p2pPorts: allocated.slice(4),
          }),
          { flag: "wx", mode: 0o600 },
        );
        draft = await this.core([
          "-create-desktop-network",
          join(parent, id),
          "-genesis-options",
          options,
        ]);
      } finally {
        await unlink(options).catch(() => {});
      }
      const r = {
        id,
        state: "draft",
        walletID: input.walletID,
        ports: allocated,
        draft,
      };
      validateNodes({ nodes: this.profiles(r) });
      this.records.push(r);
      try {
        await this.save();
      } catch (error) {
        this.records.pop();
        throw error;
      }
      return this.list().find((entry) => entry.id === id);
    });
  }
  async complete(input) {
    exact(input, ["id", "password"]);
    return this.exclusive(async () => {
      const r = this.get(input.id);
      if (r.state !== "draft") throw new Error("网络已完成创建");
      const proofs = await this.wallets.signNodeOwnership(
        r.walletID,
        input.password,
        r.draft.ownership,
      );
      const proofFile = join(this.store.root, `genesis-proofs-${r.id}.json`);
      try {
        await writeFile(proofFile, JSON.stringify(proofs), {
          flag: "wx",
          mode: 0o600,
          flush: true,
        });
        await this.core([
          "-complete-desktop-network",
          r.draft.directory,
          "-genesis-proofs",
          proofFile,
        ]);
      } finally {
        await unlink(proofFile).catch(() => {});
      }
      const profiles = validateNodes({ nodes: this.profiles(r) });
      for (const p of profiles)
        await this.core(["-config", p.configPath, "-check-config"]);
      return this.register(r, profiles);
    });
  }
  async register(r, profiles) {
    const additions = profiles.filter((p) => {
      const current = this.store.nodes.find((n) => n.id === p.id);
      if (current && current.configPath !== p.configPath)
        throw new Error("节点索引冲突");
      return !current;
    });
    const next = [...this.store.nodes, ...additions];
    validateNodes({ nodes: next });
    const temp = join(this.store.root, `nodes-${randomUUID()}.tmp`);
    await writeFile(temp, JSON.stringify({ nodes: next }, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(temp, join(this.store.root, "nodes.json"));
    this.store.nodes.push(...additions);
    r.state = "ready";
    try {
      await this.save();
    } catch (error) {
      r.state = "draft";
      throw error;
    }
    return this.list().find((entry) => entry.id === r.id);
  }
  async control(id, action) {
    if (!["start", "stop"].includes(action)) throw new Error("网络操作无效");
    return this.exclusive(async () => {
      const r = this.get(id);
      if (r.state !== "ready") throw new Error("请先签名完成网络创建");
      const nodes = this.profiles(r).map((p) =>
        this.store.nodes.find((n) => n.id === p.id),
      );
      if (nodes.some((n) => !n))
        throw new Error("节点索引不完整，请保留数据并联系支持");
      if (action === "stop") {
        const stopped = await Promise.allSettled(
          nodes
            .filter((n) => this.processes.status(n).owned)
            .map((n) => this.processes.stop(n)),
        );
        if (stopped.some((r) => r.status === "rejected"))
          throw new Error("部分节点仍在安全关闭，请稍后重试");
      } else {
        const started = [];
        try {
          for (const n of nodes)
            if (!this.processes.status(n).owned) {
              await this.processes.start(n);
              started.push(n);
            }
          const deadline = Date.now() + 30000;
          let ready = false;
          while (Date.now() < deadline) {
            if (nodes.some((n) => !this.processes.status(n).owned))
              throw new Error("节点已退出，请查看运行日志");
            const states = await Promise.all(
              nodes.map(async (n) => {
                const query = async (method) =>
                  fetch(n.rpc, {
                    method: "POST",
                    body: JSON.stringify({
                      jsonrpc: "2.0",
                      id: 1,
                      method,
                      params: [],
                    }),
                    signal: AbortSignal.timeout(1500),
                  })
                    .then((v) => v.json())
                    .then((v) => v.result);
                try {
                  const [status, health] = await Promise.all([
                    query("getNodeStatus"),
                    query("getHealth"),
                  ]);
                  return { status, health };
                } catch {
                  return undefined;
                }
              }),
            );
            if (
              states.every(
                (s) =>
                  s?.status?.chain_identity_hash === r.draft.chainIdentity &&
                  Number(s?.health?.finalized_height || 0) > 0,
              )
            ) {
              ready = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 300));
          }
          if (!ready)
            throw new Error(
              "节点未在 30 秒内完成创世确认，请查看运行日志后重试",
            );
        } catch (error) {
          const cleanup = await Promise.allSettled(
            started
              .filter((n) => this.processes.status(n).owned)
              .map((n) => this.processes.stop(n)),
          );
          if (cleanup.some((r) => r.status === "rejected"))
            throw new Error(`${error.message}；部分节点仍在安全关闭`);
          throw error;
        }
      }
      return this.list().find((r) => r.id === id);
    });
  }
  async manifest(id) {
    const r = this.get(id);
    if (r.state !== "ready") throw new Error("请先完成网络创建");
    const raw = await readFile(r.draft.manifestPath, "utf8");
    publicNetwork(raw);
    const manifest = parse(raw);
    if (manifest.chain_identity_hash !== r.draft.chainIdentity)
      throw new Error("公开清单身份已改变");
    return raw;
  }
}
