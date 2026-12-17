import { randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { computeAddress, getBytes, hexlify } from "ethers";
import { toBech32 } from "@cosmjs/encoding";
import { allocatePorts, cli, configurePeers, networkFormat, peersOf, sha256, validName, validateBundle } from "./setup.mjs";
import { validatePorts } from "./node.mjs";
import { GENESIS_FUNDS, applyGenesisGrants, customEconomyGenesis, isGenesisWallet } from "./genesis-economy.mjs";
import { genesisValidatorPacket, signLocalGenesisValidator, signedGenesisValidator } from "./genesis-signing.mjs";
import { sfastUnits, walletAddress } from "./transactions.mjs";
import { validatePeriods } from "./governance.mjs";

const json = (v) => JSON.stringify(v, null, 2) + "\n";
const fileName = "cosmos-genesis-drafts.json";
const b64 = (v) => Buffer.from(v).toString("base64");
const pathKey = (v) => resolve(v).toLowerCase();
async function directory(path) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("创世草稿目录已改变，请检查文件。");
}
async function exactFile(path, content) {
  try {
    await writeFile(path, content, { flag: "wx" });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || await readFile(path, "utf8") !== content)
      throw new Error("创世草稿中的文件已改变，未覆盖该文件。");
  }
}

function normalizeInput(value, manager, wallets) {
  const name = validName(value?.name), type = value.networkType, number = value.chainNumber;
  if (!["local", "testnet", "mainnet"].includes(type) || typeof number !== "string" || !/^[1-9]\d{0,14}$/.test(number))
    throw new Error("请选择网络类型并填写 1–15 位正整数网络编号。");
  const used = [...manager.profile.nodes, ...manager.profile.networks].map((n) => n.chainId?.match(/-(\d+)$/)?.[1]).filter(Boolean);
  if (used.includes(number)) throw new Error("该网络编号已被面板中的其他网络使用，请选择不同编号。");
  const chainId = `superfast-${type === "mainnet" ? "" : type + "-"}${number}`;
  if (!Array.isArray(value.validators) || value.validators.length < 4 || value.validators.length > 8)
    throw new Error("创世网络需要 4–8 个独立验证者钱包。");
  manager.capacity(value.validators.length);
  const local = wallets.status().wallets, operators = new Set();
  const validators = value.validators.map((v, i) => {
    let owner, key;
    if (v?.kind === "local") {
      const wallet = local.find((w) => w.id === v.walletId);
      if (!wallet) throw new Error(`验证者 ${i + 1} 的本机钱包不存在。`);
      owner = wallet.address; key = getBytes(wallet.publicKey);
    } else if (v?.kind === "external") {
      owner = walletAddress(String(v.address || "").trim());
      try { key = getBytes(String(v.publicKey || "").trim()); }
      catch { throw new Error(`验证者 ${i + 1} 需要外部钱包的压缩公钥（0x 开头）。`); }
    } else throw new Error(`请选择验证者 ${i + 1} 的钱包。`);
    try {
      if (key.length !== 33 || !isGenesisWallet(owner) || toBech32("superfast", getBytes(computeAddress(hexlify(key)))) !== owner)
        throw new Error(`derived=${toBech32("superfast", getBytes(computeAddress(hexlify(key))))} owner=${owner} bytes=${key.length}`);
    } catch { throw new Error(`验证者 ${i + 1} 的钱包地址与压缩公钥不匹配。`); }
    if (operators.has(owner)) throw new Error("每个验证者必须使用不同的操作钱包。");
    operators.add(owner);
    const stake = BigInt(sfastUnits(v.stake));
    if (stake < 10n ** 18n) throw new Error("每个验证者至少需要 1 SFAST 初始质押。");
    return { owner, publicKey: b64(key), stake: String(stake), moniker: `validator-${i + 1}` };
  });
  const governance = value.governance;
  if (!Array.isArray(governance?.members) || governance.members.length < 2 || governance.members.length > 16)
    throw new Error("请设置 2–16 个计划治理成员。");
  const members = governance.members.map((a) => walletAddress(String(a || "").trim()));
  if (members.some((a) => !isGenesisWallet(a)) || new Set(members).size !== members.length || !Number.isInteger(governance.threshold) || governance.threshold < 2 || governance.threshold > Math.min(members.length, 11))
    throw new Error("治理成员不能重复，门槛须为 2 至 min(成员数,11)。");
  const periods = validatePeriods(governance.periods);
  if (!Array.isArray(value.budgets) || value.budgets.length !== GENESIS_FUNDS.length)
    throw new Error("请设置全部八类用途预算。");
  const budgets = new Map(), recipients = {};
  for (const entry of value.budgets) {
    if (!GENESIS_FUNDS.includes(entry?.name) || budgets.has(entry.name)) throw new Error("用途预算类别无效或重复。");
    budgets.set(entry.name, BigInt(sfastUnits(entry.amount)));
    recipients[entry.name] = entry.recipient ? walletAddress(String(entry.recipient).trim()) : "";
    if (recipients[entry.name] && !isGenesisWallet(recipients[entry.name])) throw new Error("预算默认收款地址不能是模块账户。");
  }
  const initial = BigInt(sfastUnits(value.initialSupply));
  if (initial <= 0n || initial.toString().length > 59 || [...budgets.values()].reduce((a, b) => a + b, 0n) !== initial)
    throw new Error("八类预算必须合计等于有效的初始发行量。");
  if (!Array.isArray(value.grants) || value.grants.length > 256) throw new Error("初始账户分配无效。");
  const spent = new Map(GENESIS_FUNDS.map((f) => [f, 0n])), seen = new Set();
  spent.set("operations", 10n * 10n ** 18n);
  spent.set("network", validators.reduce((sum, v) => sum + BigInt(v.stake) + 10n ** 16n, 0n));
  const grants = value.grants.map((v) => {
    if (!GENESIS_FUNDS.includes(v?.fund) || ["team", "founder"].includes(v.fund))
      throw new Error("账户初始余额须来自未锁仓的预算。");
    const account = walletAddress(String(v.account || "").trim()), amount = BigInt(sfastUnits(v.amount)), key = `${v.fund}/${account}`;
    if (!isGenesisWallet(account) || amount <= 0n || seen.has(key)) throw new Error("初始余额必须为正，同一预算和账户不能重复。");
    seen.add(key); spent.set(v.fund, spent.get(v.fund) + amount);
    return { fund: v.fund, account, amount: v.amount };
  });
  for (const fund of GENESIS_FUNDS)
    if (spent.get(fund) > budgets.get(fund)) throw new Error(`${fund} 预算不足以支付初始分配和启动费用。`);
  return { name, chainId, networkType: type, validators,
    initialSupply: value.initialSupply, budgets: value.budgets.map(({ name, amount }) => ({ name, amount })), grants,
    plannedGovernance: { members, threshold: governance.threshold, periods }, plannedRecipients: recipients };
}

