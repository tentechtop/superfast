import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fromBech32, toBech32 } from "@cosmjs/encoding";
import { getAddress, getBytes, computeAddress, hexlify } from "ethers";
import {
  TxBody,
  AuthInfo,
  SignDoc,
  TxRaw,
} from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { PubKey } from "cosmjs-types/cosmos/crypto/secp256k1/keys.js";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx.js";
import {
  MsgDelegate,
  MsgUndelegate,
  MsgCreateValidator,
} from "cosmjs-types/cosmos/staking/v1beta1/tx.js";
import {
  MsgWithdrawDelegatorReward,
  MsgWithdrawValidatorCommission,
  MsgSetWithdrawAddress,
} from "cosmjs-types/cosmos/distribution/v1beta1/tx.js";
import * as bank from "cosmjs-types/cosmos/bank/v1beta1/query.js";
import * as staking from "cosmjs-types/cosmos/staking/v1beta1/query.js";
import * as distribution from "cosmjs-types/cosmos/distribution/v1beta1/query.js";
import { verifySignature } from "./governance.mjs";

const DENOM = "asfast",
  UNIT = 10n ** 18n,
  FEE = "1000000000000000",
  GAS = 1000000n;
const ETH = "/cosmos.evm.crypto.v1.ethsecp256k1.PubKey";
const b64 = (v) => Buffer.from(v).toString("base64"),
  bytes = (v) => Buffer.from(v, "base64");
const hash = (v) => createHash("sha256").update(v).digest("hex").toUpperCase();
const json = (v) =>
  JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x), 2);
export function sfastUnits(text) {
  if (
    typeof text !== "string" ||
    !/^(0|[1-9]\d{0,40})(\.\d{1,18})?$/.test(text)
  )
    throw new Error("金额最多 18 位小数，不接受科学计数法。");
  const [a, b = ""] = text.split(".");
  return String(BigInt(a) * UNIT + BigInt(b.padEnd(18, "0")));
}
export function walletAddress(value, prefix = "superfast") {
  if (typeof value !== "string") throw new Error("地址无效。");
  try {
    const a =
      prefix === "superfast" && value.startsWith("0x")
        ? { prefix, data: getBytes(getAddress(value)) }
        : fromBech32(value);
    if (
      a.prefix !== prefix ||
      a.data.length !== 20 ||
      a.data.every((x) => x === 0)
    )
      throw new Error();
    return toBech32(prefix, a.data);
  } catch {
    throw new Error(
      prefix === "superfast"
        ? "请填写有效的 superfast 或 Ethereum 收款地址。"
        : "请填写有效的 superfastvaloper 验证者地址。",
    );
  }
}
const operator = (a) => toBech32("superfastvaloper", fromBech32(a).data);
const coin = (amount) => ({ denom: DENOM, amount });
// SDK LegacyDec's protobuf bytes contain 18 decimal atomics, not a floating point SFAST value.
const decCoins = (coins) =>
  String(BigInt(coins?.find((c) => c.denom === DENOM)?.amount || "0") / UNIT);
