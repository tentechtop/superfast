import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { getBytes } from "ethers";
import { TxRaw, TxBody, AuthInfo, SignDoc } from "cosmjs-types/cosmos/tx/v1beta1/tx.js";
import { MsgCreateValidator } from "cosmjs-types/cosmos/staking/v1beta1/tx.js";
import { CosmosWallets } from "./cosmos/wallets.mjs";
import { genesisValidatorPacket, signLocalGenesisValidator, signedGenesisValidator } from "./cosmos/genesis-signing.mjs";

test("validator genesis signing binds the complete public plan to independent operator identities", async (t) => {
  const dir = await mkdtemp(resolve("../superfast-node/tmp/superfast-stage-cosmos-genesis-sign-"));
  const wallets = new CosmosWallets(dir), password = "isolatedgenesissigningpassword";
  t.after(() => wallets.lock());
  for (let i = 0; i < 4; i++) {
    const draft = await wallets.begin({ name: `临时验证者 ${i + 1}`, count: 12, password });
    await wallets.confirm({ token: draft.token, answers: draft.indices.map((n) => draft.words[n]) });
    draft.words = [];
  }
  const chainId = "superfast-local-12345";
  const plan = {
    format: "superfast-genesis-plan/v1",
    chainId,
    genesis: JSON.stringify({ chain_id: chainId, app_state: { genutil: { gen_txs: [] }, economy: { initial_supply: "123" } } }),
    governance: { threshold: 2, members: ["public plan only"] },
    validators: wallets.status().wallets.map((w, i) => ({
      owner: w.address,
      publicKey: Buffer.from(getBytes(w.publicKey)).toString("base64"),
      consensusKey: randomBytes(32).toString("base64"),
      peerId: randomBytes(20).toString("hex"),
      p2pPort: 26000 + i,
      moniker: `validator-${i + 1}`,
      stake: "1000000000000000000",
    })),
  };
  const packet = await signLocalGenesisValidator({ wallets, plan, index: 0, password });
  const raw = TxRaw.decode(signedGenesisValidator(plan, 0, packet));
  const body = TxBody.decode(raw.bodyBytes), auth = AuthInfo.decode(raw.authInfoBytes);
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].typeUrl, MsgCreateValidator.typeUrl);
  const msg = MsgCreateValidator.decode(body.messages[0].value);
  assert.equal(msg.delegatorAddress, plan.validators[0].owner);
  assert.equal(msg.value.amount, plan.validators[0].stake);
  assert.ok(msg.description.details.includes(packet.planHash));
  assert.equal(auth.signerInfos.length, 1);
  assert.equal(SignDoc.decode(Buffer.from(packet.signDoc, "base64")).accountNumber, 0n);
  const otherPlan = structuredClone(plan);
  otherPlan.genesis = otherPlan.genesis.replace('"123"', '"124"');
  assert.notEqual(genesisValidatorPacket(otherPlan, 0).planHash, packet.planHash);
  assert.throws(() => signedGenesisValidator(otherPlan, 0, packet), /不一致/);
  assert.throws(() => signedGenesisValidator(plan, 1, packet), /不一致/);
  assert.throws(() => signedGenesisValidator(plan, 0, { ...packet, signature: Buffer.alloc(64).toString("base64") }), /签名/);
  otherPlan.validators[1].owner = otherPlan.validators[0].owner;
  assert.throws(() => genesisValidatorPacket(otherPlan, 0), /身份/);
  await assert.rejects(signLocalGenesisValidator({ wallets, plan, index: 0, password: "incorrect" }), /密码/);
});
