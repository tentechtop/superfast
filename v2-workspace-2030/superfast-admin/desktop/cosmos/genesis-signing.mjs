import { createHash } from "node:crypto";
import { fromBech32, toBech32 } from "@cosmjs/encoding";
import { computeAddress, getBytes, hexlify } from "ethers";
import { TxBody, AuthInfo, SignDoc, TxRaw } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { PubKey } from "cosmjs-types/cosmos/crypto/secp256k1/keys.js";
import { MsgCreateValidator } from "cosmjs-types/cosmos/staking/v1beta1/tx.js";
import { verifySignature } from "./governance.mjs";
import { walletAddress } from "./transactions.mjs";

const ETH = "/cosmos.evm.crypto.v1.ethsecp256k1.PubKey";
const b64 = (v) => Buffer.from(v).toString("base64");
const sha = (v) => createHash("sha256").update(v).digest("hex");
function un64(value) {
  if (typeof value !== "string" || value.length > 12000000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value))
    throw new Error("公开签名数据编码无效。");
  const result = Buffer.from(value, "base64");
  if (b64(result) !== value) throw new Error("公开签名数据编码无效。");
  return result;
}
function canonical(value) {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" && Number.isSafeInteger(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value && Object.getPrototypeOf(value) === Object.prototype)
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  throw new Error("创世计划包含无效字段。");
}
function validatePlan(plan) {
  if (!plan || plan.format !== "superfast-genesis-plan/v1" ||
      !/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/.test(plan.chainId) ||
      typeof plan.genesis !== "string" || Buffer.byteLength(plan.genesis) > 8_000_000 ||
      !Array.isArray(plan.validators) || plan.validators.length < 4 || plan.validators.length > 8)
    throw new Error("创世签名计划无效。");
  const genesis = JSON.parse(plan.genesis);
  if (genesis.chain_id !== plan.chainId || !Array.isArray(genesis.app_state?.genutil?.gen_txs) || genesis.app_state.genutil.gen_txs.length)
    throw new Error("签名计划必须绑定尚无验证者交易的同链创世文件。");
  const owners = new Set(), peers = new Set(), consensus = new Set();
  for (const v of plan.validators) {
    const owner = walletAddress(v.owner), key = un64(v.publicKey), pub = un64(v.consensusKey);
    if (owner !== v.owner || key.length !== 33 || pub.length !== 32 ||
        toBech32("superfast", getBytes(computeAddress(hexlify(key)))) !== owner ||
        !/^[a-f0-9]{40}$/.test(v.peerId) || !Number.isInteger(v.p2pPort) || v.p2pPort < 1024 || v.p2pPort > 65535 ||
        typeof v.moniker !== "string" || !v.moniker.trim() || Buffer.byteLength(v.moniker) > 70 ||
        typeof v.stake !== "string" || !/^[1-9]\d{0,58}$/.test(v.stake) || BigInt(v.stake) < 10n ** 18n ||
        owners.has(owner) || peers.has(v.peerId) || consensus.has(v.consensusKey))
      throw new Error("验证者需要独立、有效的钱包、公钥和节点身份。");
    owners.add(owner); peers.add(v.peerId); consensus.add(v.consensusKey);
  }
  return sha(canonical(plan));
}

// The only signable document is a fixed MsgCreateValidator for a complete,
// user-reviewed public genesis plan. There is no arbitrary-byte signing API.
export function genesisValidatorPacket(plan, index) {
  const planHash = validatePlan(plan);
  if (!Number.isInteger(index) || index < 0 || index >= plan.validators.length)
    throw new Error("请选择创世计划中的验证者。");
  const v = plan.validators[index];
  const msg = MsgCreateValidator.fromPartial({
    description: { moniker: v.moniker, identity: "", website: "", securityContact: "", details: `superfast genesis plan: ${planHash}` },
    commission: { rate: "100000000000000000", maxRate: "200000000000000000", maxChangeRate: "10000000000000000" },
    minSelfDelegation: "1000000000000000000",
    delegatorAddress: v.owner,
    validatorAddress: toBech32("superfastvaloper", fromBech32(v.owner).data),
    pubkey: { typeUrl: "/cosmos.crypto.ed25519.PubKey", value: PubKey.encode({ key: un64(v.consensusKey) }).finish() },
    value: { denom: "asfast", amount: v.stake },
  });
  const body = TxBody.encode(TxBody.fromPartial({
    messages: [{ typeUrl: MsgCreateValidator.typeUrl, value: MsgCreateValidator.encode(msg).finish() }],
    memo: `${v.peerId}@127.0.0.1:${v.p2pPort}`,
  })).finish();
  const auth = AuthInfo.encode(AuthInfo.fromPartial({
    signerInfos: [{ publicKey: { typeUrl: ETH, value: PubKey.encode({ key: un64(v.publicKey) }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: 0n }],
    fee: { amount: [], gasLimit: 200000n },
  })).finish();
  const doc = SignDoc.encode({ bodyBytes: body, authInfoBytes: auth, chainId: plan.chainId, accountNumber: 0n }).finish();
  return { format: "superfast-genesis-signature/v1", planHash, chainId: plan.chainId, index, owner: v.owner, publicKey: v.publicKey, body: b64(body), auth: b64(auth), signDoc: b64(doc), signature: "" };
}

export function signedGenesisValidator(plan, index, supplied) {
  const expected = genesisValidatorPacket(plan, index);
  for (const key of Object.keys(expected).filter((k) => k !== "signature"))
    if (supplied?.[key] !== expected[key]) throw new Error("签名文件与当前创世计划不一致。");
  const signature = un64(supplied.signature);
  if (!verifySignature({ type: ETH, key: expected.publicKey, address: expected.owner }, un64(expected.signDoc), supplied.signature))
    throw new Error("验证者签名无效。");
  return TxRaw.encode({ bodyBytes: un64(expected.body), authInfoBytes: un64(expected.auth), signatures: [signature] }).finish();
}

export async function signLocalGenesisValidator({ wallets, plan, index, password }) {
  await wallets.checkPassword(password);
  wallets.requireUnlocked();
  const packet = genesisValidatorPacket(plan, index);
  if (!wallets.status().wallets.some((w) => w.address === packet.owner))
    throw new Error("该验证者的钱包不在本机，请使用外部签名。");
  packet.signature = b64(wallets.signGovernance(packet.owner, un64(packet.signDoc)));
  signedGenesisValidator(plan, index, packet);
  return packet;
}