export const operationNames = {
  send: "转账",
  self: "追加自质押",
  delegate: "委托质押",
  undelegate: "撤回委托",
  rewards: "领取委托收益",
  commission: "领取验证者佣金",
  "withdraw-address": "修改收益到账地址",
  validator: "注册验证者",
};
function message(i) {
  const amount = coin(i.amount),
    delegatorAddress = walletAddress(i.sender),
    validatorAddress = i.validator;
  let codec, value;
  switch (i.action) {
    case "send":
      codec = MsgSend;
      value = {
        fromAddress: delegatorAddress,
        toAddress: walletAddress(i.recipient),
        amount: [amount],
      };
      break;
    case "self":
    case "delegate":
      codec = MsgDelegate;
      value = {
        delegatorAddress,
        validatorAddress: walletAddress(validatorAddress, "superfastvaloper"),
        amount,
      };
      break;
    case "undelegate":
      codec = MsgUndelegate;
      value = {
        delegatorAddress,
        validatorAddress: walletAddress(validatorAddress, "superfastvaloper"),
        amount,
      };
      break;
    case "rewards":
      codec = MsgWithdrawDelegatorReward;
      value = {
        delegatorAddress,
        validatorAddress: walletAddress(validatorAddress, "superfastvaloper"),
      };
      break;
    case "commission":
      codec = MsgWithdrawValidatorCommission;
      value = { validatorAddress: operator(delegatorAddress) };
      break;
    case "withdraw-address":
      codec = MsgSetWithdrawAddress;
      value = {
        delegatorAddress,
        withdrawAddress: walletAddress(i.recipient),
      };
      break;
    case "validator":
      codec = MsgCreateValidator;
      value = {
        description: {
          moniker: i.moniker,
          identity: "",
          website: "",
          securityContact: "",
          details: "",
        },
        commission: {
          rate: i.rate,
          maxRate: i.maxRate,
          maxChangeRate: i.maxChangeRate,
        },
        minSelfDelegation: i.minSelf,
        delegatorAddress,
        validatorAddress: operator(delegatorAddress),
        pubkey: {
          typeUrl: "/cosmos.crypto.ed25519.PubKey",
          value: PubKey.encode({ key: bytes(i.consensusKey) }).finish(),
        },
        value: amount,
      };
      break;
    default:
      throw new Error("不允许的钱包交易类型。");
  }
  return { typeUrl: codec.typeUrl, value: codec.encode(value).finish() };
}
function encoded(p) {
  return {
    body: b64(
      TxBody.encode(
        TxBody.fromPartial({
          messages: [message(p.intent)],
          timeoutHeight: BigInt(p.timeoutHeight),
        }),
      ).finish(),
    ),
    auth: b64(
      AuthInfo.encode(
        AuthInfo.fromPartial({
          signerInfos: [
            {
              publicKey: {
                typeUrl: ETH,
                value: PubKey.encode({ key: bytes(p.key) }).finish(),
              },
              modeInfo: { single: { mode: 1 } },
              sequence: BigInt(p.sequence),
            },
          ],
          fee: { amount: [coin(FEE)], gasLimit: GAS },
        }),
      ).finish(),
    ),
  };
}
const signDoc = (p) =>
  SignDoc.encode({
    bodyBytes: bytes(p.body),
    authInfoBytes: bytes(p.auth),
    chainId: p.chainId,
    accountNumber: BigInt(p.accountNumber),
  }).finish();
