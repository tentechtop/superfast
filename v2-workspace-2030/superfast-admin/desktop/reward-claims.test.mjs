import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { verify, createPublicKey } from "node:crypto";
import { WalletVault, base58 } from "./wallets.mjs";
import {
  validatorRewardMessage,
  rewardClaimFormat,
  rewardAmount,
  publicKeyBytes,
} from "./reward-message.mjs";
import { RewardClaims } from "./reward-claims.mjs";

const validator = base58(Buffer.alloc(32, 24)),
  recent = base58(Buffer.alloc(32, 25));
test("wallet only signs the fixed reward withdrawal; passwords, bounds and unexpected fields fail closed", async () => {
  const root = await mkdtemp(
      resolve("../superfast-node/tmp/superfast-stage-reward-signing-"),
    ),
    vault = new WalletVault(root),
    password = "synthetic-reward-withdrawal-password";
  const wallet = await vault.create({
    name: "Synthetic reward owner",
    password,
  });
  const request = {
    format: rewardClaimFormat,
    stakerAddress: wallet.publicKey,
    validatorAddress: validator,
    recentBlockhash: recent,
    amountLamports: "9007199254740993123",
  };
  await assert.rejects(
    vault.signValidatorRewardClaim(wallet.id, "wrong-password", request),
    /密码/,
  );
  const backup = await vault.backup(wallet.id),
    signed = await vault.signValidatorRewardClaim(wallet.id, password, request);
  const wire = Buffer.from(signed.transactionBase64, "base64"),
    message = validatorRewardMessage(request);
  assert.equal(wire.length, 265);
  assert(wire.subarray(65).equals(message));
  const publicDER = Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    publicKeyBytes(wallet.publicKey),
  ]);
  assert(
    verify(
      null,
      message,
      createPublicKey({ key: publicDER, format: "der", type: "spki" }),
      wire.subarray(1, 65),
    ),
  );
  assert.equal(message.readBigUInt64LE(180), 9007199254740993123n);
  assert.equal(await vault.backup(wallet.id), backup);
  for (const bad of [
    { ...request, messageBase64: "arbitrary" },
    { ...request, format: "transfer" },
    { ...request, stakerAddress: validator },
    { ...request, amountLamports: "0" },
    { ...request, amountLamports: "18446744073709551616" },
  ])
    await assert.rejects(
      vault.signValidatorRewardClaim(wallet.id, password, bad),
    );
  assert.throws(() => rewardAmount("1e9"));
  assert.throws(() => publicKeyBytes("1".repeat(32)));
});

test("reward claims bind wallet and chain, coalesce pending requests and distinguish submission from finality", async () => {
  const wallet = { id: "owner", publicKey: base58(Buffer.alloc(32, 26)) },
    signed = {
      signature: "synthetic-signed-id",
      transactionBase64: "synthetic-public-wire",
    };
  let sends = 0,
    finish;
  const service = new RewardClaims(
    { nodes: [{ id: "node", rpc: "http://127.0.0.1:20000/" }] },
    {
      read: async () => wallet,
      signValidatorRewardClaim: async (_id, password, request) => {
        assert.equal(password, "wallet-password");
        assert.equal(request.validatorAddress, validator);
        return signed;
      },
    },
  );
  service.rpc = async (_node, method) => {
    if (method === "getValidatorSet")
      return {
        validators: [
          {
            account_address: validator,
            staker_address: wallet.publicKey,
            withdrawable_reward_lamports: "10000",
          },
        ],
      };
    if (method === "getNodeStatus")
      return { chain_id: "synthetic", chain_identity_hash: recent };
    if (method === "getLatestBlockhash") return { blockhash: recent };
    if (method === "sendTransaction") {
      sends++;
      return new Promise((done) => {
        finish = done;
      });
    }
    if (method === "getTransaction") return { found: true, finalized: true };
    assert.fail(method);
  };
  const quote = await service.quote({
    nodeID: "node",
    walletID: "owner",
    validatorAddress: validator,
  });
  const input = {
    quoteID: quote.quoteID,
    password: "wallet-password",
    amountLamports: "10000",
  };
  await assert.rejects(
    service.claim({ ...input, amountLamports: "10001" }),
    /超过/,
  );
  const first = service.claim(input);
  await assert.rejects(service.claim(input), /正在领取/);
  await new Promise(setImmediate);
  assert.equal(sends, 1);
  finish(signed.signature);
  assert.equal((await first).finalized, true);
  await assert.rejects(service.claim(input), /过期/);
  await service.close();
  await assert.rejects(
    service.quote({
      nodeID: "node",
      walletID: "owner",
      validatorAddress: validator,
    }),
    /关闭/,
  );
});

test("underfunded validators remain observable but cannot quote or sign a withdrawal", async () => {
  let signs = 0;
  const owner = base58(Buffer.alloc(32, 26));
  const service = new RewardClaims(
    { nodes: [{ id: "node", rpc: "http://127.0.0.1:20000/" }] },
    {
      read: async () => ({ publicKey: owner }),
      signValidatorRewardClaim: async () => {
        signs++;
        assert.fail("must not sign");
      },
    },
  );
  service.rpc = async (_node, method) =>
    method === "getValidatorSet"
      ? {
          validators: [
            {
              account_address: validator,
              staker_address: owner,
              withdrawable_reward_lamports: "0",
              reward_withdrawal_error: "principal or rent is not fully backed",
            },
          ],
        }
      : { chain_id: "synthetic", chain_identity_hash: recent };
  await assert.rejects(
    service.quote({
      nodeID: "node",
      walletID: "owner",
      validatorAddress: validator,
    }),
    /暂不能领取/,
  );
  assert.equal(signs, 0);
  await service.close();
});
