import assert from "node:assert/strict";
import { RewardClaims } from "../desktop/reward-claims.mjs";
import { rewardClaimFormat } from "../desktop/reward-message.mjs";

// Real signed transactions against a newly created isolated bootstrap chain.
// The vault retains all secrets; only the fixed-purpose signed wire is observed.
export async function acceptRewards({ store, wallets, wallet, password, rpc }) {
  const node = store.nodes[0];
  let wire;
  const vault = {
    read: (id) => wallets.read(id),
    signValidatorRewardClaim: async (...args) => {
      const signed = await wallets.signValidatorRewardClaim(...args);
      wire = signed.transactionBase64;
      return signed;
    },
  };
  const service = new RewardClaims(store, vault);
  const deadline = Date.now() + 60000;
  let validator;
  while (Date.now() < deadline) {
    const values = (await rpc(node, "getValidatorSet")).validators;
    validator = values.find((v) => v.staker_address === wallet.publicKey);
    const balance = await rpc(node, "getBalance", [wallet.publicKey]);
    if (
      BigInt(String(balance.value)) > 1000000n &&
      BigInt(String(validator?.commission_reward_lamports || 0)) > 0n
    )
      break;
    await new Promise((done) => setTimeout(done, 200));
  }
  assert(
    validator && BigInt(String(validator.commission_reward_lamports)) > 0n,
    "real commission must settle before withdrawal",
  );
  const quote = await service.quote({
    nodeID: node.id,
    walletID: wallet.id,
    validatorAddress: validator.account_address,
  });
  const amount = BigInt(quote.availableLamports);
  await assert.rejects(
    service.claim({
      quoteID: quote.quoteID,
      password: "incorrect-synthetic-password",
      amountLamports: String(amount),
    }),
    /密码/,
  );
  await assert.rejects(
    service.claim({
      quoteID: quote.quoteID,
      password,
      amountLamports: String(amount + 1n),
    }),
    /超过/,
  );
  const latest = await rpc(node, "getLatestBlockhash");
  const accountBalance = BigInt(
    String((await rpc(node, "getBalance", [validator.account_address])).value),
  );
  const excessive = await wallets.signValidatorRewardClaim(
    wallet.id,
    password,
    {
      format: rewardClaimFormat,
      stakerAddress: wallet.publicKey,
      validatorAddress: validator.account_address,
      recentBlockhash: latest.blockhash,
      amountLamports: String(accountBalance + 1n),
    },
  );
  let rejected = false;
  try {
    await rpc(node, "sendTransaction", [excessive.transactionBase64]);
    const limit = Date.now() + 20000;
    while (Date.now() < limit) {
      const detail = await rpc(node, "getTransaction", [excessive.signature]);
      if (detail.found && detail.finalized) {
        assert(detail.error, "core allowed a principal-spending withdrawal");
        rejected = true;
        break;
      }
      await new Promise((done) => setTimeout(done, 200));
    }
  } catch (error) {
    assert.match(
      error.message,
      /stake:|reward|principal|simulation|lamport|fund/i,
    );
    rejected = true;
  }
  assert(rejected, "core excess withdrawal rejection was not observed");
  const principal = (v) =>
    [
      "stake_lamports",
      "self_stake_lamports",
      "self_pending_stake_lamports",
      "self_unlocking_stake_lamports",
      "bonded_stake_lamports",
      "delegated_lamports",
    ].map((key) => {
      assert(v[key] !== undefined, `missing principal field ${key}`);
      return String(v[key]);
    });
  const before = principal(validator);
  const ownerBefore = BigInt(
    String((await rpc(node, "getBalance", [wallet.publicKey])).value),
  );
  const result = await service.claim({
    quoteID: quote.quoteID,
    password,
    amountLamports: String(amount),
  });
  assert.equal(result.finalized, true, "submitted is not finalized");
  const detail = await rpc(node, "getTransaction", [result.signature]);
  assert(detail.found && detail.finalized && !detail.error);
  assert.equal(detail.sender, wallet.publicKey);
  const ownerAfter = BigInt(
    String((await rpc(node, "getBalance", [wallet.publicKey])).value),
  );
  assert(
    ownerAfter >= ownerBefore + amount - BigInt(String(detail.fee_lamports)),
    "owner did not receive the reward after normal fees",
  );
  const after = (await rpc(node, "getValidatorSet")).validators.find(
    (v) => v.account_address === validator.account_address,
  );
  assert.deepEqual(principal(after), before);
  await assert.rejects(
    service.claim({
      quoteID: quote.quoteID,
      password,
      amountLamports: String(amount),
    }),
    /过期/,
  );
  const altered = Buffer.from(wire, "base64");
  altered[1] ^= 1;
  await assert.rejects(
    rpc(node, "sendTransaction", [altered.toString("base64")]),
  );
  const duplicate = await rpc(node, "sendTransaction", [wire]).then(
    (value) => ({ accepted: value }),
    (error) => ({ rejected: error.message }),
  );
  if (duplicate.accepted) assert.equal(duplicate.accepted, result.signature);
  // A byte-identical replay must still resolve to the single original receipt.
  const replay = await rpc(node, "getTransaction", [result.signature]);
  assert.equal(replay.blockhash, detail.blockhash);
  assert.equal(replay.slot.toString(), detail.slot.toString());
  await service.close();
  return {
    signature: result.signature,
    validator: validator.account_address,
    owner: wallet.publicKey,
    amountLamports: String(amount),
    feeLamports: String(detail.fee_lamports),
    blockhash: detail.blockhash,
    finalized: true,
    wrongPasswordRejected: true,
    excessQuoteRejected: true,
    excessSignedTransactionRejectedByCore: true,
    invalidSignatureRejectedByCore: true,
    duplicateWireResolvesToSameReceipt: true,
    principalUnchanged: true,
    cumulativeRewardBefore: String(validator.reward_lamports),
    cumulativeRewardAfter: String(after.reward_lamports),
    scope:
      "Available account excess after all principal buckets and rent; includes any unbonded genesis funding surplus, not a newly minted reward or APR promise.",
  };
}
