import { randomUUID } from "node:crypto";
import { parse } from "lossless-json";
import {
  rewardAmount,
  rewardClaimFormat,
  publicKeyBytes,
} from "./reward-message.mjs";

export class RewardClaims {
  #quotes = new Map();
  #pending = new Map();
  #closing = false;
  constructor(store, wallets) {
    this.store = store;
    this.wallets = wallets;
  }
  node(id) {
    const node = this.store.nodes.find((n) => n.id === id);
    if (!node) throw new Error("未知节点");
    return node;
  }
  async rpc(node, method, params = []) {
    const response = await fetch(node.rpc, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(5000),
    });
    const reader = response.body.getReader(),
      chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4 << 20) throw new Error("节点响应超限");
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const result = parse(Buffer.concat(chunks).toString("utf8"));
    if (
      !response.ok ||
      Number(result.id) !== 1 ||
      result.jsonrpc !== "2.0" ||
      result.error
    )
      throw new Error(String(result.error?.message || "节点请求失败"));
    return result.result;
  }
  async quote(input) {
    if (this.#closing) throw new Error("管理端正在关闭");
    if (
      !input ||
      Object.keys(input).sort().join() !==
        ["nodeID", "walletID", "validatorAddress"].sort().join()
    )
      throw new Error("奖励领取请求字段无效");
    publicKeyBytes(input.validatorAddress);
    const node = this.node(input.nodeID),
      wallet = await this.wallets.read(input.walletID);
    const [validators, status] = await Promise.all([
      this.rpc(node, "getValidatorSet"),
      this.rpc(node, "getNodeStatus"),
    ]);
    const validator = validators.validators?.find(
      (v) => v.account_address === input.validatorAddress,
    );
    if (!validator || validator.staker_address !== wallet.publicKey)
      throw new Error("所选钱包不是该验证者的归属钱包");
    if (validator.withdrawable_reward_lamports === undefined)
      throw new Error("节点核心尚未支持奖励领取");
    if (validator.reward_withdrawal_error)
      throw new Error(
        `该验证者暂不能领取：${validator.reward_withdrawal_error}`,
      );
    const available = String(validator.withdrawable_reward_lamports);
    if (available === "0") throw new Error("该验证者当前没有可领取奖励");
    rewardAmount(available);
    if (!status.chain_id || !status.chain_identity_hash)
      throw new Error("节点网络身份不可用");
    for (const [id, q] of this.#quotes)
      if (q.expiresAt < Date.now()) this.#quotes.delete(id);
    if (this.#quotes.size >= 64) throw new Error("领取预览过多，请稍后重试");
    const quote = {
      quoteID: randomUUID(),
      ...input,
      stakerAddress: wallet.publicKey,
      chainID: status.chain_id,
      chainIdentity: status.chain_identity_hash,
      availableLamports: available,
      expiresAt: Date.now() + 120000,
    };
    this.#quotes.set(quote.quoteID, quote);
    return quote;
  }
  claim(input) {
    if (this.#closing) return Promise.reject(new Error("管理端正在关闭"));
    if (
      !input ||
      Object.keys(input).sort().join() !==
        ["quoteID", "password", "amountLamports"].sort().join()
    )
      return Promise.reject(new Error("奖励领取确认字段无效"));
    const quote = this.#quotes.get(input.quoteID);
    if (!quote || quote.expiresAt < Date.now())
      return Promise.reject(new Error("领取预览已过期，请重新查询"));
    const key = `${quote.nodeID}/${quote.validatorAddress}`;
    if (this.#pending.has(key))
      return Promise.reject(new Error("该验证者正在领取，请等待当前交易结果"));
    const operation = this.#claim(quote, input).finally(() =>
      this.#pending.delete(key),
    );
    this.#pending.set(key, operation);
    return operation;
  }
  async #claim(quote, input) {
    const amount = rewardAmount(input.amountLamports);
    if (amount > BigInt(quote.availableLamports))
      throw new Error("领取金额超过预览可用奖励");
    const node = this.node(quote.nodeID);
    const status = await this.rpc(node, "getNodeStatus");
    if (
      status.chain_id !== quote.chainID ||
      status.chain_identity_hash !== quote.chainIdentity
    )
      throw new Error("节点网络已变化，请重新查询");
    const latest = await this.rpc(node, "getLatestBlockhash");
    const signed = await this.wallets.signValidatorRewardClaim(
      quote.walletID,
      input.password,
      {
        format: rewardClaimFormat,
        stakerAddress: quote.stakerAddress,
        validatorAddress: quote.validatorAddress,
        recentBlockhash: latest.blockhash,
        amountLamports: input.amountLamports,
      },
    );
    this.#quotes.delete(quote.quoteID);
    const result = await this.rpc(node, "sendTransaction", [
      signed.transactionBase64,
    ]);
    if (result !== signed.signature)
      throw new Error("节点返回的交易 ID 不一致，请通过链上查询核对");
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      try {
        const detail = await this.rpc(node, "getTransaction", [
          signed.signature,
        ]);
        if (detail.error) throw new Error(String(detail.error));
        if (detail.found && detail.finalized)
          return {
            signature: signed.signature,
            finalized: true,
            amountLamports: input.amountLamports,
          };
      } catch (error) {
        if (!/fetch|timeout|network/i.test(error.message)) throw error;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return {
      signature: signed.signature,
      finalized: false,
      amountLamports: input.amountLamports,
    };
  }
  async close() {
    this.#closing = true;
    await Promise.allSettled(this.#pending.values());
    this.#quotes.clear();
  }
}
