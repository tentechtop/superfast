import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import QRCode from "qrcode";
import { walletRPC } from "../server/wallet-rpc.mjs";
import {
  address,
  chain,
  decode58,
  lamports,
  exactKeys,
  TRANSFER_FORMAT,
  transferMessage,
  validateFresh,
  concat,
  base58,
  receiveURI,
  parseRecipient,
} from "../shared/native-wallet.mjs";

const plain = (value) =>
  JSON.parse(
    JSON.stringify(value, (_, v) => (v?.isLosslessNumber ? String(v) : v)),
  );
const finalStates = new Set([
  "finalized",
  "chain_failed",
  "rejected",
  "canceled",
]);
export class NativeWallet {
  #quotes = new Map();
  #pending = new Map();
  #refreshing = new Map();
  #closing = false;
  constructor(root, store, wallets, { rpc = walletRPC, now = Date.now } = {}) {
    this.directory = join(root, "wallet-history");
    this.store = store;
    this.wallets = wallets;
    this.rpc = rpc;
    this.now = now;
  }
  node(id) {
    const n = this.store.nodes.find((n) => n.id === id);
    if (!n) throw new Error("未知节点");
    return n;
  }
  async network(node) {
    const status = await this.rpc(node, "getNodeStatus");
    chain(status.chain_id);
    decode58(status.chain_identity_hash, 32);
    return {
      chainID: status.chain_id,
      chainIdentity: status.chain_identity_hash,
    };
  }
  checkNetwork(a, b) {
    if (a.chainID !== b.chainID || a.chainIdentity !== b.chainIdentity)
      throw new Error("网络已变化，请刷新后重新确认");
  }
  async snapshot(input) {
    exactKeys(input, ["nodeID", "publicKey"]);
    const publicKey = address(input.publicKey),
      node = this.node(input.nodeID);
    const network = await this.network(node),
      state = plain(await this.rpc(node, "getNativeWalletState", [publicKey]));
    this.checkNetwork(network, await this.network(node));
    for (const key of [
      "balance_lamports",
      "rent_reserve_lamports",
      "spendable_lamports",
    ])
      lamports(state[key]);
    if (state.address !== publicKey || typeof state.exists !== "boolean")
      throw new Error("账户响应不一致");
    return {
      ...network,
      nodeID: node.id,
      publicKey,
      ...state,
      refreshedAt: this.now(),
    };
  }
  async receive(input) {
    exactKeys(input, [
      "nodeID",
      "publicKey",
      "chainID",
      "chainIdentity",
      "amountLamports",
    ]);
    const node = this.node(input.nodeID);
    this.checkNetwork(input, await this.network(node));
    const uri = receiveURI(input);
    return {
      uri,
      qrDataURL: await QRCode.toDataURL(uri, {
        errorCorrectionLevel: "M",
        width: 320,
        margin: 4,
      }),
    };
  }
  async quote(input) {
    if (this.#closing) throw new Error("管理端正在关闭");
    exactKeys(input, [
      "nodeID",
      "walletID",
      "publicKey",
      "chainID",
      "chainIdentity",
      "recipient",
      "amountLamports",
    ]);
    const node = this.node(input.nodeID),
      from = address(input.publicKey);
    if (input.walletID) {
      const w = await this.wallets.read(input.walletID);
      if (w.publicKey !== from) throw new Error("钱包身份不一致");
    }
    const network = await this.network(node);
    this.checkNetwork(input, network);
    const recipient = parseRecipient(input.recipient, network);
    lamports(input.amountLamports, true);
    if (
      recipient.amountLamports &&
      recipient.amountLamports !== input.amountLamports
    )
      throw new Error("金额与收款二维码不一致");
    const estimate = plain(
      await this.rpc(node, "estimateNativeTransfer", [
        from,
        recipient.to,
        input.amountLamports,
      ]),
    );
    if (!estimate.allowed)
      throw new Error(
        `转账不可用：${estimate.reason || "余额、费用或租金不足"}`,
      );
    lamports(estimate.fee_lamports, true);
    this.checkNetwork(network, await this.network(node));
    const latest = await this.rpc(node, "getLatestBlockhash");
    const intent = {
      format: TRANSFER_FORMAT,
      requestID: randomUUID(),
      ...network,
      from,
      to: recipient.to,
      amountLamports: input.amountLamports,
      feeLamports: estimate.fee_lamports,
      recentBlockhash: latest.blockhash,
      expiresAt: this.now() + 60000,
    };
    transferMessage(intent);
    for (const [id, q] of this.#quotes)
      if (q.intent.expiresAt <= this.now()) this.#quotes.delete(id);
    if (this.#quotes.size >= 64) throw new Error("转账预览过多，请稍后重试");
    const quote = {
      quoteID: intent.requestID,
      nodeID: node.id,
      walletID: input.walletID,
      intent,
      estimate,
    };
    this.#quotes.set(quote.quoteID, quote);
    return quote;
  }
  cancel(id) {
    const q = this.#quotes.get(id);
    if (q) q.canceled = true;
    this.#quotes.delete(id);
    return { canceled: true };
  }
  send(input) {
    exactKeys(input, ["quoteID", "password"]);
    return this.#submit(input.quoteID, async (q) => {
      if (!q.walletID) throw new Error("外部钱包必须在 Snap 内签名");
      return this.wallets.signNativeTransfer(
        q.walletID,
        input.password,
        q.intent,
      );
    });
  }
  submitExternal(input) {
    exactKeys(input, ["quoteID", "signatureHex"]);
    if (
      typeof input.signatureHex !== "string" ||
      !/^[0-9a-f]{128}$/.test(input.signatureHex)
    )
      throw new Error("外部签名无效");
    return this.#submit(input.quoteID, async (q) => {
      if (q.walletID) throw new Error("不能用外部签名操作本机钱包");
      return { signatureHex: input.signatureHex };
    });
  }
  async #submit(id, sign) {
    if (this.#closing) throw new Error("管理端正在关闭");
    const q = this.#quotes.get(id);
    if (!q) throw new Error("转账预览已失效或已提交，请查询记录");
    const key = q.intent.chainIdentity + "/" + q.intent.from;
    if (this.#pending.has(key)) throw new Error("该钱包正在转账，请等待结果");
    const operation = this.#execute(q, sign).finally(() =>
      this.#pending.delete(key),
    );
    this.#pending.set(key, operation);
    return operation;
  }
  async #execute(q, sign) {
    const active = () => {
      if (q.canceled || this.#quotes.get(q.quoteID) !== q)
        throw new Error("转账已取消");
    };
    active();
    validateFresh(q.intent, this.now());
    const node = this.node(q.nodeID);
    this.checkNetwork(q.intent, await this.network(node));
    const fresh = plain(
      await this.rpc(node, "estimateNativeTransfer", [
        q.intent.from,
        q.intent.to,
        q.intent.amountLamports,
      ]),
    );
    if (!fresh.allowed || fresh.fee_lamports !== q.intent.feeLamports)
      throw new Error("余额或手续费已变化，请重新预估");
    validateFresh(q.intent, this.now());
    active();
    const signed = await sign(q);
    active();
    validateFresh(q.intent, this.now());
    this.checkNetwork(q.intent, await this.network(node));
    const signature = Buffer.from(signed.signatureHex, "hex"),
      message = transferMessage(q.intent);
    if (
      signature.length !== 64 ||
      !ed25519.verify(signature, message, decode58(q.intent.from, 32))
    )
      throw new Error("签名校验失败");
    const signatureText = base58(signature),
      wire = Buffer.from(
        concat(new Uint8Array([1]), signature, message),
      ).toString("base64");
    // Signed simulation runs the full core signature, blockhash, fee and rent checks.
    const simulation = await this.rpc(node, "simulateTransaction", [wire]);
    active();
    if (
      simulation.error ||
      simulation.status !== "confirmed" ||
      String(simulation.fee_lamports) !== q.intent.feeLamports
    )
      throw new Error("签名交易预检失败，请重新预估");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    if ((await readdir(this.directory)).length >= 10000)
      throw new Error("交易记录目录已达上限，请先归档公开记录");
    active();
    const entry = {
      schema: 1,
      id: q.quoteID,
      nodeID: q.nodeID,
      intent: q.intent,
      signature: signatureText,
      state: "local_prepared",
      createdAt: this.now(),
    };
    await writeFile(this.path(entry.id), JSON.stringify(entry), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    this.#quotes.delete(q.quoteID);
    if (q.canceled) {
      entry.state = "canceled";
      await this.save(entry);
      return entry;
    }
    try {
      const result = await this.rpc(node, "sendTransaction", [wire]);
      entry.state = result === signatureText ? "broadcast" : "unknown";
    } catch {
      entry.state = "unknown";
    }
    await this.save(entry);
    return this.refreshEntry(node, entry);
  }
  path(id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))
      throw new Error("交易记录 ID 无效");
    return join(this.directory, id + ".json");
  }
  async save(entry) {
    const temp = this.path(entry.id) + "." + randomUUID() + ".tmp";
    await writeFile(temp, JSON.stringify(entry), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(temp, this.path(entry.id));
  }
  async refreshEntry(node, entry) {
    const previous = this.#refreshing.get(entry.id);
    if(previous) return Object.assign(entry, await previous);
    const operation=this.#refreshEntry(node,entry).finally(()=>this.#refreshing.delete(entry.id));
    this.#refreshing.set(entry.id,operation);
    return operation;
  }
  async #refreshEntry(node, entry) {
    if (finalStates.has(entry.state)) return entry;
    try {
      this.checkNetwork(entry.intent, await this.network(node));
      const detail = plain(
        await this.rpc(node, "getTransaction", [entry.signature]),
      );
      if (detail.signature !== entry.signature)
        throw new Error("交易 ID 不一致");
      if (detail.status === "execution_unavailable") entry.state = "unknown";
      else if (detail.found && detail.finalized)
        entry.state = detail.status === "failed" ? "chain_failed" : "finalized";
      else if (detail.status === "rejected" || detail.error)
        entry.state = "rejected";
      else entry.state = detail.found ? "pending" : "unknown";
      entry.detail = detail;
    } catch {
      entry.state = "unknown";
    }
    entry.checkedAt = this.now();
    await this.save(entry);
    return entry;
  }
  async history(input) {
    exactKeys(input, [
      "nodeID",
      "publicKey",
      "chainID",
      "chainIdentity",
      "cursor",
    ]);
    const node = this.node(input.nodeID),
      publicKey = address(input.publicKey);
    this.checkNetwork(input, await this.network(node));
    if (typeof input.cursor !== "string" || input.cursor.length > 512)
      throw new Error("历史游标无效");
    const page = plain(
      await this.rpc(node, "getAddressTransactions", [
        publicKey,
        20,
        input.cursor,
      ]),
    );
    const records = await Promise.all(
      (page.records || []).map(async (r) => {
        const detail = plain(
          await this.rpc(node, "getTransaction", [r.signature]),
        );
        if (detail.signature !== r.signature)
          throw new Error("交易记录 ID 不一致");
        return {
          ...r,
          fee_lamports: String(detail.fee_lamports),
          execution_receipt: detail.execution_receipt,
          state:
            detail.status === "execution_unavailable"
              ? "unknown"
              : detail.finalized
                ? detail.status === "failed"
                  ? "chain_failed"
                  : "finalized"
                : "pending",
        };
      }),
    );
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const local = [];
    for (const file of (await readdir(this.directory)).filter((f) =>
      /^[0-9a-f-]{36}\.json$/.test(f),
    )) {
      const raw = await readFile(join(this.directory, file), "utf8");
      if (raw.length > 1 << 20) throw new Error("交易记录过大");
      const e = JSON.parse(raw);
      if (
        e.intent?.chainID === input.chainID &&
        e.intent.chainIdentity === input.chainIdentity &&
        e.intent.from === publicKey
      )
        local.push(e);
    }
    // Only query a bounded number per refresh; never sign or rebroadcast on recovery.
    const pending = local
      .filter((e) => !finalStates.has(e.state))
      .sort((a, b) => (a.checkedAt || 0) - (b.checkedAt || 0))
      .slice(0, 20);
    for (const e of pending)
      if (!this.#pending.has(input.chainIdentity + "/" + publicKey))
        await this.refreshEntry(node, e);
    this.checkNetwork(input, await this.network(node));
    return {
      records,
      local: local.sort((a, b) => b.createdAt - a.createdAt).slice(0, 100),
      nextCursor: page.next_cursor || "",
      hasMore: page.has_more,
    };
  }
  async close() {
    this.#closing = true;
    await Promise.allSettled(this.#pending.values());
    await Promise.allSettled(this.#refreshing.values());
    this.#quotes.clear();
  }
}