export class GenesisWorkflows {
  constructor({ manager, wallets, dataDirectory }) {
    this.manager = manager; this.wallets = wallets; this.file = join(dataDirectory, fileName); this.drafts = [];
  }
  async load() {
    try {
      const text = await readFile(this.file, "utf8");
      if (text.length > 80_000_000) throw new Error();
      const saved = JSON.parse(text);
      if (saved.schema !== 1 || !Array.isArray(saved.drafts) || saved.drafts.length > 16) throw new Error();
      for (const d of saved.drafts) this.validate(d);
      this.drafts = saved.drafts;
    } catch (e) {
      if (e.code !== "ENOENT") throw new Error("创世草稿记录无法读取，请保留原文件检查。");
    }
  }
  async persist() {
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(tmp, json({ schema: 1, drafts: this.drafts }), { flag: "wx", mode: 0o600 });
    try { await rename(tmp, this.file); } finally { await unlink(tmp).catch(() => {}); }
  }
  validate(d) {
    if (!d || !/^[a-f\d-]{36}$/.test(d.id) || !["prepared", "completed", "cancelled"].includes(d.status) ||
        !isAbsolute(d.root || "") || !basename(d.root).startsWith("superfast-network-") || !Array.isArray(d.nodes) ||
        d.nodes.length !== d.plan?.validators?.length || !Array.isArray(d.signatures) || d.signatures.length !== d.nodes.length)
      throw new Error("创世草稿记录无效。");
    validName(d.name);
    const ids = new Set(), ports = new Set();
    for (const [i, node] of d.nodes.entries()) {
      if (pathKey(node.home) !== pathKey(join(d.root, `validator-${i + 1}`)) || node.groupId !== d.id ||
          !/^[a-f\d-]{36}$/.test(node.id || "") || ids.has(node.id) || node.role !== "validator" ||
          node.account !== d.plan.validators[i].owner || node.chainId !== d.plan.chainId ||
          node.peerId !== d.plan.validators[i].peerId || node.ports?.p2p !== d.plan.validators[i].p2pPort)
        throw new Error("创世草稿节点与签名计划不一致。");
      ids.add(node.id);
      for (const port of Object.values(validatePorts(node.ports))) {
        if (ports.has(port)) throw new Error("创世草稿端口重复。");
        ports.add(port);
      }
      if (d.signatures[i]) signedGenesisValidator(d.plan, i, d.signatures[i]);
    }
    genesisValidatorPacket(d.plan, 0);
    return d;
  }
  view(d) {
    this.validate(d);
    const local = new Set(this.wallets.status().wallets.map((w) => w.address));
    return { id: d.id, status: d.status, name: d.name, root: d.root, chainId: d.plan.chainId,
      planHash: genesisValidatorPacket(d.plan, 0).planHash,
      validators: d.plan.validators.map((v, i) => ({ owner: v.owner, stake: v.stake, local: local.has(v.owner), signed: Boolean(d.signatures[i]) })),
      plannedGovernance: d.plan.governance, plannedRecipients: d.plan.recipients,
      budgets: d.plan.budgets, grants: d.plan.grants, initialSupply: d.plan.initialSupply };
  }
  list() { this.wallets.requireUnlocked(); return this.drafts.filter((d) => d.status === "prepared").map((d) => this.view(d)); }
  find(id) {
    const d = this.drafts.find((x) => x.id === id);
    if (!d || d.status !== "prepared") throw new Error("创世草稿不存在或已结束。");
    return this.validate(d);
  }
  async checkPaths(d) {
    await directory(d.root);
    if (pathKey(await realpath(d.root)) !== pathKey(d.root)) throw new Error("创世草稿位置已改变。");
    const marker = await readFile(join(d.root, ".superfast-genesis-draft"), "utf8");
    if (marker !== d.id) throw new Error("创世草稿标识不一致。");
    for (const node of d.nodes) {
      await directory(node.home); await directory(join(node.home, "config"));
      const db = await lstat(join(node.home, "data", "application.db")).catch((e) => e.code === "ENOENT" ? null : Promise.reject(e));
      if (db) throw new Error("草稿节点已有账本，不能继续修改创世配置。");
      const info = await lstat(join(node.home, "config", "genesis.json"));
      if (!info.isFile() || info.isSymbolicLink() || info.size > 8_000_000) throw new Error("创世文件不可用。");
    }
  }
  async begin(parent, value) {
    this.wallets.requireUnlocked();
    const input = normalizeInput(value, this.manager, this.wallets);
    if (this.drafts.some((d) => d.status === "prepared" && d.plan.chainId.split("-").at(-1) === input.chainId.split("-").at(-1)))
      throw new Error("该网络编号已用于尚未完成的创世草稿。");
    if (this.drafts.length >= 16) throw new Error("创世草稿记录已达上限，请保留目录并联系维护人员。");
    if (!isAbsolute(parent) || !(await stat(parent)).isDirectory()) throw new Error("请选择可写的保存位置。");
    const parentReal = await realpath(parent), root = await mkdtemp(join(parentReal, "superfast-network-")), id = randomUUID();
    const nodes = [], reserved = this.manager.reserved();
    for (const d of this.drafts.filter((d) => d.status === "prepared"))
      for (const node of d.nodes) for (const port of Object.values(node.ports)) reserved.add(port);
    try {
      await writeFile(join(root, ".superfast-genesis-draft"), id, { flag: "wx" });
      for (const [i, v] of input.validators.entries()) {
        this.manager.progress = `正在准备验证者 ${i + 1} / ${input.validators.length}`;
        const home = join(root, `validator-${i + 1}`), ports = await allocatePorts(reserved);
        await cli(this.manager.executable, home, ["init", v.moniker, "--chain-id", input.chainId, "--fixed-economy"]);
        const peerId = await cli(this.manager.executable, home, ["comet", "show-node-id"]);
        const consensus = JSON.parse(await cli(this.manager.executable, home, ["comet", "show-validator"]));
        if (!/^[a-f0-9]{40}$/.test(peerId) || consensus["@type"] !== "/cosmos.crypto.ed25519.PubKey") throw new Error("节点公开身份无效。");
        nodes.push({ id: randomUUID(), name: `${input.name} · 验证者 ${i + 1}`, home, ports, peerId,
          groupId: id, role: "validator", chainId: input.chainId, account: v.owner });
        Object.assign(v, { peerId, p2pPort: ports.p2p, consensusKey: consensus.key });
      }
      const genesisPath = join(nodes[0].home, "config/genesis.json");
      const custom = customEconomyGenesis(await readFile(genesisPath, "utf8"), input);
      await writeFile(genesisPath, custom);
      for (const v of input.validators)
        await cli(this.manager.executable, nodes[0].home, ["genesis", "fund-validator", v.owner, v.stake]);
      const funded = applyGenesisGrants(await readFile(genesisPath, "utf8"), input.grants);
      await writeFile(genesisPath, funded);
      for (const node of nodes.slice(1)) await writeFile(join(node.home, "config/genesis.json"), funded);
      const plan = { format: "superfast-genesis-plan/v1", chainId: input.chainId, networkType: input.networkType,
        genesis: funded, initialSupply: input.initialSupply, budgets: input.budgets, grants: input.grants,
        governance: input.plannedGovernance, recipients: input.plannedRecipients, validators: input.validators };
      genesisValidatorPacket(plan, 0);
      const draft = { id, name: input.name, root, nodes, plan, signatures: nodes.map(() => null), status: "prepared" };
      this.validate(draft); this.wallets.requireUnlocked();
      this.drafts.push(draft);
      try { await this.persist(); } catch (e) { this.drafts.pop(); throw e; }
      return this.view(draft);
    } catch (e) {
      throw new Error(`${e.message} 已创建的文件保留在 ${root}。`);
    } finally { this.manager.progress = ""; }
  }
  async sign({ id, index, password }) {
    const d = this.find(id); await this.checkPaths(d);
    if (await readFile(join(d.nodes[0].home, "config/genesis.json"), "utf8") !== d.plan.genesis)
      throw new Error("创世文件已改变，请重新核对计划。");
    const packet = await signLocalGenesisValidator({ wallets: this.wallets, plan: d.plan, index, password });
    d.signatures[index] = packet; await this.persist(); return this.view(d);
  }
  export({ id, index }) {
    const d = this.find(id), packet = genesisValidatorPacket(d.plan, index);
    if (d.signatures[index]) packet.signature = d.signatures[index].signature;
    return { plan: d.plan, packet };
  }
  async import({ id, index, value }) {
    const d = this.find(id); await this.checkPaths(d);
    const expected = genesisValidatorPacket(d.plan, index), givenPlan = genesisValidatorPacket(value?.plan, index);
    if (expected.planHash !== givenPlan.planHash) throw new Error("签名文件的创世计划不一致。");
    signedGenesisValidator(d.plan, index, value?.packet);
    d.signatures[index] = value.packet; await this.persist(); return this.view(d);
  }
  async cancel(id) {
    const d = this.find(id); await this.checkPaths(d);
    await exactFile(join(d.root, "superfast-genesis-draft.json"), json({ plan: d.plan, signatures: d.signatures }));
    d.status = "cancelled"; await this.persist();
    return { root: d.root };
  }
  async finish(id) {
    const d = this.find(id); await this.checkPaths(d);
    if (d.signatures.some((s) => !s)) throw new Error("请先收齐所有验证者的钱包签名。");
    const registered = this.manager.profile.networks.find((n) => n.id === id);
    if (registered) {
      if (registered.chainId !== d.plan.chainId || d.nodes.some((n) => !this.manager.profile.nodes.some((x) => x.id === n.id && pathKey(x.home) === pathKey(n.home))))
        throw new Error("已登记的网络与创世草稿不一致。");
      d.status = "completed"; await this.persist(); return id;
    }
    this.manager.capacity(d.nodes.length);
    for (const [i, node] of d.nodes.entries()) {
      const peerId = await cli(this.manager.executable, node.home, ["comet", "show-node-id"]);
      const pub = JSON.parse(await cli(this.manager.executable, node.home, ["comet", "show-validator"]));
      if (peerId !== d.plan.validators[i].peerId || pub.key !== d.plan.validators[i].consensusKey)
        throw new Error("验证者节点身份已改变，请重新创建草稿。");
    }
    const work = join(d.root, ".genesis-collect");
    const workInfo = await lstat(work).catch((e) => e.code === "ENOENT" ? null : Promise.reject(e));
    if (!workInfo) await cli(this.manager.executable, work, ["init", "collector", "--chain-id", d.plan.chainId, "--fixed-economy"]);
    await directory(work);
    await exactFile(join(work, ".plan-hash"), genesisValidatorPacket(d.plan, 0).planHash);
    const workGenesis = join(work, "config/genesis.json");
    if (!(await lstat(workGenesis).catch((e) => e.code === "ENOENT" ? null : Promise.reject(e))))
      await cli(this.manager.executable, work, ["init", "collector", "--chain-id", d.plan.chainId, "--fixed-economy"]);
    await directory(join(work, "config"));
    await writeFile(workGenesis, d.plan.genesis);
    const gentxDir = join(work, "config/gentx");
    try { await mkdir(gentxDir); } catch (e) { if (e.code !== "EEXIST") throw e; }
    await directory(gentxDir);
    for (const [i, packet] of d.signatures.entries()) {
      const raw = signedGenesisValidator(d.plan, i, packet);
      const decoded = await cli(this.manager.executable, work, ["tx", "decode", b64(raw)]);
      await exactFile(join(gentxDir, `gentx-${i}.json`), decoded);
    }
    await cli(this.manager.executable, work, ["genesis", "collect-gentxs"]);
    await cli(this.manager.executable, work, ["genesis", "validate-genesis"]);
    const finalGenesis = await readFile(workGenesis, "utf8"), genesis = JSON.parse(finalGenesis);
    if (genesis.chain_id !== d.plan.chainId || genesis.app_state?.genutil?.gen_txs?.length !== d.nodes.length)
      throw new Error("签名后的创世文件与计划不一致。");
    const original = JSON.parse(d.plan.genesis), withoutSignatures = structuredClone(genesis);
    withoutSignatures.app_state.genutil.gen_txs = original.app_state.genutil.gen_txs;
    if (!isDeepStrictEqual(withoutSignatures, original)) throw new Error("签名后的创世配置与计划不一致。");
    for (const node of d.nodes) {
      const path = join(node.home, "config/genesis.json"), current = await readFile(path, "utf8");
      if (current !== d.plan.genesis && current !== finalGenesis) throw new Error("节点创世文件已改变，未覆盖该文件。");
    }
    for (const node of d.nodes) {
      await writeFile(join(node.home, "config/genesis.json"), finalGenesis);
      await configurePeers(node.home, peersOf(d.nodes, node.id));
    }
    const bundle = validateBundle({ format: networkFormat, name: d.name, chainId: d.plan.chainId,
      genesis: finalGenesis, genesisSHA256: sha256(finalGenesis), peers: peersOf(d.nodes).split(","),
      plannedGovernance: d.plan.governance, plannedRecipients: d.plan.recipients });
    const bundlePath = join(d.root, "superfast-network.json");
    const network = { id, name: d.name, chainId: d.plan.chainId, home: d.root, bundlePath,
      genesisSHA256: bundle.genesisSHA256, validatorCount: d.nodes.length, created: true,
      plannedGovernance: d.plan.governance, plannedRecipients: d.plan.recipients };
    await exactFile(bundlePath, json(bundle));
    await exactFile(join(d.root, "panel-network.json"), json({ network, nodes: d.nodes }));
    await exactFile(join(d.root, "superfast-genesis-draft.json"), json({ plan: d.plan, signatures: d.signatures }));
    await this.manager.save({ ...this.manager.profile, nodes: [...this.manager.profile.nodes, ...d.nodes], networks: [...this.manager.profile.networks, network] });
    d.status = "completed"; await this.persist(); return id;
  }
}
