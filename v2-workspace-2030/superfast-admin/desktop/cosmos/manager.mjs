import { randomUUID } from "node:crypto";
import {
  mkdir,
  lstat,
  readFile,
  realpath,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { CosmosNode, chainAt, validatePorts, validateRest } from "./node.mjs";
import { inspectExistingNode } from "./import.mjs";
import { defaultLogSettings, validateLogSettings } from "./logs.mjs";
import { deletionPath, eraseNodeHome } from "./deletion.mjs";
import {
  createGenesisNetwork,
  createOrdinaryNodes,
  sha256,
  validateBundle,
  validName,
  networkFormat,
} from "./setup.mjs";

const pathKey = (path) => resolve(path).toLowerCase();
export class NodeManager {
  constructor({
    executable,
    dataDirectory,
    createController = () => new CosmosNode(executable),
  }) {
    this.executable = executable;
    this.dataDirectory = dataDirectory;
    this.createController = createController;
    this.file = join(dataDirectory, "cosmos-profile.json");
    this.profile = { schema: 2, nodes: [], networks: [] };
    this.controllers = new Map();
    this.errors = new Map();
    this.identityCache = new Map();
    this.progress = "";
  }
  async load() {
    let saved;
    try {
      saved = JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw new Error("面板配置无法读取，请保留数据目录并检查文件。");
    }
    if (!saved.schema && typeof saved.home === "string") {
      saved = {
        schema: 2,
        networks: [],
        nodes: saved.home
          ? [
              {
                id: sha256(saved.home).slice(0, 32),
                name: basename(saved.home),
                home: saved.home,
                ports: saved.ports,
                role: "imported",
                chainId: "",
              },
            ]
          : [],
      };
    }
    if (
      saved.schema !== 2 ||
      !Array.isArray(saved.nodes) ||
      saved.nodes.length > 32 ||
      !Array.isArray(saved.networks)
    )
      throw new Error("面板配置版本或格式无效。");
    const ids = new Set(),
      homes = new Set();
    for (const node of saved.nodes) {
      if (
        !node ||
        typeof node.id !== "string" ||
        !node.id ||
        ids.has(node.id) ||
        typeof node.name !== "string" ||
        typeof node.home !== "string" ||
        !isAbsolute(node.home) ||
        homes.has(pathKey(node.home))
      )
        throw new Error("已保存的节点记录无效。");
      validatePorts(node.ports);
      validateRest(node.rest, node.ports);
      if (node.logSettings) validateLogSettings(node.logSettings);
      ids.add(node.id);
      homes.add(pathKey(node.home));
    }
    for (const network of saved.networks)
      if (
        !network ||
        typeof network.id !== "string" ||
        typeof network.name !== "string" ||
        !isAbsolute(network.bundlePath || "")
      )
        throw new Error("已保存的网络记录无效。");
    this.profile = saved;
  }
  async save(next) {
    const temp = this.file + "." + randomUUID() + ".tmp";
    await writeFile(temp, JSON.stringify(next, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    try {
      await rename(temp, this.file);
    } finally {
      await unlink(temp).catch(() => {});
    }
    this.profile = next;
  }
  node(id) {
    const value = this.profile.nodes.find((n) => n.id === id);
    if (!value) throw new Error("节点记录不存在，请刷新后重试。");
    return value;
  }
  network(id) {
    const value = this.profile.networks.find((n) => n.id === id);
    if (!value) throw new Error("请先创建或导入网络配置。");
    return value;
  }
  controller(id) {
    this.node(id);
    if (!this.controllers.has(id))
      this.controllers.set(id, this.createController());
    return this.controllers.get(id);
  }
  reserved(except) {
    return new Set(
      this.profile.nodes
        .filter((n) => n.id !== except)
        .flatMap((n) => [
          ...Object.values(n.ports),
          ...(n.rest?.enabled ? [n.rest.port] : []),
        ]),
    );
  }
  capacity(count) {
    if (this.profile.nodes.length + count > 32)
      throw new Error("当前面板最多管理 32 个节点。");
  }
  async networkIdentity(node, fresh = false) {
    const file = join(node.home, "config", "genesis.json");
    try {
      const info = await lstat(file);
      if (!info.isFile() || info.size > 8_000_000) throw new Error();
      const stamp = `${file}:${info.size}:${info.mtimeMs}:${info.ctimeMs}:${info.ino}`;
      const cached = this.identityCache.get(node.id);
      const active = this.controllers.get(node.id)?.activeNetwork;
      const matchesActive = (identity) => !active ||
        (identity.chainId === active.chainId && identity.genesisSHA256 === active.genesisSHA256);
      if (!fresh && cached?.stamp === stamp && cached.chainId === node.chainId)
        return matchesActive(cached.identity) ? cached.identity : undefined;
      const bytes = await readFile(file);
      if (bytes.length > 8_000_000) throw new Error();
      const genesis = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
      const chainId = genesis?.chain_id;
      if (
        typeof chainId !== "string" ||
        !/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/.test(chainId) ||
        (node.chainId && node.chainId !== chainId)
      )
        throw new Error();
      const identity = { chainId, genesisSHA256: sha256(bytes) };
      this.identityCache.set(node.id, {
        stamp,
        chainId: node.chainId,
        identity,
      });
      return matchesActive(identity) ? identity : undefined;
    } catch {
      this.identityCache.delete(node.id);
      return undefined;
    }
  }
  async nodeGroups(fresh = false, nodes = this.profile.nodes, networks = this.profile.networks) {
    const identities = await Promise.all(
      nodes.map((node) => this.networkIdentity(node, fresh)),
    );
    const groups = new Map();
    for (const [index, node] of nodes.entries()) {
      const identity = identities[index];
      const key = identity
        ? `genesis:${identity.genesisSHA256}`
        : `unknown:${node.id}`;
      if (!groups.has(key)) {
        const network =
          identity &&
          networks.find(
            (n) =>
              n.chainId === identity.chainId &&
              n.genesisSHA256 === identity.genesisSHA256,
          );
        groups.set(key, {
          key,
          networkId: network?.id || "",
          name:
            network?.name || identity?.chainId || `未识别网络 · ${node.name}`,
          chainId: identity?.chainId || node.chainId || "",
          genesisSHA256: identity?.genesisSHA256 || "",
          verified: Boolean(identity),
          kind: !identity
            ? "未识别"
            : identity.chainId.startsWith("superfast-local-")
              ? "本地开发网"
              : identity.chainId.startsWith("superfast-testnet-")
                ? "测试网格式"
                : "主网格式",
          nodeIds: [],
        });
      }
      groups.get(key).nodeIds.push(node.id);
    }
    return [...groups.values()];
  }
  async snapshot() {
    const profile = this.profile;
    const nodes = await Promise.all(
      profile.nodes.map(async (node) => ({
        ...node,
        rest: validateRest(node.rest, node.ports),
        logSettings: node.logSettings || defaultLogSettings,
        logDirectory: this.logOptions(node.id).directory,
        ...(await this.controller(node.id).status(node)),
        actionError: this.errors.get(node.id) || "",
      })),
    );
    const nodeGroups = await this.nodeGroups(false, profile.nodes, profile.networks);
    const groupByNode = new Map(nodeGroups.flatMap((g) => g.nodeIds.map((id) => [id, g.key])));
    return {
      nodes: nodes.map((n) => ({ ...n, networkKey: groupByNode.get(n.id) || "" })),
      networks: profile.networks,
      nodeGroups,
      progress: this.progress,
      dataDirectory: this.dataDirectory,
    };
  }
  async action(id, action, expectedNetwork = "") {
    const node = this.node(id),
      controller = this.controller(id);
    if (node.deletion && action !== "stop")
      throw new Error("此节点存在未完成的删除任务，请先处理删除结果。");
    this.errors.delete(id);
    try {
      if (action === "start") {
        if (controller.owned) throw new Error("节点已经启动。");
        if ((await controller.status(node)).external)
          throw new Error(
            "该节点由外部程序运行。请先在原程序中安全停止，再由本面板启动管理。",
          );
        const identity = await this.networkIdentity(node, true);
        if (!identity) throw new Error("无法确认节点的创世文件与网络，请先检查节点目录。");
        if (expectedNetwork && expectedNetwork !== `genesis:${identity.genesisSHA256}`)
          throw new Error("节点的网络已发生变化，请重新选择网络后操作。");
        await controller.start(
          node.home,
          node.ports,
          this.logOptions(id),
          node.rest,
          identity,
        );
      } else if (action === "stop") {
        if (!controller.owned)
          throw new Error(
            "只能停止由本面板启动的节点；外部节点请在原程序中停止。",
          );
        if (expectedNetwork &&
            expectedNetwork !== `genesis:${controller.activeNetwork?.genesisSHA256}`)
          throw new Error("运行中节点的网络已发生变化，请重新选择网络后操作。");
        await controller.stop();
      } else if (action === "restart") {
        if (!controller.owned) throw new Error("节点已停止，请点击启动。");
        await controller.stop();
        const identity = await this.networkIdentity(node, true);
        if (!identity) throw new Error("无法确认节点的创世文件与网络，请先检查节点目录。");
        await controller.start(
          node.home,
          node.ports,
          this.logOptions(id),
          node.rest,
          identity,
        );
      } else throw new Error("不支持的节点操作。");
    } catch (error) {
      this.errors.set(id, error.message);
      throw error;
    }
  }
  async startAll(groupId) {
    const network = groupId ? this.network(groupId) : null;
    const targets = this.profile.nodes.filter(
      (n) => !groupId || n.groupId === groupId,
    );
    return this.startNodes(targets, network?.genesisSHA256 ? `genesis:${network.genesisSHA256}` : "");
  }
  async startNodes(targets, expectedNetwork = "") {
    const started = [];
    try {
      for (const node of targets)
        if (
          !this.controller(node.id).owned &&
          !(await this.controller(node.id).status(node)).external
        ) {
          await this.action(node.id, "start", expectedNetwork);
          started.push(node.id);
        }
    } catch (error) {
      const results = await Promise.allSettled(
        started.map((id) => this.action(id, "stop")),
      );
      const incomplete = results.some((r) => r.status === "rejected");
      throw new Error(
        error.message +
          (incomplete
            ? " 部分节点仍在安全停机，请查看节点列表。"
            : " 本次已启动的节点已安全停止。"),
      );
    }
  }
  async stopAll(groupId) {
    const network = groupId ? this.network(groupId) : null;
    return this.stopNodes(
      this.profile.nodes.filter((n) => !groupId || n.groupId === groupId),
      network?.genesisSHA256 ? `genesis:${network.genesisSHA256}` : "",
    );
  }
  async stopNodes(targets, expectedNetwork = "") {
    const results = await Promise.allSettled(
      targets
        .filter((n) => this.controller(n.id).owned)
        .map((n) => this.action(n.id, "stop", expectedNetwork)),
    );
    const failures = results.filter((r) => r.status === "rejected");
    if (failures.length)
      throw new Error(
        `${failures.length} 个节点尚未完成安全停机，请查看节点列表后重试。`,
      );
  }
  async checkedNodeGroup(value) {
    const ids = value?.nodeIds;
    if (
      typeof value?.key !== "string" ||
      !/^genesis:[a-f0-9]{64}$/.test(value.key) ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 32 ||
      ids.some((id) => typeof id !== "string") ||
      new Set(ids).size !== ids.length
    )
      throw new Error("网络范围无效，请刷新后重试。");
    const group = (await this.nodeGroups(true)).find(
      (g) => g.key === value.key,
    );
    if (
      !group?.verified ||
      group.nodeIds.length !== ids.length ||
      group.nodeIds.some((id) => !ids.includes(id))
    )
      throw new Error("网络或节点归属已发生变化，请刷新后重试。");
    return group.nodeIds.map((id) => this.node(id));
  }
  async startNodeGroup(value) {
    return this.startNodes(await this.checkedNodeGroup(value), value.key);
  }
  async stopNodeGroup(value) {
    return this.stopNodes(await this.checkedNodeGroup(value), value.key);
  }
  async importHomes(homes) {
    homes = await Promise.all(homes.map((home) => realpath(home)));
    const existing = await Promise.all(
      this.profile.nodes.map(async (n) =>
        pathKey(await realpath(n.home).catch(() => n.home)),
      ),
    );
    const unique = homes.filter(
      (home, index) =>
        homes.findIndex((h) => pathKey(h) === pathKey(home)) === index &&
        !existing.includes(pathKey(home)),
    );
    this.capacity(unique.length);
    const nodes = [];
    for (const home of unique) {
      const { originalGroupId, originalRole, ...info } =
        await inspectExistingNode(home);
      const group = this.profile.networks.find(
        (n) => n.id === originalGroupId && n.chainId === info.chainId,
      );
      nodes.push({
        id: randomUUID(),
        name: basename(home),
        home,
        ...info,
        role:
          group && ["validator", "full"].includes(originalRole)
            ? originalRole
            : "imported",
        ...(group ? { groupId: group.id } : {}),
      });
    }
    await this.save({
      ...this.profile,
      nodes: [...this.profile.nodes, ...nodes],
    });
    return nodes.length;
  }
  async savePorts(id, value, restValue) {
    const node = this.node(id);
    if (this.controller(id).owned)
      throw new Error("请先停止这个节点再修改端口。");
    if ((await this.controller(id).status(node)).external)
      throw new Error("请先在原程序中安全停止外部节点，再修改端口。");
    const ports = validatePorts(value);
    const rest = validateRest(
      restValue === undefined ? node.rest : restValue,
      ports,
    );
    if (node.role === "validator" && ports.p2p !== node.ports.p2p)
      throw new Error(
        "创世验证者的 P2P 端口已写入网络连接配置，不能在此单独修改。",
      );
    const used = this.reserved(id);
    if (
      [...Object.values(ports), ...(rest.enabled ? [rest.port] : [])].some(
        (port) => used.has(port),
      )
    )
      throw new Error("端口已分配给另一个节点，请选择不同端口。");
    await this.save({
      ...this.profile,
      nodes: this.profile.nodes.map((n) =>
        n.id === id ? { ...n, ports, rest } : n,
      ),
    });
    return ports;
  }
  async renameNode(id, name) {
    this.node(id);
    name = validName(name);
    await this.save({
      ...this.profile,
      nodes: this.profile.nodes.map((n) => (n.id === id ? { ...n, name } : n)),
    });
  }
  logOptions(id) {
    const node = this.node(id);
    return {
      directory: join(this.dataDirectory, "node-logs", sha256(id).slice(0, 32)),
      settings: node.logSettings || defaultLogSettings,
    };
  }
  async saveLogSettings(id, value) {
    this.node(id);
    const logSettings = validateLogSettings(value);
    await this.controller(id).configureLogs({
      ...this.logOptions(id),
      settings: logSettings,
    });
    await this.save({
      ...this.profile,
      nodes: this.profile.nodes.map((n) =>
        n.id === id ? { ...n, logSettings } : n,
      ),
    });
    return logSettings;
  }
  async removeNode(id) {
    this.node(id);
    if (this.controller(id).owned)
      throw new Error("请先安全停止此节点，再从列表移除。");
    await this.save({
      ...this.profile,
      nodes: this.profile.nodes.filter((n) => n.id !== id),
    });
    this.controllers.delete(id);
    this.errors.delete(id);
  }
  deletionOptions(id) {
    return {
      protectedPaths: [
        this.dataDirectory,
        dirname(this.executable),
        dirname(dirname(this.executable)),
      ],
      otherHomes: this.profile.nodes
        .filter((n) => n.id !== id)
        .map((n) => n.home),
    };
  }
  async deletionPreview(id) {
    const n = this.node(id);
    let reason = "";
    try {
      await deletionPath(n.home, this.deletionOptions(id));
    } catch (e) {
      reason = n.deletion && e.code === "ENOENT" ? "" : e.message;
    }
    return {
      id,
      name: n.name,
      home: n.home,
      role: n.role,
      owned: this.controller(id).owned,
      reason,
      task: n.deletion || null,
    };
  }
  async deleteNode({ id, name, mode }, verifyRetired) {
    const n = this.node(id),
      controller = this.controller(id);
    if (!["record", "data"].includes(mode)) throw new Error("请选择删除方式。");
    if (mode === "record") {
      if (controller.owned) await controller.stop();
      await this.removeNode(id);
      return;
    }
    if (name !== n.name) throw new Error("请输入完整节点名称以确认删除。");
    const identity = await lstat(n.home).catch((e) => {
      if (e.code === "ENOENT" && n.deletion) return null;
      throw e;
    });
    if (!identity && n.deletion) {
      await this.removeNode(id);
      return;
    }
    if (
      n.deletion &&
      (n.deletion.home !== n.home ||
        n.deletion.ino !== String(identity.ino) ||
        n.deletion.birthtimeMs !== identity.birthtimeMs)
    )
      throw new Error("节点目录已被替换，不能继续旧删除任务。");
    await deletionPath(n.home, this.deletionOptions(id));
    const verified = n.deletion?.verified || (await verifyRetired(n));
    if (controller.owned) await controller.stop();
    if (controller.owned || (await controller.status(n)).external)
      throw new Error("节点尚未安全停止。");
    const deletion = {
      mode: "data",
      home: n.home,
      startedAt: new Date().toISOString(),
      status: "deleting",
      ino: String(identity.ino),
      birthtimeMs: identity.birthtimeMs,
      verified,
    };
    await this.save({
      ...this.profile,
      nodes: this.profile.nodes.map((x) =>
        x.id === id ? { ...x, deletion } : x,
      ),
    });
    try {
      await eraseNodeHome(n.home, this.deletionOptions(id));
      await this.removeNode(id);
    } catch (e) {
      await this.save({
        ...this.profile,
        nodes: this.profile.nodes.map((x) =>
          x.id === id
            ? {
                ...x,
                deletion: { ...deletion, status: "failed", error: e.message },
              }
            : x,
        ),
      });
      throw new Error("删除未完成，记录已保留供检查和重试：" + e.message);
    }
  }
  async createNetwork(parent, input) {
    this.capacity(input.count);
    this.progress = "正在准备创世网络";
    try {
      const result = await createGenesisNetwork({
        ...input,
        parent,
        executable: this.executable,
        reserved: this.reserved(),
        progress: (label) => {
          this.progress = label;
        },
      });
      await this.save({
        ...this.profile,
        nodes: [...this.profile.nodes, ...result.nodes],
        networks: [...this.profile.networks, result.network],
      });
      return result.network.id;
    } finally {
      this.progress = "";
    }
  }
  async importBundle(file) {
    const bytes = await readFile(file, "utf8");
    if (bytes.length > 10_000_000) throw new Error("网络配置文件过大。");
    const bundle = validateBundle(JSON.parse(bytes));
    const old = this.profile.networks.find(
      (n) => n.genesisSHA256 === bundle.genesisSHA256,
    );
    if (old) return old.id;
    const id = randomUUID();
    const folder = join(this.dataDirectory, "networks");
    await mkdir(folder, { recursive: true });
    const bundlePath = join(folder, id + ".json");
    await writeFile(bundlePath, JSON.stringify(bundle) + "\n", { flag: "wx" });
    const network = {
      id,
      name: bundle.name,
      chainId: bundle.chainId,
      genesisSHA256: bundle.genesisSHA256,
      bundlePath,
      created: false,
      ...(bundle.plannedGovernance ? { plannedGovernance: bundle.plannedGovernance } : {}),
      ...(bundle.plannedRecipients ? { plannedRecipients: bundle.plannedRecipients } : {}),
    };
    await this.save({
      ...this.profile,
      networks: [...this.profile.networks, network],
    });
    return id;
  }
  async bundle(id) {
    const network = this.network(id);
    const bundle = validateBundle(
      JSON.parse(await readFile(network.bundlePath, "utf8")),
    );
    if (bundle.genesisSHA256 !== network.genesisSHA256)
      throw new Error("保存的网络配置发生变化，请检查创世文件。");
    return bundle;
  }
  async sourceBundle(id) {
    const source = this.node(id);
    const genesis = await readFile(
      join(source.home, "config/genesis.json"),
      "utf8",
    );
    const chainId = await chainAt(source.home);
    const group = this.profile.networks.find((n) => n.id === source.groupId);
    if (group) {
      const bundle = await this.bundle(group.id);
      if (bundle.genesisSHA256 !== sha256(genesis))
        throw new Error("节点创世文件与网络记录不同。");
      return bundle;
    }
    const config = await readFile(
      join(source.home, "config/config.toml"),
      "utf8",
    );
    const peers = (
      config.match(/^persistent_peers\s*=\s*"([^"]*)"/m)?.[1] || ""
    )
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (source.peerId)
      peers.unshift(`${source.peerId}@127.0.0.1:${source.ports.p2p}`);
    return validateBundle({
      format: networkFormat,
      name: "已有节点网络",
      chainId,
      genesis,
      genesisSHA256: sha256(genesis),
      peers: [...new Set(peers)],
    });
  }
  async deploymentSource(id) {
    const node = this.node(id),
      chainId = await chainAt(node.home);
    const genesis = await readFile(
      join(node.home, "config/genesis.json"),
      "utf8",
    );
    if (genesis.length > 8000000) throw new Error("创世文件过大。");
    return { chainId, genesis, genesisSHA256: sha256(genesis) };
  }
  async cloneNode(parent, input) {
    this.capacity(input.count);
    const source = this.node(input.sourceId);
    const bundle = await this.sourceBundle(source.id);
    this.progress = "正在生成独立的节点身份";
    try {
      const nodes = await createOrdinaryNodes({
        executable: this.executable,
        parent,
        name: input.name,
        count: input.count,
        network: { id: source.groupId },
        bundle,
        reserved: this.reserved(),
        progress: (text) => {
          this.progress = text;
        },
      });
      for (const node of nodes)
        node.logSettings = validateLogSettings(
          source.logSettings || defaultLogSettings,
        );
      await this.save({
        ...this.profile,
        nodes: [...this.profile.nodes, ...nodes],
      });
      return nodes.length;
    } finally {
      this.progress = "";
    }
  }
  async createNodes(parent, input) {
    this.capacity(input.count);
    const network = this.network(input.networkId),
      bundle = await this.bundle(network.id);
    this.progress = "正在准备普通节点";
    try {
      const nodes = await createOrdinaryNodes({
        ...input,
        parent,
        network,
        bundle,
        executable: this.executable,
        reserved: this.reserved(),
        progress: (label) => {
          this.progress = label;
        },
      });
      await this.save({
        ...this.profile,
        nodes: [...this.profile.nodes, ...nodes],
      });
      return nodes.length;
    } finally {
      this.progress = "";
    }
  }
}
