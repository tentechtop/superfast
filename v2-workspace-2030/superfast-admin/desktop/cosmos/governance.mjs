import {
  createHash,
  createPublicKey,
  verify as verifyEd,
  randomUUID,
} from "node:crypto";
import { request } from "node:http";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fromBech32, toBech32 } from "@cosmjs/encoding";
import {
  getBytes,
  hexlify,
  keccak256,
  computeAddress,
  decodeBase58,
} from "ethers";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { parse } from "lossless-json";
import {
  TxBody,
  AuthInfo,
  SignDoc,
  TxRaw,
} from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { PubKey } from "cosmjs-types/cosmos/crypto/secp256k1/keys.js";
import { BaseAccount } from "cosmjs-types/cosmos/auth/v1beta1/auth.js";
import {
  QueryAccountRequest,
  QueryAccountResponse,
} from "cosmjs-types/cosmos/auth/v1beta1/query.js";
import {
  QueryBalanceRequest,
  QueryBalanceResponse,
} from "cosmjs-types/cosmos/bank/v1beta1/query.js";
import { BinaryWriter, BinaryReader } from "cosmjs-types/binary.js";
import { readComet } from "./node.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  QueryValidatorsRequest,
  QueryValidatorsResponse,
} from "cosmjs-types/cosmos/staking/v1beta1/query.js";

export const AUTHORITY = "superfast1nh0an4aqquj3cs8hrfjnj8y7hk6pu5j4r8vl32";
const AUTH_KEY = Buffer.from(
  decodeBase58("9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP")
    .toString(16)
    .padStart(64, "0"),
  "hex",
);
const ETH = "/cosmos.evm.crypto.v1.ethsecp256k1.PubKey",
  ED = "/cosmos.crypto.ed25519.PubKey",
  SECP = "/cosmos.crypto.secp256k1.PubKey";
const FORMAT = "superfast.cosmos.governance-signing/v1",
  FEE = "1000000000000000",
  GAS = 1000000n;
const sha = (bytes) => createHash("sha256").update(bytes).digest();
const b64 = (bytes) => Buffer.from(bytes).toString("base64"),
  un64 = (s) => {
    if (typeof s !== "string" || s.length > 2000000)
      throw new Error("签名数据格式无效。");
    const b = Buffer.from(s, "base64");
    if (b64(b) !== s) throw new Error("签名数据编码无效。");
    return b;
  };
