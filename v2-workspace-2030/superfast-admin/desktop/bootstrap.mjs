import {
  readFile,
  writeFile,
  rename,
  mkdir,
  unlink,
  stat,
} from "node:fs/promises";
import { join, dirname, basename, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parse, stringify, LosslessNumber } from "lossless-json";
import { validateNodes } from "../server/config.mjs";
import { freePort } from "./profiles.mjs";
import { publicNetwork } from "./network.mjs";

const execute = promisify(execFile);
const decode = (raw) =>
  parse(raw, undefined, (s) =>
    Number.isSafeInteger(Number(s)) ? Number(s) : new LosslessNumber(s),
  );
const idOK = (s) =>
  typeof s === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    s,
  );
const exact = (v, keys) => {
  if (
    !v ||
    typeof v !== "object" ||
    Object.keys(v).sort().join() !== [...keys].sort().join()
  )
    throw new Error("创世请求字段无效");
};
const nameOK = (s) =>
  typeof s === "string" &&
  s.trim() &&
  [...s.trim()].length <= 48 &&
  !/[\x00-\x1f\x7f]/.test(s);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// Only local, explicitly created identities are adopted. A pasted connection
// ticket selects an existing local record; it never supplies paths or authority.
export class BootstrapNetworks {
  constructor(store, wallets, processes) {
    this.store = store;
    this.wallets = wallets;
    this.processes = processes;
    this.records = [];
  }
  async load() {
    try {
      const raw = await readFile(
        join(this.store.root, "bootstrap-networks.json"),
        "utf8",
      );
      if (raw.length > 4 << 20) throw new Error("registry too large");
      const items = decode(raw),
        ids = new Set();
      if (!Array.isArray(items) || items.length > 8)
        throw new Error("invalid registry");
      for (const r of items) {
        if (
          !idOK(r.id) ||
          !idOK(r.walletID) ||
          ids.has(r.id) ||
          !["awaiting", "activating", "ready"].includes(r.state) ||
          !Array.isArray(r.nodes) ||
          r.nodes.length < 1 ||
          r.nodes.length > 4 ||
          !isAbsolute(r.directory) ||
          basename(r.directory) !== r.id ||
          basename(dirname(r.directory)) !== "superfast-bootstrap-networks"
        )
          throw new Error("invalid network record");
        const nodeIDs = new Set();
        for (const n of r.nodes) {
          if (
            !idOK(n.id) ||
            nodeIDs.has(n.id) ||
            !isAbsolute(n.profile.configPath) ||
            basename(n.profile.configPath) !== "node.json" ||
            basename(dirname(n.profile.configPath)) !== n.id ||
            basename(dirname(dirname(n.profile.configPath))) !== r.id ||
            basename(dirname(dirname(dirname(n.profile.configPath)))) !==
              "superfast-bootstrap-networks" ||
            !n.profile.logsDirectory.startsWith(
              dirname(n.profile.configPath) +
                (process.platform === "win32" ? "\\" : "/"),
            )
          )
            throw new Error("invalid node record");
          nodeIDs.add(n.id);
        }
        if (r.nodes[0].ticket.coordinatorRPC !== r.nodes[0].profile.rpc)
          throw new Error("invalid coordinator");
        validateNodes({ nodes: this.profiles(r) });
        ids.add(r.id);
      }
      this.records = items;
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error("创世引导记录损坏，请保留数据并联系支持");
    }
  }
  get(id) {
    const r = this.records.find((r) => r.id === id);
    if (!r) throw new Error("未知的创世网络");
    return r;
  }
  profiles(r) {
    return r.nodes.map((n) => ({
      ...n.profile,
      id: n.id,
      executable: this.store.executable,
      dataDirectory: dirname(n.profile.logsDirectory),
    }));
  }
  list() {
    return this.records.map((r) => ({
      id: r.id,
      name: r.name,
      state: r.state,
      walletID: r.walletID,
      stakerPublicKey: r.stakerPublicKey,
      chainID: r.nodes[0].profile.chainID,
      chainIdentity: r.manifest?.chain_identity_hash || "",
      directory: r.directory,
      registered: r.nodes.filter((n) => n.registration).length,
      minValidators: 4,
      nodes: r.nodes.map((n, i) => ({
        id: n.id,
        name: n.profile.name,
        peerID: n.peerID,
        validatorPublicKey: n.validatorPublicKey,
        registered: Boolean(n.registration),
        running: this.processes.status(this.profiles(r)[i]).owned,
        rpc: n.profile.rpc,
        dataDirectory: dirname(n.profile.logsDirectory),
      })),
    }));
  }
  async save() {
    const p = join(this.store.root, `bootstrap-${randomUUID()}.tmp`);
    await writeFile(p, stringify(this.records, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(p, join(this.store.root, "bootstrap-networks.json"));
  }
  async saveNodes() {
    const own = new Set(this.records.flatMap((r) => r.nodes.map((n) => n.id)));
    const next = validateNodes({
      nodes: [
        ...this.store.nodes.filter((n) => !own.has(n.id)),
        ...this.records.flatMap((r) => this.profiles(r)),
      ],
    });
    const p = join(this.store.root, `bootstrap-nodes-${randomUUID()}.tmp`);
    await writeFile(p, JSON.stringify({ nodes: next }, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(p, join(this.store.root, "nodes.json"));
    this.store.nodes.splice(0, this.store.nodes.length, ...next);
  }
  async exclusive(fn) {
    if (this.store.pending) throw new Error("正在处理节点，请稍候");
    this.store.pending = true;
    try {
      return await fn();
    } finally {
      this.store.pending = false;
    }
  }
  async core(request) {
    const file = join(
      this.store.root,
      `bootstrap-request-${randomUUID()}.json`,
    );
    try {
      await writeFile(file, stringify(request), { flag: "wx", mode: 0o600 });
      const { stdout } = await execute(
        this.store.executable,
        ["-desktop-bootstrap", file],
        {
          windowsHide: true,
          timeout: 30000,
          maxBuffer: 1 << 20,
          env: Object.fromEntries(
            Object.entries(process.env).filter(([k]) => !k.startsWith("LOG_")),
          ),
        },
      );
      return decode(stdout);
    } catch (e) {
      throw new Error(e.stderr?.trim().slice(0, 600) || e.message);
    } finally {
      await unlink(file).catch(() => {});
    }
  }
  async create(input) {
    exact(input, ["name", "walletID"]);
    if (!nameOK(input.name)) throw new Error("网络名称须为 1–48 个字符");
    return this.exclusive(async () => {
      if (this.records.length >= 8 || this.store.nodes.length >= 32)
        throw new Error("最多管理 8 个创世网络、32 个节点");
      if (
        !this.store.ledgerDirectory ||
        !(await stat(this.store.ledgerDirectory)).isDirectory()
      )
        throw new Error("请先选择可用的账本保存位置");
      const wallet = await this.wallets.read(input.walletID),
        id = randomUUID(),
        directory = join(
          this.store.ledgerDirectory,
          "superfast-bootstrap-networks",
          id,
        );
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const r = {
        id,
        name: input.name.trim(),
        walletID: wallet.id,
        stakerPublicKey: wallet.publicKey,
        directory,
        state: "awaiting",
        nodes: [],
      };
      await this.addNode(r);
      this.records.push(r);
      await this.save();
      await this.saveNodes();
      return this.list().find((n) => n.id === id);
    });
  }
  async addNode(r) {
    if (
      r.nodes.length >= 4 ||
      r.state !== "awaiting" ||
      this.store.nodes.length >= 32
    )
      throw new Error("此创世网络已达到四个节点");
    if (
      !this.store.ledgerDirectory ||
      !(await stat(this.store.ledgerDirectory)).isDirectory()
    )
      throw new Error("请先为此节点选择可用的账本位置");
    const parent = join(
      this.store.ledgerDirectory,
      "superfast-bootstrap-networks",
      r.id,
    );
    await mkdir(parent, { recursive: true, mode: 0o700 });
    const id = randomUUID(),
      exclude = this.records.flatMap((v) =>
        v.nodes.flatMap((n) => [n.rpcPort, n.p2pPort]),
      );
    exclude.push(...this.store.nodes.map((n) => Number(new URL(n.rpc).port)));
    const rpcPort = await freePort(exclude),
      p2pPort = await freePort([...exclude, rpcPort]);
    const node = await this.core({
      action: "create",
      directory: join(parent, id),
      name: `${r.name} · 节点 ${r.nodes.length + 1}`,
      stakerPublicKey: r.stakerPublicKey,
      rpcPort,
      p2pPort,
      ...(r.nodes.length ? { ticket: r.nodes[0].ticket } : {}),
    });
    r.nodes.push({ id, rpcPort, p2pPort, ...node });
  }
  connection(id, nodeID) {
    const r = this.get(id);
    if (!r.nodes.some((n) => n.id === nodeID)) throw new Error("未知节点");
    if (r.state !== "awaiting")
      throw new Error("网络已创世，请导出公开清单加入");
    return stringify(r.nodes[0].ticket, null, 2);
  }
  async join(input) {
    exact(input, ["connection"]);
    if (
      typeof input.connection !== "string" ||
      input.connection.length > 1 << 20
    )
      throw new Error("连接信息无效");
    const ticket = decode(input.connection);
    exact(ticket, ["format", "coordinatorRPC", "template"]);
    return this.exclusive(async () => {
      const r = this.records.find(
        (r) =>
          r.state === "awaiting" &&
          r.nodes[0].ticket.template.chain_identity_hash ===
            ticket.template?.chain_identity_hash,
      );
      if (!r || stringify(r.nodes[0].ticket) !== stringify(ticket))
        throw new Error("请导入本机面板创建的网络连接信息；跨电脑组网尚未开放");
      await this.addNode(r);
      await this.save();
      await this.saveNodes();
      await this.ensureOrdinary(r, r.nodes[0]);
      await this.ensureOrdinary(r, r.nodes.at(-1));
      return this.list().find((n) => n.id === r.id);
    });
  }
  async rpc(node, method, params = []) {
    const response = await fetch(node.rpc, {
      method: "POST",
      body: stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(2000),
    });
    const value = decode(await response.text());
    if (value.error) throw new Error(value.error.message);
    return value.result;
  }
  async ensureOrdinary(r, n) {
    const node = this.profiles(r).find((v) => v.id === n.id);
    if (!this.processes.status(node).owned) await this.processes.start(node);
    for (let i = 0; i < 30; i++) {
      try {
        await this.rpc(node, "getBootstrapStatus");
        return;
      } catch {
        await delay(100);
      }
    }
    throw new Error("普通节点未就绪，请查看运行日志");
  }
  async control(input) {
    exact(input, ["id", "nodeID", "action"]);
    if (!["start", "stop"].includes(input.action))
      throw new Error("节点操作无效");
    return this.exclusive(async () => {
      const r = this.get(input.id),
        node = this.profiles(r).find((n) => n.id === input.nodeID);
      if (!node) throw new Error("未知节点");
      if (r.state === "activating") throw new Error("请先恢复创世启动");
      if (input.action === "stop") await this.processes.stop(node);
      else if (r.state === "awaiting")
        await this.ensureOrdinary(
          r,
          r.nodes.find((n) => n.id === input.nodeID),
        );
      else if (!this.processes.status(node).owned)
        await this.processes.start(node);
      return this.list().find((n) => n.id === r.id);
    });
  }
  async register(input) {
    exact(input, ["id", "nodeID", "password"]);
    return this.exclusive(async () => {
      const r = this.get(input.id),
        n = r.nodes.find((n) => n.id === input.nodeID);
      if (!n || r.state !== "awaiting")
        throw new Error("该节点不在创世登记阶段");
      if (!n.registration && !n.pendingRegistration) {
        const request = await this.core({
          action: "registration",
          configPath: n.profile.configPath,
        });
        const signed = await this.wallets.signBootstrapRegistration(
          r.walletID,
          input.password,
          request,
        );
        await this.core({
          action: "verify",
          configPath: n.profile.configPath,
          registration: signed,
        });
        // Keep the identical signed request for safe retry after a crash or
        // lost RPC response. A registration never contains a wallet secret.
        n.pendingRegistration = signed;
        await this.save();
      }
      const signed = n.registration || n.pendingRegistration;
      await this.ensureOrdinary(r, r.nodes[0]);
      await this.ensureOrdinary(r, n);
      const result = await this.rpc(
        r.nodes[0].profile,
        "bootstrapRegisterValidator",
        [signed],
      );
      if (!result.accepted) throw new Error("登记未被接受");
      n.registration = signed;
      delete n.pendingRegistration;
      await this.save();
      if (result.ready) {
        if (r.nodes.some((n) => !n.registration))
          throw new Error("核心已冻结，请核对全部登记后恢复创世");
        const manifest = await this.rpc(
          r.nodes[0].profile,
          "getBootstrapManifest",
        );
        r.manifest = manifest;
        r.state = "activating";
        await this.save();
        await this.activate(r);
      }
      return this.list().find((n) => n.id === r.id);
    });
  }
  async activate(r) {
    // No fifth helper node: each ordinary process is gracefully stopped before
    // its own identity becomes a validator in the frozen committee.
    for (const node of this.profiles(r))
      if (this.processes.status(node).owned) await this.processes.stop(node);
    for (const n of r.nodes) {
      n.profile = await this.core({
        action: "finalize",
        configPath: n.profile.configPath,
        registrations: r.nodes.map((n) => n.registration),
        manifest: r.manifest,
      });
      await this.save();
    }
    await this.saveNodes();
    await writeFile(
      join(r.directory, "network.json"),
      stringify(r.manifest, null, 2) + "\n",
      { mode: 0o600, flush: true },
    );
    r.state = "ready";
    await this.save();
    await this.startReady(r);
  }
  async startReady(r) {
    const started = [];
    try {
      for (const n of this.profiles(r))
        if (!this.processes.status(n).owned) {
          await this.processes.start(n);
          started.push(n);
        }
      for (let i = 0; i < 100; i++) {
        const results = await Promise.all(
          this.profiles(r).map(async (n) => {
            try {
              const [status, health] = await Promise.all([
                this.rpc(n, "getNodeStatus"),
                this.rpc(n, "getHealth"),
              ]);
              return (
                status.chain_identity_hash === r.manifest.chain_identity_hash &&
                Number(health.finalized_height) > 0
              );
            } catch {
              return false;
            }
          }),
        );
        if (results.every(Boolean)) return;
        await delay(300);
      }
      throw new Error("节点尚未完成创世确认，请检查日志后点击恢复运行");
    } catch (e) {
      await Promise.allSettled(
        started
          .filter((n) => this.processes.status(n).owned)
          .map((n) => this.processes.stop(n)),
      );
      throw e;
    }
  }
  async resume(id) {
    return this.exclusive(async () => {
      const r = this.get(id);
      if (
        r.state === "awaiting" &&
        r.nodes.length === 4 &&
        r.nodes.every((n) => n.registration)
      ) {
        await this.ensureOrdinary(r, r.nodes[0]);
        const manifest = await this.rpc(
          r.nodes[0].profile,
          "getBootstrapManifest",
        );
        if (!manifest.ready) throw new Error("核心尚未冻结创世清单");
        r.manifest = manifest;
        r.state = "activating";
        await this.save();
      }
      if (r.state === "activating") await this.activate(r);
      else if (r.state === "ready") await this.startReady(r);
      else throw new Error("请逐个完成验证者登记");
      return this.list().find((n) => n.id === id);
    });
  }
  async manifest(id) {
    const r = this.get(id);
    if (r.state !== "ready") throw new Error("网络尚未完成创世");
    const raw = stringify(r.manifest, null, 2);
    publicNetwork(raw);
    return raw;
  }
}
