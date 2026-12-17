import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  WalletVault,
  base58,
  seedPublicKey,
  encryptWallet,
  decryptWallet,
} from "./wallets.mjs";

test("offline wallet Ed25519 public key matches the public RFC 8032 vector", () => {
  // Published interoperability vector, never a user's key.
  const vector = Buffer.from(
    "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
    "hex",
  );
  const publicBytes = Buffer.from(
    "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
    "hex",
  );
  assert.equal(seedPublicKey(vector), base58(publicBytes));
  assert.equal(base58(Buffer.alloc(32)), "1".repeat(32));
});

test("create, backup and recovery work offline and expose only public metadata", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-offline-wallet-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = new WalletVault(join(root, "source")),
    restored = new WalletVault(join(root, "restored"));
  const password = "offline-test-password-28";
  const wallet = await source.create({ name: "Offline account", password });
  assert.deepEqual(Object.keys(wallet).sort(), [
    "address",
    "createdAt",
    "id",
    "name",
    "publicKey",
    "recoveryKind",
  ]);
  assert.equal(wallet.address, "T" + wallet.publicKey);
  assert.equal((await source.list()).length, 1);
  const backup = await source.backup(wallet.id);
  assert(!backup.includes(password));
  const value = JSON.parse(backup);
  const seed = await decryptWallet(value, password);
  assert.equal(seedPublicKey(seed), wallet.publicKey);
  assert(
    !backup.includes(seed.toString("hex")) &&
      !backup.includes(seed.toString("base64")),
  );
  seed.fill(0);
  const file = join(root, "backup.json");
  await writeFile(file, backup);
  await assert.rejects(
    restored.importFile(file, "another-password-28"),
    /密码不正确/,
  );
  assert.equal((await restored.list()).length, 0);
  const recovered = await restored.importFile(file, password);
  assert.equal(recovered.address, wallet.address);
  await assert.rejects(restored.importFile(file, password), /已经存在/);
  const reopened = new WalletVault(join(root, "restored"));
  assert.equal((await reopened.list())[0].publicKey, wallet.publicKey);
  await assert.rejects(reopened.backup("../outside"), /ID 无效/);
  const invalid = join(root, "not-an-encrypted-wallet.json");
  await writeFile(invalid, "private-seed-DO-NOT-ECHO");
  await assert.rejects(
    new WalletVault(join(root, "other")).importFile(invalid, password),
    (error) => error.message === "加密钱包文件格式无效或不受支持",
  );
});

test("wallet encryption rejects altered public metadata, invalid passwords and hostile KDF costs", async () => {
  const seed = randomBytes(32),
    password = "offline-test-password-32";
  const value = await encryptWallet(seed, "Synthetic test account", password);
  seed.fill(0);
  const changed = structuredClone(value);
  changed.name = "altered";
  await assert.rejects(decryptWallet(changed, password), /已损坏/);
  const costly = structuredClone(value);
  costly.crypto.n = 2147483648;
  await assert.rejects(decryptWallet(costly, password), /不支持/);
  await assert.rejects(encryptWallet(randomBytes(32), "test", "short"), /12/);
  const forged = structuredClone(value);
  forged.publicKey = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP";
  forged.address = "T" + forged.publicKey;
  await assert.rejects(decryptWallet(forged, password), /身份信息无效/);
});