function validate(p) {
  if (
    !p ||
    !/^[a-f\d-]{36}$/.test(p.id) ||
    !["prepared", "submitted", "confirmed", "failed", "rejected"].includes(
      p.status,
    ) ||
    !/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/.test(p.chainId) ||
    !/^[a-f\d]{64}$/i.test(p.genesisSHA256)
  )
    throw new Error("钱包交易记录无效。");
  for (const k of ["timeoutHeight", "sequence", "accountNumber"])
    if (!/^(0|[1-9]\d{0,19})$/.test(p[k]) || BigInt(p[k]) > 2n ** 64n - 1n)
      throw new Error("交易序号无效。");
  if (
    toBech32("superfast", getBytes(computeAddress(hexlify(bytes(p.key))))) !==
    p.intent.sender
  )
    throw new Error("交易公钥不匹配。");
  if (
    ["send", "self", "delegate", "undelegate", "validator"].includes(
      p.intent.action,
    ) &&
    !/^[1-9]\d{0,76}$/.test(p.intent.amount)
  )
    throw new Error("交易金额无效。");
  const expected = encoded(p);
  if (p.body !== expected.body || p.auth !== expected.auth)
    throw new Error("交易内容与确认摘要不一致。");
  if (
    p.signature &&
    !verifySignature(
      { type: ETH, key: p.key, address: p.intent.sender },
      signDoc(p),
      p.signature,
    )
  )
    throw new Error("交易签名无效。");
  if (p.status !== "prepared") {
    const raw = TxRaw.encode({
      bodyBytes: bytes(p.body),
      authInfoBytes: bytes(p.auth),
      signatures: [bytes(p.signature)],
    }).finish();
    if (hash(raw) !== p.hash) throw new Error("交易哈希不匹配。");
  }
  return p;
}
export class WalletTransactions {
  constructor({ governance, wallets, dataDirectory }) {
    this.chain = governance;
    this.wallets = wallets;
    this.directory = dataDirectory;
    this.file = join(dataDirectory, "wallet-transactions.json");
    this.records = [];
  }
  async load() {
    try {
      const raw = await readFile(this.file, "utf8");
      if (raw.length > 4000000) throw new Error();
      const p = JSON.parse(raw);
      if (p.schema !== 1 || !Array.isArray(p.records) || p.records.length > 256)
        throw new Error();
      this.records = p.records.map(validate);
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error("钱包交易记录损坏，请保留原文件检查。");
    }
  }
  async save() {
    const tmp = this.file + "." + randomUUID() + ".tmp";
    await writeFile(tmp, json({ schema: 1, records: this.records }), {
      flag: "wx",
    });
    await rename(tmp, this.file);
  }
  wallet(id) {
    this.wallets.requireUnlocked();
    const w = this.wallets.status().wallets.find((w) => w.id === id);
    if (!w) throw new Error("钱包不存在。");
    return w;
  }
  async query(n, namespace, method, input = {}) {
    const group = { bank, staking, distribution }[namespace];
    return group["Query" + method + "Response"].decode(
      await this.chain.query(
        n,
        `/cosmos.${namespace}.v1beta1.Query/${method}`,
        group["Query" + method + "Request"].encode(input).finish(),
      ),
    );
  }
  async pages(n, namespace, method, input, field) {
    let key = new Uint8Array(),
      out = [];
    for (let page = 0; page < 100; page++) {
      const r = await this.query(n, namespace, method, {
        ...input,
        pagination: {
          key,
          offset: 0n,
          limit: 100n,
          countTotal: false,
          reverse: false,
        },
      });
      out.push(...r[field]);
      key = r.pagination?.nextKey || new Uint8Array();
      if (!key.length) return out;
    }
    throw new Error("查询条目超出范围，请使用专门的链数据工具。");
  }
  async overview({ nodeId, walletId }) {
    const w = this.wallet(walletId),
      n = await this.chain.node(nodeId),
      source = await this.chain.manager.deploymentSource(nodeId);
    const [
      balance,
      spendable,
      delegations,
      unbonding,
      rewards,
      withdraw,
      params,
      validators,
    ] = await Promise.all([
      this.query(n, "bank", "Balance", { address: w.address, denom: DENOM }),
      this.query(n, "bank", "SpendableBalanceByDenom", {
        address: w.address,
        denom: DENOM,
      }),
      this.pages(
        n,
        "staking",
        "DelegatorDelegations",
        { delegatorAddr: w.address },
        "delegationResponses",
      ),
      this.pages(
        n,
        "staking",
        "DelegatorUnbondingDelegations",
        { delegatorAddr: w.address },
        "unbondingResponses",
      ),
      this.query(n, "distribution", "DelegationTotalRewards", {
        delegatorAddress: w.address,
      }),
      this.query(n, "distribution", "DelegatorWithdrawAddress", {
        delegatorAddress: w.address,
      }),
      this.query(n, "staking", "Params"),
      this.pages(n, "staking", "Validators", { status: "" }, "validators"),
    ]);
    const own = validators.find(
      (v) => v.operatorAddress === operator(w.address),
    );
    const commission = own
      ? await this.query(n, "distribution", "ValidatorCommission", {
          validatorAddress: own.operatorAddress,
        })
      : null;
    return {
      nodeId,
      walletId,
      chainId: n.chainId,
      genesisSHA256: source.genesisSHA256,
      height: String(n.height),
      address: w.address,
      ethereum: w.ethereum,
      balance: balance.balance?.amount || "0",
      spendable: spendable.balance?.amount || "0",
      fee: FEE,
      delegated: String(
        delegations.reduce((n, d) => n + BigInt(d.balance?.amount || 0), 0n),
      ),
      unbondingTotal: String(
        unbonding.reduce(
          (n, u) =>
            n + u.entries.reduce((sum, e) => sum + BigInt(e.balance), 0n),
          0n,
        ),
      ),
      delegations: delegations.map((d) => ({
        validator: d.delegation.validatorAddress,
        amount: d.balance.amount,
        rewards: decCoins(
          rewards.rewards.find(
            (r) => r.validatorAddress === d.delegation.validatorAddress,
          )?.reward,
        ),
      })),
      unbonding: unbonding.flatMap((u) =>
        u.entries.map((e) => ({
          validator: u.validatorAddress,
          amount: e.balance,
          completionTime: e.completionTime
            ? new Date(Number(e.completionTime.seconds) * 1000).toISOString()
            : "",
          height: String(e.creationHeight),
        })),
      ),
      rewards: decCoins(rewards.total),
      commission: decCoins(commission?.commission?.commission),
      withdrawAddress: withdraw.withdrawAddress || w.address,
      ownValidator: own?.operatorAddress || "",
      unbondingSeconds: String(params.params.unbondingTime.seconds),
      minCommissionRate: params.params.minCommissionRate,
      validators: validators.map((v) => ({
        address: v.operatorAddress,
        name: v.description.moniker,
        status: v.status,
        jailed: v.jailed,
        commission: v.commission.commissionRates.rate,
        tokens: v.tokens,
        minSelf: v.minSelfDelegation,
        consensusKey: v.consensusPubkey
          ? b64(PubKey.decode(v.consensusPubkey.value).key)
          : "",
      })),
      records: this.records
        .filter((p) => p.chainId === n.chainId && p.genesisSHA256 === source.genesisSHA256 && p.intent.sender === w.address)
        .map((p) => this.view(p)),
    };
  }
  async intent(value, overview) {
    const allowed = [
      "nodeId",
      "walletId",
      "action",
      "recipient",
      "validator",
      "amount",
      "validatorNodeId",
      "moniker",
      "commission",
      "maxCommission",
      "maxChange",
      "minSelf",
    ];
    if (
      Object.keys(value).some((k) => !allowed.includes(k)) ||
      !operationNames[value.action]
    )
      throw new Error("不允许的钱包交易字段。");
    const i = { action: value.action, sender: overview.address };
    if (
      ["send", "self", "delegate", "undelegate", "validator"].includes(i.action)
    ) {
      i.amount = sfastUnits(value.amount);
      if (BigInt(i.amount) <= 0n) throw new Error("金额必须大于零。");
    }
    if (
      BigInt(overview.spendable) <
      BigInt(FEE) +
        (["send", "self", "delegate", "validator"].includes(i.action)
          ? BigInt(i.amount)
          : 0n)
    )
      throw new Error("可用余额不足以支付金额和手续费。");
    if (i.action === "send") {
      i.recipient = walletAddress(value.recipient.trim());
      if (i.recipient === i.sender) throw new Error("收款地址与当前钱包相同。");
    }
    if (i.action === "withdraw-address") {
      i.recipient = walletAddress(String(value.recipient || "").trim());
      i.previousRecipient = walletAddress(overview.withdrawAddress);
      if (i.recipient === i.previousRecipient)
        throw new Error("新的收益到账地址与当前地址相同。");
    }
    if (["self", "delegate", "undelegate", "rewards"].includes(i.action)) {
      i.validator =
        i.action === "self"
          ? operator(i.sender)
          : walletAddress(value.validator, "superfastvaloper");
      const v = overview.validators.find((v) => v.address === i.validator);
      if (!v) throw new Error("验证者不存在。");
      if (
        ["self", "delegate"].includes(i.action) &&
        (v.jailed || v.status !== 3)
      )
        throw new Error("当前验证者未处于正常参与共识状态，请选择其他验证者。");
      const d = overview.delegations.find((d) => d.validator === i.validator);
      if (
        i.action === "undelegate" &&
        (!d || BigInt(i.amount) > BigInt(d.amount))
      )
        throw new Error("撤回金额超过当前委托。");
      if (
        i.action === "undelegate" &&
        i.validator === overview.ownValidator &&
        BigInt(d.amount) - BigInt(i.amount) < BigInt(v.minSelf)
      )
        throw new Error(
          "撤回后低于最小自质押会导致验证者退出；请先完成单独的验证者退役流程。",
        );
      if (i.action === "rewards" && (!d || BigInt(d.rewards) <= 0n))
        throw new Error("此委托暂无可领取的整单位收益。");
    }
    if (
      i.action === "commission" &&
      (!overview.ownValidator || BigInt(overview.commission) <= 0n)
    )
      throw new Error("当前钱包没有可领取的验证者佣金。");
    if (["rewards", "commission"].includes(i.action))
      i.recipient = overview.withdrawAddress;
    if (i.action === "validator") {
      if (overview.ownValidator)
        throw new Error("当前钱包已经注册验证者，请使用追加自质押。");
      const node = await this.chain.node(value.validatorNodeId);
      if (node.chainId !== overview.chainId || node.role === "validator")
        throw new Error("请选择同网络已同步的普通节点。");
      const status = await this.chain.status(node.ports.comet, "status");
      if (status.sync_info.catching_up)
        throw new Error("节点仍在同步，请完成同步后注册。");
      const source = await this.chain.manager.deploymentSource(overview.nodeId),
        target = await this.chain.manager.deploymentSource(node.id);
      if (source.genesisSHA256 !== target.genesisSHA256)
        throw new Error("目标节点的创世标识与当前网络不一致。");
      const { stdout } = await promisify(execFile)(
        this.chain.manager.executable,
        ["comet", "show-validator", "--home", node.home],
        { windowsHide: true, timeout: 15000, maxBuffer: 20000 },
      );
      const publicKey = JSON.parse(stdout);
      if (
        publicKey["@type"] !== "/cosmos.crypto.ed25519.PubKey" ||
        bytes(publicKey.key).length !== 32 ||
        overview.validators.some((v) => v.consensusKey === publicKey.key)
      )
        throw new Error("节点共识公钥无效或已注册。");
      i.consensusKey = publicKey.key;
      i.validatorNodeId = node.id;
      i.moniker = String(value.moniker || "").trim();
      if (!i.moniker || Buffer.byteLength(i.moniker) > 70)
        throw new Error("验证者名称限 70 字节。");
      const rate = (text) => {
        const n = BigInt(sfastUnits(text));
        if (n > 100n * UNIT) throw new Error("佣金比例范围为 0–100%。");
        return String(n / 100n);
      };
      i.rate = rate(value.commission);
      i.maxRate = rate(value.maxCommission);
      i.maxChangeRate = rate(value.maxChange);
      if (
        BigInt(i.rate) > BigInt(i.maxRate) ||
        BigInt(i.maxChangeRate) > BigInt(i.maxRate) ||
        BigInt(i.rate) < BigInt(overview.minCommissionRate)
      )
        throw new Error("佣金须符合链上最低佣金、最高佣金与每日调整上限。");
      i.minSelf = sfastUnits(value.minSelf);
      if (BigInt(i.minSelf) < UNIT || BigInt(i.amount) < BigInt(i.minSelf))
        throw new Error("最小自质押至少 1 SFAST，初始质押不能低于该值。");
    }
    return i;
  }
  async prepare(v) {
    const w = this.wallet(v.walletId);
    if (this.wallets.status().activeId !== w.id)
      throw new Error("请先将付款钱包设为当前钱包。");
    if (this.records.length >= 256)
      throw new Error("本机交易包已达 256 条，请先归档已完成记录。");
    const o = await this.overview(v),
      intent = await this.intent(v, o),
      n = await this.chain.node(v.nodeId),
      a = await this.chain.account(n, w.address),
      source = await this.chain.manager.deploymentSource(v.nodeId);
    const p = {
      id: randomUUID(),
      walletId: w.id,
      nodeId: n.id,
      chainId: n.chainId,
      genesisSHA256: source.genesisSHA256,
      intent,
      accountNumber: String(a.accountNumber),
      sequence: String(a.sequence),
      timeoutHeight: String(n.height + 200n),
      key: b64(getBytes(w.publicKey)),
      status: "prepared",
      createdAt: new Date().toISOString(),
    };
    Object.assign(p, encoded(p));
    validate(p);
    this.wallets.requireUnlocked();
    this.records.push(p);
    await this.save();
    return this.view(p);
  }
  view(p) {
    return {
      id: p.id,
      walletId: p.walletId,
      nodeId: p.nodeId,
      chainId: p.chainId,
      intent: p.intent,
      status: p.status,
      hash: p.hash || "",
      error: p.error || "",
      fee: FEE,
      timeoutHeight: p.timeoutHeight,
      createdAt: p.createdAt,
    };
  }
  record(id) {
    const p = this.records.find((r) => r.id === id);
    if (!p) throw new Error("交易不存在。");
    return validate(p);
  }
  async submit({ id, password }) {
    const p = this.record(id);
    if (p.status !== "prepared") return this.receipt(id);
    await this.wallets.checkPassword(password);
    const w = this.wallet(p.walletId);
    if (this.wallets.status().activeId !== w.id)
      throw new Error("当前钱包已切换，请返回原钱包核对交易。");
    const n = await this.chain.node(p.nodeId),
      source = await this.chain.manager.deploymentSource(p.nodeId),
      a = await this.chain.account(n, w.address);
    if (
      n.chainId !== p.chainId ||
      source.genesisSHA256 !== p.genesisSHA256 ||
      n.height >= BigInt(p.timeoutHeight) ||
      String(a.accountNumber) !== p.accountNumber ||
      String(a.sequence) !== p.sequence
    )
      throw new Error("网络、账户序号或有效高度已变化，请重新准备。");
    const o = await this.overview({ nodeId: p.nodeId, walletId: p.walletId });
    const i = p.intent,
      v = {
        nodeId: p.nodeId,
        walletId: p.walletId,
        action: i.action,
        validator: i.validator,
        recipient: i.recipient,
        amount: i.amount
          ? `${BigInt(i.amount) / UNIT}.${(BigInt(i.amount) % UNIT).toString().padStart(18, "0")}`
          : undefined,
      };
    if (i.action === "validator")
      Object.assign(v, {
        validatorNodeId: i.validatorNodeId,
        moniker: i.moniker,
        minSelf: `${BigInt(i.minSelf) / UNIT}.${(BigInt(i.minSelf) % UNIT).toString().padStart(18, "0")}`,
        ...Object.fromEntries(
          [
            ["commission", "rate"],
            ["maxCommission", "maxRate"],
            ["maxChange", "maxChangeRate"],
          ].map(([k, f]) => [
            k,
            `${(BigInt(i[f]) * 100n) / UNIT}.${((BigInt(i[f]) * 100n) % UNIT).toString().padStart(18, "0")}`,
          ]),
        ),
      });
    if (json(await this.intent(v, o)) !== json(i))
      throw new Error("链上状态或收益到账地址已变化，请重新准备。");
    this.wallets.requireUnlocked();
    p.signature = b64(this.wallets.signGovernance(w.address, signDoc(p)));
    const raw = TxRaw.encode({
      bodyBytes: bytes(p.body),
      authInfoBytes: bytes(p.auth),
      signatures: [bytes(p.signature)],
    }).finish();
    p.hash = hash(raw);
    p.status = "submitted";
    await this.save();
    this.wallets.requireUnlocked();
    const r = await this.chain.call(n.ports.comet, "broadcast_tx_sync", {
      tx: b64(raw),
    });
    if (Number(r.code || 0) !== 0) {
      p.status = "rejected";
      p.error =
        "节点拒绝交易，未确认成功。请刷新余额、费用及账户状态后重新准备。";
      await this.save();
    }
    return this.view(p);
  }
  async receipt(id) {
    const p = this.record(id);
    this.wallets.requireUnlocked();
    if (p.status !== "submitted") {
      if (p.status === "confirmed") await this.markValidator(p);
      return this.view(p);
    }
    const n = await this.chain.node(p.nodeId);
    let r;
    try {
      r = await this.chain.call(n.ports.comet, "tx", {
        hash: b64(Buffer.from(p.hash, "hex")),
        prove: false,
      });
    } catch {
      return this.view(p);
    }
    if (String(r.hash).toUpperCase() !== p.hash)
      throw new Error("交易哈希不一致。");
    p.status = Number(r.tx_result?.code || 0) === 0 ? "confirmed" : "failed";
    if (p.status === "failed")
      p.error = "交易已上链但执行失败；手续费可能已扣除。";
    await this.save();
    if (p.status === "confirmed") await this.markValidator(p);
    return this.view(p);
  }
  async markValidator(p) {
    if (p.intent.action !== "validator") return;
    const manager = this.chain.manager,
      n = manager.profile.nodes.find((n) => n.id === p.intent.validatorNodeId);
    if (!n || n.chainId !== p.chainId || n.role === "validator") return;
    const identity = await manager.networkIdentity(n, true);
    if (!identity || identity.genesisSHA256 !== p.genesisSHA256) return;
    await manager.save({
      ...manager.profile,
      nodes: manager.profile.nodes.map((x) =>
        x.id === n.id
          ? {
              ...x,
              role: "validator",
              validatorAddress: operator(p.intent.sender),
            }
          : x,
      ),
    });
  }
  async archive(id) {
    const p = this.record(id);
    this.wallets.requireUnlocked();
    if (
      p.status === "submitted" ||
      (p.status === "prepared" &&
        (await this.chain.node(p.nodeId)).height < BigInt(p.timeoutHeight))
    )
      throw new Error("尚未完成或未过期的交易不能归档。");
    const dir = join(this.directory, "wallet-transaction-archive");
    await mkdir(dir, { recursive: true });
    const path = join(dir, p.id + ".json"),
      data = json(p);
    try {
      await writeFile(path, data, { flag: "wx" });
    } catch (e) {
      if (e.code !== "EEXIST" || (await readFile(path, "utf8")) !== data)
        throw e;
    }
    this.records = this.records.filter((r) => r.id !== id);
    await this.save();
  }
  async history({ nodeId, walletId, page = 1 }) {
    const w = this.wallet(walletId),
      n = await this.chain.node(nodeId);
    if (!Number.isInteger(page) || page < 1 || page > 99999)
      throw new Error("记录页码无效。");
    const values = await Promise.all(
      ["sender", "recipient"].map((field) =>
        this.chain.call(n.ports.comet, "tx_search", {
          query: `transfer.${field}='${w.address}'`,
          prove: false,
          page: String(page),
          per_page: "20",
          order_by: "desc",
        }),
      ),
    );
    const found = new Map();
    for (const [i, value] of values.entries())
      for (const tx of value.txs || []) {
        if (!/^[A-Fa-f0-9]{64}$/.test(tx.hash))
          throw new Error("交易索引返回无效哈希。");
        const entry = found.get(tx.hash) || {
          hash: tx.hash,
          height: String(tx.height),
          incoming: false,
          outgoing: false,
          success: Number(tx.tx_result?.code || 0) === 0,
          transfers: [],
        };
        if (i === 0) entry.outgoing = true;
        else entry.incoming = true;
        try {
          const body = TxBody.decode(TxRaw.decode(bytes(tx.tx)).bodyBytes);
          entry.transfers = body.messages
            .filter((m) => m.typeUrl === MsgSend.typeUrl)
            .map((m) => MsgSend.decode(m.value))
            .filter(
              (m) => m.fromAddress === w.address || m.toAddress === w.address,
            )
            .map((m) => ({
              from: m.fromAddress,
              to: m.toAddress,
              amount: m.amount.find((c) => c.denom === DENOM)?.amount || "0",
            }));
        } catch {
          /* Indexed public receipt is still shown when the transaction is another supported type. */
        }
        found.set(tx.hash, entry);
      }
    return {
      page,
      hasMore: values.some(
        (v) => BigInt(v.total_count || 0) > BigInt(page * 20),
      ),
      items: [...found.values()].sort((a, b) =>
        BigInt(a.height) > BigInt(b.height)
          ? -1
          : BigInt(a.height) < BigInt(b.height)
            ? 1
            : 0,
      ),
    };
  }
}
