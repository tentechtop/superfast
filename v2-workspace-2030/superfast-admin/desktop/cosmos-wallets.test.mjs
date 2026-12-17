import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { CosmosWallets, walletIdentity } from "./cosmos/wallets.mjs";
import { Mnemonic, getBytes } from "ethers";

const words = "test test test test test test test test test test test junk"; // Published development vector, never funded.
const password = "isolatedtestpassword";
async function fixture(t) {
  const dir = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-wallet-"),
  );
  const vault = new CosmosWallets(dir);
  await vault.load();
  t.after(() => vault.lock());
  return { dir, vault };
}
test("Cosmos mnemonic recovery uses the Ethereum coin-60 path and keeps password separate", async (t) => {
  const { vault, dir } = await fixture(t);
  const identity = walletIdentity(getBytes(Mnemonic.fromPhrase(words).entropy));
  assert.equal(identity.ethereum, "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
  const first = await vault.restore({ name: "公开验收向量", words, password });
  assert.equal(first.wallets[0].ethereum, identity.ethereum);
  const raw = await readFile(vault.file, "utf8");
  for (const secret of [
    words,
    password,
    Mnemonic.fromPhrase(words).entropy.slice(2),
    Buffer.from(getBytes(Mnemonic.fromPhrase(words).entropy)).toString(
      "base64",
    ),
  ])
    assert.equal(raw.includes(secret), false);
  await assert.rejects(vault.restore({ name: "重复", words }), /已经存在/);
  const changedPassword = password + "changed";
  await vault.changePassword(password, changedPassword);
  vault.lock();
  const reopen = new CosmosWallets(dir);
  t.after(() => reopen.lock());
  await reopen.load();
  assert.deepEqual(reopen.status(), { initialized: true, locked: true });
  await reopen.unlock(changedPassword);
  assert.equal(reopen.status().wallets[0].address, identity.address);
  assert.equal(
    (
      await reopen.backup(first.wallets[0].id, changedPassword)
    ).words.join(" "),
    words,
  );
  await assert.rejects(reopen.backup(first.wallets[0].id, password), /密码/);
});
test("first creation requires backup confirmation; multiple wallets have independent identities", async (t) => {
  const { vault } = await fixture(t);
  const d = await vault.begin({ name: "一", count: 12, password });
  await assert.rejects(
    vault.confirm({ token: d.token, answers: ["wrong", "wrong", "wrong"] }),
    /不匹配/,
  );
  assert.equal(vault.status().initialized, false);
  await vault.confirm({
    token: d.token,
    answers: d.indices.map((i) => d.words[i]),
  });
  d.words = [];
  const b = await vault.begin({ name: "二", count: 24 });
  await vault.confirm({
    token: b.token,
    answers: b.indices.map((i) => b.words[i]),
  });
  b.words = [];
  const saved = vault.status();
  assert.equal(saved.wallets.length, 2);
  assert.notEqual(saved.wallets[0].address, saved.wallets[1].address);
  assert.equal(JSON.stringify(saved).includes("entropy"), false);
  await vault.select(saved.wallets[0].id);
  vault.lock();
  assert.throws(
    () => vault.signGovernance(saved.wallets[0].address, new Uint8Array()),
    /解锁/,
  );
  await vault.unlock(password);
  assert.equal(vault.status().activeId, saved.wallets[0].id);
});
test("lock cancels asynchronous unlock/setup and invalidates pending mnemonic draft", async (t) => {
  const { vault } = await fixture(t);
  const pending = vault.restore({ name: "一", words, password });
  vault.lock();
  await assert.rejects(pending, /取消|锁定/);
  assert.equal(vault.unlocked, false);
  await vault.restore({ name: "一", words, password });
  vault.lock();
  const unlock = vault.unlock(password);
  vault.lock();
  await assert.rejects(unlock, /取消/);
  assert.equal(vault.unlocked, false);
  const other = await fixture(t),
    draft = await other.vault.begin({ name: "草稿", count: 12, password });
  other.vault.lock();
  await assert.rejects(
    other.vault.confirm({
      token: draft.token,
      answers: draft.indices.map((i) => draft.words[i]),
    }),
    /过期/,
  );
  assert.equal(other.vault.status().initialized, false);
});
test("encrypted vault rejects wrong password, tampering, untrusted KDF parameters, and weak setup passwords", async (t) => {
  const { vault, dir } = await fixture(t);
  await assert.rejects(
    vault.restore({ name: "一", words, password: "short" }),
    /6/,
  );
  await assert.rejects(
    vault.restore({ name: "一", words, password: "abc-123" }),
    /大小写字母/,
  );
  await vault.restore({ name: "一", words, password });
  vault.lock();
  await assert.rejects(vault.unlock(password + "wrong"), /密码/);
  await assert.rejects(vault.unlock(password), /频繁/);
  const file = JSON.parse(await readFile(vault.file, "utf8"));
  file.ciphertext =
    (file.ciphertext[0] === "A" ? "B" : "A") + file.ciphertext.slice(1);
  await writeFile(vault.file, JSON.stringify(file));
  const reopen = new CosmosWallets(dir);
  await reopen.load();
  await assert.rejects(reopen.unlock(password), /损坏/);
  file.kdf = "arbitrary";
  await writeFile(vault.file, JSON.stringify(file));
  await assert.rejects(new CosmosWallets(dir).load(), /无法读取/);
});