export function address(value) {
  try {
    const decoded = fromBech32(value);
    if (
      decoded.prefix !== "superfast" ||
      decoded.data.length !== 20 ||
      decoded.data.every((b) => b === 0) ||
      toBech32("superfast", decoded.data) !== value
    )
      throw new Error();
    return value;
  } catch {
    throw new Error("请输入有效的 superfast 钱包地址。");
  }
}
export function validatePeriods(p) {
  if (
    !p ||
    Object.keys(p).sort().join() !== "voting_blocks,waiting_blocks" ||
    [p.voting_blocks, p.waiting_blocks].some(
      (n) => !Number.isInteger(n) || n < 1 || n > 10000000,
    )
  )
    throw new Error("投票和等待区块数须为 1–10,000,000 的整数。");
  return p;
}
export function validateIntent(i) {
  if (
    !i ||
    typeof i.title !== "string" ||
    !i.title.trim() ||
    Buffer.byteLength(i.title) > 240 ||
    typeof i.reason !== "string" ||
    !i.reason.trim() ||
    Buffer.byteLength(i.reason) > 4000
  )
    throw new Error(
      "请填写提案标题和原因，标题最多 240 字节、原因最多 4000 字节。",
    );
  const fields = {
    "release-budget": ["fund", "recipient", "amount"],
    "assign-beneficiary": ["fund", "recipient"],
    members: ["governors", "threshold"],
    periods: ["periods"],
    opinion: [],
  }[i.kind];
  if (
    !fields ||
    Object.keys(i).some(
      (k) => !["kind", "title", "reason", ...fields].includes(k),
    )
  )
    throw new Error("提案类型或字段无效。");
  if (i.kind === "periods") validatePeriods(i.periods);
  if (i.kind === "members") {
    if (
      !Array.isArray(i.governors) ||
      i.governors.length < 2 ||
      i.governors.length > 16 ||
      new Set(i.governors).size !== i.governors.length ||
      !Number.isInteger(i.threshold) ||
      i.threshold < 2 ||
      i.threshold > Math.min(i.governors.length, 11)
    )
      throw new Error("成员与门槛无效。");
    i.governors.forEach(address);
  }
  if (fields.includes("fund")) {
    address(i.recipient);
    const vesting = ["founder", "team"].includes(i.fund);
    if (
      i.kind === "assign-beneficiary"
        ? !vesting
        : vesting ||
          ![
            "community",
            "airdrop",
            "ecosystem",
            "network",
            "operations",
            "liquidity",
          ].includes(i.fund) ||
          !/^[1-9]\d{0,76}$/.test(i.amount)
    )
      throw new Error("资金用途或金额无效。");
  }
  return i;
}
function normalizeIntent(i) {
  return {
    ...i,
    ...(i.threshold ? { threshold: Number(i.threshold) } : {}),
    ...(i.periods
      ? {
          periods: {
            voting_blocks: Number(i.periods.voting_blocks),
            waiting_blocks: Number(i.periods.waiting_blocks),
          },
        }
      : {}),
  };
}
function encodeAction(m) {
  const w = BinaryWriter.create();
  for (const s of m.signers) w.uint32(10).string(s);
  w.uint32(18).string(m.action);
  if (m.fund) w.uint32(26).string(m.fund);
  if (m.recipient) w.uint32(34).string(m.recipient);
  if (m.amount) w.uint32(42).string(m.amount);
  if (m.nonce) w.uint32(48).uint64(BigInt(m.nonce));
  for (const s of m.governors || []) w.uint32(58).string(s);
  if (m.threshold) w.uint32(64).uint32(m.threshold);
  if (m.payload) w.uint32(74).string(JSON.stringify(m.payload));
  return w.finish();
}
function publicAddress(type, key) {
  if (type === ETH)
    return toBech32("superfast", getBytes(computeAddress(hexlify(key))));
  if (type === ED) return toBech32("superfast", sha(key).subarray(0, 20));
  if (type === SECP)
    return toBech32(
      "superfast",
      createHash("ripemd160").update(sha(key)).digest(),
    );
  throw new Error("不支持该钱包的公钥类型。");
}
function transaction(p) {
  const message = { ...p, signers: p.signers.map((s) => s.address) };
  return {
    body: b64(
      TxBody.encode(
        TxBody.fromPartial({
          messages: [
            {
              typeUrl: "/superfast.economy.v1.MsgExecute",
              value: encodeAction(message),
            },
          ],
          timeoutHeight: BigInt(p.timeoutHeight),
        }),
      ).finish(),
    ),
    auth: b64(
      AuthInfo.encode(
        AuthInfo.fromPartial({
          signerInfos: p.signers.map((s) => ({
            publicKey: {
              typeUrl: s.type,
              value: PubKey.encode({ key: un64(s.key) }).finish(),
            },
            modeInfo: { single: { mode: 1 } },
            sequence: BigInt(s.sequence),
          })),
          fee: { amount: [{ denom: "asfast", amount: FEE }], gasLimit: GAS },
        }),
      ).finish(),
    ),
  };
}
export function validateRecord(p) {
  const uint = (v) =>
    typeof v === "string" &&
    /^(0|[1-9][0-9]{0,19})$/.test(v) &&
    BigInt(v) <= 18446744073709551615n;
  if (
    !p ||
    typeof p.id !== "string" ||
    !/^[\da-f-]{36}$/.test(p.id) ||
    typeof p.nodeId !== "string" ||
    typeof p.chainId !== "string" ||
    !p.chainId ||
    p.chainId.length > 100 ||
    !/^[\da-f]{64}$/.test(p.genesisSHA256) ||
    !uint(p.timeoutHeight) ||
    !Array.isArray(p.signers) ||
    !p.signers.length ||
    p.signers.length > 11 ||
    !["prepared", "submitted", "confirmed", "rejected", "failed"].includes(
      p.status,
    )
  )
    throw new Error("治理记录格式无效。");
  if (new Set(p.signers.map((s) => s.address)).size !== p.signers.length)
    throw new Error("治理签名者重复。");
  for (const s of p.signers) {
    address(s.address);
    if (
      !uint(s.sequence) ||
      !uint(s.accountNumber) ||
      publicAddress(s.type, un64(s.key)) !== s.address
    )
      throw new Error("治理签名账户无效。");
  }
  if (p.action === "configure-governance") {
    if (
      p.signers.length !== 1 ||
      p.signers[0].address !== AUTHORITY ||
      p.signers[0].type !== ED ||
      p.signers[0].key !== b64(AUTH_KEY) ||
      p.fund ||
      p.recipient ||
      p.amount ||
      p.nonce ||
      !Array.isArray(p.governors) ||
      p.governors.length < 2 ||
      p.governors.length > 16 ||
      new Set(p.governors).size !== p.governors.length ||
      !Number.isInteger(p.threshold) ||
      p.threshold < 2 ||
      p.threshold > Math.min(p.governors.length, 11)
    )
      throw new Error("治理初始化授权或参数无效。");
    p.governors.forEach(address);
    if (p.payload) validatePeriods(p.payload);
  } else if (p.action === "assign-beneficiary") {
    if (
      p.fund !== "founder" ||
      p.amount ||
      !uint(p.nonce) ||
      p.governors?.length ||
      p.threshold ||
      p.signers.length < 2
    )
      throw new Error("创始人钱包绑定参数无效。");
    address(p.recipient);
  } else if (
    [
      "activate-governance",
      "propose",
      "vote",
      "cancel-proposal",
      "execute-proposal",
    ].includes(p.action)
  ) {
    if (
      p.fund ||
      p.recipient ||
      p.amount ||
      p.nonce ||
      p.governors?.length ||
      p.threshold
    )
      throw new Error("治理操作包含无关字段。");
    if (p.action === "activate-governance") validatePeriods(p.payload);
    else if (p.action === "propose") validateIntent(p.payload);
    else {
      if (
        !p.payload ||
        !uint(p.payload.id) ||
        p.payload.id === "0" ||
        !uint(p.payload.version) ||
        p.payload.version === "0" ||
        Object.keys(p.payload).some(
          (k) => !["id", "version", "choice"].includes(k),
        )
      )
        throw new Error("提案引用无效。");
      if (
        p.action === "vote"
          ? !["yes", "no", "abstain"].includes(p.payload.choice)
          : Boolean(p.payload.choice)
      )
        throw new Error("投票参数无效。");
      if (p.action === "execute-proposal") validateIntent(p.intent);
    }
    if (
      ["propose", "vote", "cancel-proposal"].includes(p.action) &&
      p.signers.length !== 1
    )
      throw new Error("此操作只能由一个成员签名。");
  } else if (p.action === "claim-vested") {
    if (
      !["founder", "team"].includes(p.fund) ||
      !uint(p.nonce) ||
      p.signers.length !== 1 ||
      p.recipient !== p.signers[0].address ||
      !/^[1-9]\d{0,76}$/.test(p.amount) ||
      p.governors?.length ||
      p.threshold ||
      p.payload
    )
      throw new Error("收益领取参数无效。");
  } else throw new Error("不允许的治理操作。");
  const expected = transaction(p);
  if (p.body !== expected.body || p.auth !== expected.auth)
    throw new Error("治理交易与显示的操作不一致，拒绝签名。");
  for (const s of p.signers)
    if (
      s.signature &&
      !verifySignature(
        s,
        SignDoc.encode({
          bodyBytes: un64(p.body),
          authInfoBytes: un64(p.auth),
          chainId: p.chainId,
          accountNumber: BigInt(s.accountNumber),
        }).finish(),
        s.signature,
      )
    )
      throw new Error("已保存的治理签名无效。");
  if (p.status !== "prepared" && !/^[\dA-F]{64}$/.test(p.hash))
    throw new Error("治理交易哈希无效。");
  return p;
}
export function verifySignature(signer, doc, signature) {
  const key = un64(signer.key),
    sig = un64(signature);
  if (sig.length !== 64 || publicAddress(signer.type, key) !== signer.address)
    return false;
  if (signer.type === ED)
    return verifyEd(
      null,
      doc,
      createPublicKey({
        key: Buffer.concat([
          Buffer.from("302a300506032b6570032100", "hex"),
          key,
        ]),
        format: "der",
        type: "spki",
      }),
      sig,
    );
  return secp256k1.verify(
    sig,
    signer.type === ETH ? getBytes(keccak256(doc)) : sha(doc),
    key,
    { prehash: false, lowS: true },
  );
}
export function cometCall(port, method, params) {
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !["abci_query", "broadcast_tx_sync", "tx", "tx_search"].includes(method)
  )
    throw new Error("不允许的治理 RPC 请求。");
  if (
    method === "tx_search" &&
    (!/^transfer\.(sender|recipient)='superfast1[a-z0-9]+'$/.test(
      params?.query,
    ) ||
      !/^[1-9]\d{0,4}$/.test(params?.page) ||
      params?.per_page !== "20" ||
      params?.order_by !== "desc" ||
      params?.prove !== false)
  )
    throw new Error("不允许的收支查询。");
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
    let finished = false;
    const finish = (err, result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      req.destroy();
      err ? reject(err) : resolve(result);
    };
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/",
        method: "POST",
        agent: false,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
      },
      (res) => {
        let size = 0;
        const chunks = [];
        res.on("data", (c) => {
          size += c.length;
          if (size > 3000000) finish(new Error("节点查询响应过大。"));
          else chunks.push(c);
        });
        res.on("error", () => finish(new Error("节点连接中断。")));
        res.on("end", () => {
          try {
            const r = JSON.parse(Buffer.concat(chunks));
            if (res.statusCode !== 200 || r.error || !r.result)
              throw new Error();
            finish(null, r.result);
          } catch {
            finish(new Error("节点查询未成功，请检查节点状态。"));
          }
        });
      },
    );
    const timer = setTimeout(
      () => finish(new Error("节点响应超时，请稍后刷新。")),
      5000,
    );
    req.on("error", () =>
      finish(new Error("无法连接节点，请先启动所选节点。")),
    );
    req.end(body);
  });
}
export class Governance {
  constructor({
    manager,
    wallets,
    dataDirectory,
    call = cometCall,
    status = readComet,
  }) {
    Object.assign(this, { manager, wallets, call, status });
    this.file = join(dataDirectory, "governance.json");
    this.records = [];
    this.drafts = [];
    this.memberNotes = [];
    this.observations = new Map();
  }
  async load() {
    try {
      const raw = await readFile(this.file, "utf8");
      if (raw.length > 4000000) throw new Error();
      const p = JSON.parse(raw);
      if (p.schema !== 1 || !Array.isArray(p.records) || p.records.length > 128)
        throw new Error();
      this.records = p.records.map(validateRecord);
      if (
        p.memberNotes &&
        (!Array.isArray(p.memberNotes) ||
          p.memberNotes.length > 256 ||
          p.memberNotes.some(
            (n) =>
              typeof n.chainId !== "string" ||
              typeof n.address !== "string" ||
              typeof n.name !== "string" ||
              (n.genesisSHA256 !== undefined && !/^[a-f0-9]{64}$/.test(n.genesisSHA256)) ||
              n.name.length > 40,
          ))
      )
        throw new Error();
      this.memberNotes = p.memberNotes || [];
      this.drafts = (p.drafts || []).map((d) => {
        if (d.genesisSHA256 !== undefined && !/^[a-f0-9]{64}$/.test(d.genesisSHA256))
          throw new Error();
        return {
          id: d.id,
          chainId: d.chainId,
          ...(d.genesisSHA256 === undefined ? {} : { genesisSHA256: d.genesisSHA256 }),
          intent: validateIntent(d.intent),
        };
      });
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error("治理记录无法读取，请保留数据检查配置。");
    }
  }
  async save() {
    const tmp = this.file + "." + randomUUID() + ".tmp";
    await writeFile(
      tmp,
      JSON.stringify(
        {
          schema: 1,
          records: this.records,
          drafts: this.drafts,
          memberNotes: this.memberNotes,
        },
        null,
        2,
      ),
      { flag: "wx" },
    );
    await rename(tmp, this.file);
  }
  record(id) {
    const p = this.records.find((r) => r.id === id);
    if (!p) throw new Error("治理操作不存在。");
    return validateRecord(p);
  }
  async node(id) {
    const n = this.manager.node(id),
      s = await this.status(n.ports.comet, "status");
    if (
      s.node_info?.network !== n.chainId ||
      (n.peerId && s.node_info.id !== n.peerId)
    )
      throw new Error("节点链身份不匹配。");
    return { ...n, height: BigInt(s.sync_info.latest_block_height) };
  }
  async query(n, path, bytes) {
    const r = (
      await this.call(n.ports.comet, "abci_query", {
        path,
        data: Buffer.from(bytes).toString("hex"),
        prove: false,
      })
    ).response;
    if (!r || Number(r.code || 0) !== 0)
      throw new Error("链上查询失败，账户可能尚未创建。");
    return un64(r.value);
  }
  async state(n, page = {}) {
    const q = BinaryWriter.create();
    if (page.beforeProposal) q.uint32(8).uint64(BigInt(page.beforeProposal));
    q.uint32(16).uint32(30);
    if (page.beforeEvent) q.uint32(24).uint64(BigInt(page.beforeEvent));
    const data = await this.query(
      n,
      "/superfast.economy.v1.Query/State",
      q.finish(),
    );
    const r = new BinaryReader(data);
    if (r.uint32() !== 10) throw new Error("经济状态格式无效。");
    const v = parse(r.string());
    if (!v.enabled || v.authority !== AUTHORITY)
      throw new Error("该网络未使用预期的固定经济规则。");
    const f = v.funds.find((f) => f.name === "founder");
    const plain = (value) =>
      value?.isLosslessNumber
        ? value.toString()
        : Array.isArray(value)
          ? value.map(plain)
          : value && typeof value === "object"
            ? Object.fromEntries(
                Object.entries(value).map(([k, x]) => [k, plain(x)]),
              )
            : value;
    return {
      governance: plain(v.governance) || null,
      proposals: plain(v.proposals || []),
      events: plain(v.events || []),
      nextProposal: String(v.next_proposal || 0),
      nextEvent: String(v.next_event || 0),
      funds: plain(v.funds),
      chainMillis: String(v.clock?.last_millis || 0),
      queryHeight: String(v.height || v.clock?.last_height || n.height),
      authority: v.authority,
      governors: v.governors || [],
      threshold: Number(String(v.threshold || 0)),
      founder: {
        beneficiary: f.beneficiary || "",
        allocation: String(f.allocation),
        spent: String(f.spent),
        nonce: String(f.nonce),
      },
      genesisMillis: String(v.genesis_millis),
    };
  }
  async account(n, who) {
    const any = QueryAccountResponse.decode(
      await this.query(
        n,
        "/cosmos.auth.v1beta1.Query/Account",
        QueryAccountRequest.encode({ address: who }).finish(),
      ),
    ).account;
    if (!any) throw new Error("签名账户尚未上链，请先转入手续费。");
    let bytes = any.value;
    if (any.typeUrl !== "/cosmos.auth.v1beta1.BaseAccount") {
      if (!/\.EthAccount$/.test(any.typeUrl))
        throw new Error("签名账户类型不支持。");
      const r = new BinaryReader(bytes);
      if (r.uint32() !== 10) throw new Error("账户格式无效。");
      bytes = r.bytes();
    }
    const a = BaseAccount.decode(bytes);
    if (a.address !== who) throw new Error("账户地址不一致。");
    return a;
  }
  async retirementSource(target) {
    const targetIdentity = await this.manager.networkIdentity(target, true);
    if (!targetIdentity)
      throw new Error("无法核验目标节点的创世文件，已阻止删除数据。");
    for (const candidate of this.manager.profile.nodes.filter(
      (n) => n.chainId === targetIdentity.chainId,
    )) {
      try {
        const identity = await this.manager.networkIdentity(candidate, true);
        if (!identity || identity.genesisSHA256 !== targetIdentity.genesisSHA256)
          continue;
        if (!candidate.peerId && !this.manager.controller(candidate.id).owned)
          continue;
        return await this.node(candidate.id);
      } catch {}
    }
    throw new Error(
      "需要此网络可核验身份的在线节点检查验证者状态；网络离线时仍可仅移除记录。",
    );
  }
  async legacyUnambiguous(chainId, genesisSHA256) {
    if (typeof this.manager.nodeGroups !== "function") return true;
    const groups = (await this.manager.nodeGroups()).filter((g) => g.chainId === chainId);
    return groups.length === 1 && groups[0].verified && groups[0].genesisSHA256 === genesisSHA256;
  }
  async verifyRetired(target) {
    // Ask the fixed node executable for its public consensus key; never open its private-key file in the panel.
    const { stdout } = await promisify(execFile)(
      this.manager.executable,
      ["comet", "show-validator", "--home", target.home],
      { windowsHide: true, timeout: 15000, maxBuffer: 20000 },
    );
    const publicKey = JSON.parse(stdout).key;
    if (
      typeof publicKey !== "string" ||
      Buffer.from(publicKey, "base64").length !== 32
    )
      throw new Error("无法核验节点共识公钥，已阻止删除数据。");
    const source = await this.retirementSource(target);
    let nextKey = new Uint8Array();
    for (let page = 0; page < 100; page++) {
      const result = QueryValidatorsResponse.decode(
        await this.query(
          source,
          "/cosmos.staking.v1beta1.Query/Validators",
          QueryValidatorsRequest.encode({
            status: "",
            pagination: {
              key: nextKey,
              offset: 0n,
              limit: 100n,
              countTotal: false,
              reverse: false,
            },
          }).finish(),
        ),
      );
      const match = result.validators.find(
        (v) =>
          v.consensusPubkey &&
          b64(PubKey.decode(v.consensusPubkey.value).key) === publicKey,
      );
      if (match && match.status !== 1)
        throw new Error(
          "此节点仍是活跃或解绑中的验证者，请先完成退出。删除文件不会退还质押。",
        );
      nextKey = result.pagination?.nextKey || new Uint8Array();
      if (!nextKey.length) return { height: String(source.height), publicKey };
    }
    throw new Error("验证者名单超出核验范围，已阻止删除数据。");
  }
  async overview(input) {
    const id = typeof input === "string" ? input : input.nodeId;
    const n = await this.node(id),
      state = await this.state(n, typeof input === "object" ? input : {}),
      source = await this.manager.deploymentSource(id),
      legacy = await this.legacyUnambiguous(n.chainId, source.genesisSHA256),
      key = `${n.chainId}:${source.genesisSHA256}`,
      matches = (item) => item.chainId === n.chainId &&
        (item.genesisSHA256 ? item.genesisSHA256 === source.genesisSHA256 : legacy);
    const previous = this.observations.get(key),
      observation = {
        height: BigInt(state.queryHeight),
        millis: BigInt(state.chainMillis),
      };
    let estimatedBlockMillis = null;
    if (
      previous &&
      observation.height > previous.height &&
      observation.millis > previous.millis
    ) {
      estimatedBlockMillis = String(
        (observation.millis - previous.millis) /
          (observation.height - previous.height),
      );
      this.observations.set(key, observation);
    } else if (!previous) this.observations.set(key, observation);
    return {
      chainId: n.chainId,
      nodeId: id,
      genesisSHA256: source.genesisSHA256,
      height: state.queryHeight,
      estimatedBlockMillis,
      ...state,
      drafts: this.drafts.filter(matches),
      memberNotes: this.memberNotes.filter(matches),
      unassignedLegacy: legacy ? 0 : [...this.drafts, ...this.memberNotes].filter((x) => x.chainId === n.chainId && !x.genesisSHA256).length,
      records: this.records
        .filter((r) => r.chainId === n.chainId && r.genesisSHA256 === source.genesisSHA256)
        .map((r) => this.view(r)),
    };
  }
  view(p) {
    return {
      id: p.id,
      chainId: p.chainId,
      action: p.action,
      recipient: p.recipient || "",
      governors: p.governors || [],
      threshold: p.threshold || 0,
      signers: p.signers.map((s) => ({
        address: s.address,
        signed: Boolean(s.signature),
      })),
      fee: "0.001",
      timeoutHeight: p.timeoutHeight,
      status: p.status,
      hash: p.hash || "",
      error: p.error || "",
      payload: p.payload || null,
      intent: p.intent || null,
      fund: p.fund || "",
      amount: p.amount || "",
    };
  }
  async saveDraft(v) {
    this.wallets.requireUnlocked();
    const chainId = this.manager.node(v.nodeId).chainId,
      { genesisSHA256 } = await this.manager.deploymentSource(v.nodeId),
      legacy = await this.legacyUnambiguous(chainId, genesisSHA256),
      matches = (d) => d.chainId === chainId && (d.genesisSHA256 ? d.genesisSHA256 === genesisSHA256 : legacy);
    if (v.remove)
      this.drafts = this.drafts.filter(
        (d) => !(d.id === v.id && matches(d)),
      );
    else {
      const intent = validateIntent(v.intent),
        existing = this.drafts.find(
          (d) => d.id === v.id && matches(d),
        );
      if (existing) { existing.intent = intent; existing.genesisSHA256 = genesisSHA256; }
      else {
        if (this.drafts.length >= 64)
          throw new Error("本机草稿已达 64 条上限。");
        this.drafts.push({ id: randomUUID(), chainId, genesisSHA256, intent });
      }
    }
    await this.save();
  }
  async saveMemberNote(v) {
    this.wallets.requireUnlocked();
    const chainId = this.manager.node(v.nodeId).chainId,
      { genesisSHA256 } = await this.manager.deploymentSource(v.nodeId),
      legacy = await this.legacyUnambiguous(chainId, genesisSHA256);
    const who = address(v.address),
      name = String(v.name || "").trim();
    if (name.length > 40 || /[\x00-\x1f]/.test(name))
      throw new Error("备注名限 40 个字符，不能包含控制字符。");
    const next = this.memberNotes.filter(
      (n) => !(n.chainId === chainId && n.address === who && (n.genesisSHA256 ? n.genesisSHA256 === genesisSHA256 : legacy)),
    );
    if (name) next.push({ chainId, genesisSHA256, address: who, name });
    if (next.length > 256) throw new Error("本机备注已达 256 条上限。");
    this.memberNotes = next;
    await this.save();
  }
  async historyExport(nodeId) {
    const n = await this.node(nodeId),
      initial = await this.state(n),
      events = [...initial.events];
    let beforeEvent = initial.nextEvent;
    while (beforeEvent !== "0" && events.length < 10000) {
      const page = await this.state(n, { beforeEvent });
      events.push(...page.events);
      beforeEvent = page.nextEvent;
    }
    return {
      format: "superfast.governance-history/v1",
      chainId: n.chainId,
      exportHeight: String(n.height),
      coverage: {
        fromHeight: initial.governance?.activated_height || null,
        throughEvent: initial.governance?.event_count || "0",
        complete: beforeEvent === "0",
        nextEvent: beforeEvent,
        note: "高度治理启用后的链上事件；更早的旧版操作不在此索引中。",
      },
      events,
    };
  }
  async prepare(v) {
    this.wallets.requireUnlocked();
    const n = await this.node(v.nodeId),
      s = await this.state(n),
      source = await this.manager.deploymentSource(v.nodeId);
    if (this.records.length >= 128) throw new Error("治理操作记录已达上限。");
    let m;
    if (v.action === "configure-governance") {
      if (s.governors.length) throw new Error("治理已经初始化，不能重复设置。");
      if (
        !Array.isArray(v.governors) ||
        v.governors.length < 2 ||
        v.governors.length > 16
      )
        throw new Error("请填写 2–16 个治理成员地址。");
      const governors = v.governors.map(address);
      if (
        new Set(governors).size !== governors.length ||
        !Number.isInteger(v.threshold) ||
        v.threshold < 2 ||
        v.threshold > Math.min(governors.length, 11)
      )
        throw new Error(
          "成员不能重复，签名门槛需在 2 至 min(成员数,11) 之间。",
        );
      m = {
        action: v.action,
        signers: [AUTHORITY],
        governors,
        threshold: v.threshold,
        ...(v.periods ? { payload: validatePeriods(v.periods) } : {}),
      };
    } else if (v.action === "assign-beneficiary") {
      if (s.governance) throw new Error("请通过资金页发起受益人绑定提案。");
      if (!s.governors.length) throw new Error("请先完成治理初始化。");
      if (s.founder.beneficiary)
        throw new Error("创始人收益钱包已经在链上绑定，不能重复设置。");
      if (
        !Array.isArray(v.signers) ||
        v.signers.length < s.threshold ||
        v.signers.length > 11 ||
        new Set(v.signers).size !== v.signers.length ||
        v.signers.some((a) => !s.governors.includes(a))
      )
        throw new Error("请选择达到门槛数量的不同治理成员。");
      m = {
        action: v.action,
        signers: v.signers,
        recipient: address(v.recipient),
        fund: "founder",
        nonce: s.founder.nonce,
      };
    } else {
      m = await this.operation(v, s, n);
    }
    const publicWallets = this.wallets.status().wallets,
      signers = [];
    for (const who of m.signers) {
      const a = await this.account(n, who),
        local = publicWallets.find((w) => w.address === who);
      let type = a.pubKey?.typeUrl,
        key = a.pubKey ? PubKey.decode(a.pubKey.value).key : undefined;
      if (who === AUTHORITY) {
        type = ED;
        key = AUTH_KEY;
      } else if (!key && local) {
        type = ETH;
        key = getBytes(local.publicKey);
      }
      if (!key)
        throw new Error(
          "治理成员尚未公开公钥，请先在本机恢复该钱包，或使用该钱包完成一次链上交易。",
        );
      if (publicAddress(type, key) !== who)
        throw new Error("签名公钥与地址不一致。");
      signers.push({
        address: who,
        type,
        key: b64(key),
        accountNumber: String(a.accountNumber),
        sequence: String(a.sequence),
        signature: "",
      });
    }
    const balance = QueryBalanceResponse.decode(
      await this.query(
        n,
        "/cosmos.bank.v1beta1.Query/Balance",
        QueryBalanceRequest.encode({
          address: m.signers[0],
          denom: "asfast",
        }).finish(),
      ),
    ).balance;
    if (BigInt(balance?.amount || 0) < BigInt(FEE))
      throw new Error("第一个签名账户需至少 0.001 SFAST 支付手续费。");
    const p = {
      id: randomUUID(),
      nodeId: n.id,
      chainId: n.chainId,
      genesisSHA256: source.genesisSHA256,
      ...m,
      signers,
      timeoutHeight: String(n.height + 200n),
      status: "prepared",
    };
    Object.assign(p, transaction(p));
    validateRecord(p);
    this.wallets.requireUnlocked();
    this.records.push(p);
    await this.save();
    return this.view(p);
  }
  doc(p, s) {
    return SignDoc.encode({
      bodyBytes: un64(p.body),
      authInfoBytes: un64(p.auth),
      chainId: p.chainId,
      accountNumber: BigInt(s.accountNumber),
    }).finish();
  }
  async operation(v, s, n) {
    const quorum = () => {
      if (
        !Array.isArray(v.signers) ||
        v.signers.length < s.threshold ||
        v.signers.length > 11 ||
        new Set(v.signers).size !== v.signers.length ||
        v.signers.some((a) => !s.governors.includes(a))
      )
        throw new Error("请选择达到门槛的不同治理成员，第一位支付手续费。");
      return v.signers;
    };
    if (v.action === "activate-governance") {
      if (s.governance) throw new Error("高度治理已经启用。");
      return {
        action: v.action,
        signers: quorum(),
        payload: validatePeriods(v.periods),
      };
    }
    if (v.action === "claim-vested") {
      const f = s.funds.find((f) => f.name === v.fund);
      if (
        !f ||
        !["founder", "team"].includes(f.name) ||
        !f.beneficiary ||
        v.signer !== f.beneficiary
      )
        throw new Error("只有已绑定的受益人可以领取。");
      if (!/^[1-9]\d{0,76}$/.test(v.amount))
        throw new Error("请输入正整数最小单位金额。");
      const elapsed =
        BigInt(s.chainMillis) - BigInt(s.genesisMillis) - 31536000000n;
      const vested =
        elapsed <= 0n
          ? 0n
          : (BigInt(f.allocation) *
              (elapsed > 94608000000n ? 94608000000n : elapsed)) /
            94608000000n;
      if (BigInt(v.amount) > vested - BigInt(f.spent))
        throw new Error("金额超过链上已解锁的可领取额度。");
      return {
        action: v.action,
        signers: [v.signer],
        fund: f.name,
        recipient: f.beneficiary,
        amount: v.amount,
        nonce: f.nonce,
      };
    }
    if (!s.governance) throw new Error("请先由当前治理成员签名启用高度治理。");
    if (v.action === "propose") {
      if (!s.governors.includes(v.signer))
        throw new Error("仅治理成员可以发起提案。");
      return {
        action: v.action,
        signers: [v.signer],
        payload: validateIntent(v.intent),
      };
    }
    if (
      !["vote", "cancel-proposal", "execute-proposal"].includes(v.action) ||
      !/^[1-9]\d{0,18}$/.test(String(v.proposalId))
    )
      throw new Error("不允许的治理操作。");
    const page = await this.state(n, {
      beforeProposal: String(BigInt(v.proposalId) + 1n),
    });
    const p = page.proposals.find((p) => p.id === String(v.proposalId));
    if (!p || p.version !== s.governance.version)
      throw new Error("提案不存在或治理版本已变化。");
    let signers;
    if (v.action === "execute-proposal") {
      if (p.status !== "passed" || n.height < BigInt(p.execute_height))
        throw new Error("提案未通过或尚未达到执行高度。");
      signers = quorum();
    } else {
      if (
        !s.governors.includes(v.signer) ||
        p.status !== "voting" ||
        n.height > BigInt(p.deadline)
      )
        throw new Error("当前钱包不能操作此提案。");
      if (
        v.action === "vote" &&
        (p.votes.some((x) => x.member === v.signer) ||
          !["yes", "no", "abstain"].includes(v.choice))
      )
        throw new Error("已投票或选项无效，已投票不能修改。");
      if (
        v.action === "cancel-proposal" &&
        (p.proposer !== v.signer || p.votes.length)
      )
        throw new Error("只有发起人能撤回尚未收到投票的提案。");
      signers = [v.signer];
    }
    return {
      action: v.action,
      signers,
      payload: {
        id: p.id,
        version: p.version,
        ...(v.action === "vote" ? { choice: v.choice } : {}),
      },
      ...(v.action === "execute-proposal"
        ? { intent: normalizeIntent(p.intent) }
        : {}),
    };
  }
  async fresh(p) {
    const n = await this.node(p.nodeId),
      source = await this.manager.deploymentSource(p.nodeId);
    if (
      n.chainId !== p.chainId ||
      source.genesisSHA256 !== p.genesisSHA256 ||
      n.height >= BigInt(p.timeoutHeight)
    )
      throw new Error("网络已变化或交易已过期，请重新准备操作。");
    const s = await this.state(n);
    if (
      p.action !== "configure-governance" &&
      p.action !== "assign-beneficiary"
    ) {
      const current = await this.operation(
        {
          action: p.action,
          signer: p.signers[0].address,
          signers: p.signers.map((s) => s.address),
          periods: p.payload,
          intent: p.payload,
          proposalId: p.payload?.id,
          choice: p.payload?.choice,
          fund: p.fund,
          amount: p.amount,
        },
        s,
        n,
      );
      if (
        JSON.stringify(current.payload) !== JSON.stringify(p.payload) ||
        JSON.stringify(current.intent) !== JSON.stringify(p.intent) ||
        (p.action === "claim-vested" && current.nonce !== p.nonce)
      )
        throw new Error("链上内容已变化，请重新准备。");
    } else if (
      p.action === "configure-governance"
        ? s.governors.length
        : s.governance ||
          s.founder.beneficiary ||
          s.founder.nonce !== p.nonce ||
          p.signers.some((a) => !s.governors.includes(a.address)) ||
          p.signers.length < s.threshold
    )
      throw new Error("链上权限或绑定状态已变化，请刷新后重新准备。");
    for (const signer of p.signers) {
      const a = await this.account(n, signer.address);
      if (
        String(a.accountNumber) !== signer.accountNumber ||
        String(a.sequence) !== signer.sequence
      )
        throw new Error("签名账户序号已变化，请重新准备操作。");
    }
    return n;
  }
  export(id) {
    this.wallets.requireUnlocked();
    const p = this.record(id);
    return {
      format: FORMAT,
      ...structuredClone(p),
      signDocs: p.signers.map((s) => ({
        address: s.address,
        bytes: b64(this.doc(p, s)),
      })),
    };
  }
  async sign(id, password) {
    const p = this.record(id);
    if (p.status !== "prepared")
      throw new Error("此操作已提交，不能重新签名。");
    await this.wallets.checkPassword(password);
    await this.fresh(p);
    this.wallets.requireUnlocked();
    const local = this.wallets.status().wallets;
    let count = 0;
    for (const s of p.signers)
      if (local.some((w) => w.address === s.address)) {
        s.signature = b64(
          this.wallets.signGovernance(s.address, this.doc(p, s)),
        );
        count++;
      }
    if (!count)
      throw new Error(
        "本机没有此操作需要的签名钱包，请导出签名文件并导入外部签名。",
      );
    await this.save();
    return this.view(p);
  }
  async import(id, value) {
    this.wallets.requireUnlocked();
    const p = this.record(id);
    if (p.status !== "prepared") throw new Error("此操作已提交。");
    if (
      value.format !== FORMAT ||
      value.id !== p.id ||
      value.chainId !== p.chainId ||
      value.body !== p.body ||
      value.auth !== p.auth ||
      !Array.isArray(value.signers) ||
      value.signers.length !== p.signers.length
    )
      throw new Error("导入文件与当前待签名交易不一致。");
    await this.fresh(p);
    const signatures = p.signers.map((s, i) => {
      const v = value.signers[i];
      if (
        v.address !== s.address ||
        v.key !== s.key ||
        v.type !== s.type ||
        v.accountNumber !== s.accountNumber ||
        v.sequence !== s.sequence
      )
        throw new Error("签名者信息被修改。");
      if (v.signature && !verifySignature(s, this.doc(p, s), v.signature))
        throw new Error("签名校验失败。");
      return v.signature || s.signature;
    });
    for (const [i, s] of p.signers.entries()) s.signature = signatures[i];
    await this.save();
    return this.view(p);
  }
  async receive(nodeId, value) {
    this.wallets.requireUnlocked();
    if (value?.format !== FORMAT || value.status !== "prepared")
      throw new Error("只能导入尚未提交的固定治理交易包。");
    // The transport's source node ID has no local authority; bind to the explicitly selected local network.
    const { format, signDocs, ...fields } = structuredClone(value);
    const p = validateRecord({ ...fields, nodeId });
    await this.fresh(p);
    if (this.records.some((r) => r.id === p.id))
      return this.import(p.id, value);
    if (this.records.length >= 128) throw new Error("治理操作记录已达上限。");
    this.wallets.requireUnlocked();
    this.records.push(p);
    await this.save();
    return this.view(p);
  }
  async archive(id) {
    this.wallets.requireUnlocked();
    const p = this.record(id);
    if (p.status === "submitted")
      throw new Error("结果未知的交易不能归档，请先查询确认结果。");
    if (
      p.status === "prepared" &&
      (await this.node(p.nodeId)).height < BigInt(p.timeoutHeight)
    )
      throw new Error("待签交易尚未过期，暂不能归档。");
    const directory = join(dirname(this.file), "governance-archive");
    await mkdir(directory, { recursive: true });
    const path = join(directory, p.id + ".json"),
      content = JSON.stringify(this.export(id), null, 2);
    try {
      await writeFile(path, content, { flag: "wx" });
    } catch (e) {
      if (e.code !== "EEXIST" || (await readFile(path, "utf8")) !== content)
        throw e;
    }
    this.records = this.records.filter((r) => r.id !== id);
    await this.save();
  }
  async submit(id) {
    this.wallets.requireUnlocked();
    const p = this.record(id);
    if (p.status !== "prepared") return this.receipt(id);
    const n = await this.fresh(p);
    this.wallets.requireUnlocked();
    if (
      p.signers.some(
        (s) => !s.signature || !verifySignature(s, this.doc(p, s), s.signature),
      )
    )
      throw new Error("签名尚未齐全或签名无效。");
    const raw = TxRaw.encode({
      bodyBytes: un64(p.body),
      authInfoBytes: un64(p.auth),
      signatures: p.signers.map((s) => un64(s.signature)),
    }).finish();
    p.hash = sha(raw).toString("hex").toUpperCase();
    p.status = "submitted";
    await this.save();
    const r = await this.call(n.ports.comet, "broadcast_tx_sync", {
      tx: b64(raw),
    });
    if (Number(r.code || 0) !== 0) {
      p.status = "rejected";
      p.error = "节点拒绝此交易，请检查费用、签名与账户状态。";
      await this.save();
    }
    return this.view(p);
  }
  async receipt(id) {
    this.wallets.requireUnlocked();
    const p = this.record(id);
    if (p.status !== "submitted") return this.view(p);
    const n = await this.node(p.nodeId);
    let r;
    try {
      r = await this.call(n.ports.comet, "tx", {
        hash: Buffer.from(p.hash, "hex").toString("base64"),
        prove: false,
      });
    } catch {
      return this.view(p);
    }
    if (String(r.hash).toUpperCase() !== p.hash)
      throw new Error("交易查询哈希不匹配。");
    p.status = Number(r.tx_result?.code || 0) === 0 ? "confirmed" : "failed";
    if (p.status === "failed")
      p.error = "交易已上链但执行失败，请刷新状态后重新准备。";
    await this.save();
    return this.view(p);
  }
}
