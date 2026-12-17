import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WalletVault } from "./wallets.mjs";

test("bootstrap wallet only authorizes the fixed per-node self-stake domain", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-bootstrap-wallet-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vault = new WalletVault(root),
    password = "synthetic-bootstrap-password-29",
    wallet = await vault.create({ name: "Synthetic owner", password });
  const request = {
    chain_id: "superfast-stage-synthetic",
    node_name: "Synthetic node",
    peer_id: wallet.publicKey,
    advertised_ip: "127.0.0.1",
    advertised_port: 22001,
    network: "tcp",
    staker_address: wallet.publicKey,
    validator_address: wallet.publicKey,
    consensus_public_key: wallet.publicKey,
    bls_public_key_base64: "c3ludGhldGlj",
    stake_lamports: 100000000,
    commission_bps: 500,
    registered_at_unix_milli: Date.now(),
    staker_signature: "",
    signature: "synthetic-consensus-signature",
  };
  await assert.rejects(
    vault.signBootstrapRegistration(wallet.id, "wrong-password", request),
    /密码/,
  );
  for (const bad of [
    { ...request, stake_lamports: 1 },
    { ...request, staker_address: "other" },
    { ...request, chain_id: "other-chain" },
    { ...request, peer_id: "arbitrary" },
    { ...request, node_name: "name\nspoof" },
    { ...request, private_key: "forbidden" },
    { ...request, registered_at_unix_milli: 1 },
  ])
    await assert.rejects(
      vault.signBootstrapRegistration(wallet.id, password, bad),
    );
  const signed = await vault.signBootstrapRegistration(
    wallet.id,
    password,
    request,
  );
  assert(signed.staker_signature);
  assert.deepEqual({ ...signed, staker_signature: "" }, request);
  assert(!JSON.stringify(signed).includes(password));
});
