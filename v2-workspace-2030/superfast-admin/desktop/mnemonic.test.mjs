import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { WalletVault, decryptWallet, seedPublicKey } from "./wallets.mjs";
import {
  STANDARD_RECOVERY,
  LEGACY_RECOVERY,
  DERIVATION_PATH,
  slip10Seed,
  entropySeed,
  entropyWords,
  wordsEntropy,
} from "./mnemonic.mjs";

test("published SLIP-0010 and BIP39 vectors match independently fixed values", () => {
  const seed = Buffer.from("000102030405060708090a0b0c0d0e0f", "hex");
  assert.equal(
    slip10Seed(seed, []).toString("hex"),
    "2b4be7f19ee27bbf30c667b642d5f4aa69fd169872f8fc3059c08ebae2eb19e7",
  );
  assert.equal(
    slip10Seed(seed, [0, 1]).toString("hex"),
    "b1d0bad404bf35da785a64ca1ac54b2617211d2777696fbffaf208f746ae84f2",
  );
  const words =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
  assert.equal(entropyWords(Buffer.alloc(16)), words);
  // Independently checked with superfast-node/utils.GetSuperfastKeyPairFromMnemonicString(phrase,0,0).
  const accountSeed = entropySeed(Buffer.alloc(16));
  assert.equal(
    seedPublicKey(accountSeed),
    "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk",
  );
  accountSeed.fill(0);
  const entropy = wordsEntropy(words.toUpperCase().replaceAll(" ", "　"));
  assert(entropy.equals(Buffer.alloc(16)));
  assert.throws(() => wordsEntropy(words.replace("about", "zoo")), /校验和/);
});

test("12/24-word drafts require backup confirmation; encrypted backup and phrase restore preserve address", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-mnemonic-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const password = "mnemonic-test-password-28";
  for (const wordCount of [12, 24]) {
    const vault = new WalletVault(join(root, `new-${wordCount}`));
    const draft = await vault.prepareMnemonic({
      name: "Synthetic HD wallet",
      password,
      wordCount,
    });
    t.after(() => vault.discardDraft());
    assert.equal(draft.mnemonic.split(" ").length, wordCount);
    assert.equal((await vault.list()).length, 0);
    assert.equal(draft.path, DERIVATION_PATH);
    await assert.rejects(
      vault.confirmMnemonic({
        draftID: draft.draftID,
        answers: ["bad", "bad", "bad"],
      }),
      /确认未通过/,
    );
    assert.equal((await vault.list()).length, 0);
    const words = draft.mnemonic.split(" ");
    const wallet = await vault.confirmMnemonic({
      draftID: draft.draftID,
      answers: draft.challenge.map((i) => words[i]),
    });
    assert.equal(wallet.address, draft.address);
    assert.equal(wallet.recoveryKind, STANDARD_RECOVERY);
    assert.equal(vault.draft, undefined);
    assert(!Object.hasOwn(wallet, "mnemonic"));
    const backup = await vault.backup(wallet.id);
    assert(!backup.includes(draft.mnemonic));
    assert(!backup.includes(password));
    const plain = await decryptWallet(JSON.parse(backup), password);
    assert.equal(seedPublicKey(plain), wallet.publicKey);
    plain.fill(0);
    const revealed = await vault.revealMnemonic({ id: wallet.id, password });
    assert.equal(revealed.mnemonic, draft.mnemonic);
    const restored = new WalletVault(join(root, `restored-${wordCount}`));
    const result = await restored.restoreMnemonic({
      name: "Recovered",
      password: "a-new-encryption-password",
      mnemonic: draft.mnemonic,
      recoveryKind: STANDARD_RECOVERY,
    });
    assert.equal(result.address, wallet.address);
    await assert.rejects(
      restored.restoreMnemonic({
        name: "Duplicate",
        password,
        mnemonic: draft.mnemonic,
        recoveryKind: STANDARD_RECOVERY,
      }),
      /已经存在/,
    );
    const file = join(root, `encrypted-${wordCount}.json`);
    await writeFile(file, backup);
    const imported = new WalletVault(join(root, `imported-${wordCount}`));
    assert.equal(
      (await imported.importFile(file, password)).address,
      wallet.address,
    );
    assert.equal(
      (await imported.revealMnemonic({ id: wallet.id, password })).mnemonic,
      draft.mnemonic,
    );
  }
});

test("legacy wallet gains a reversible 24-word backup without changing any original bytes", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-legacy-words-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vault = new WalletVault(root),
    password = "legacy-test-password-28";
  const wallet = await vault.create({ name: "Existing wallet", password });
  const before = await readFile(vault.path(wallet.id));
  await assert.rejects(
    vault.revealMnemonic({ id: wallet.id, password: "wrong-password-29" }),
    /密码/,
  );
  const backup = await vault.revealMnemonic({ id: wallet.id, password });
  assert.equal(backup.recoveryKind, LEGACY_RECOVERY);
  assert.equal(backup.mnemonic.split(" ").length, 24);
  assert(before.equals(await readFile(vault.path(wallet.id))));
  const restored = await new WalletVault(
    join(root, "legacy-recovery"),
  ).restoreMnemonic({
    name: "Same address",
    password,
    mnemonic: backup.mnemonic,
    recoveryKind: LEGACY_RECOVERY,
  });
  assert.equal(restored.address, wallet.address);
  const standard = await new WalletVault(
    join(root, "different-format"),
  ).restoreMnemonic({
    name: "Different derivation",
    password,
    mnemonic: backup.mnemonic,
    recoveryKind: STANDARD_RECOVERY,
  });
  assert.notEqual(standard.address, wallet.address);
});

test("cancel, expiry, invalid phrases and metadata tampering fail without committing a wallet", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "superfast-mnemonic-cancel-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vault = new WalletVault(root),
    password = "isolated-test-password-28";
  const input = { name: "Temporary", password, wordCount: 12 };
  const first = await vault.prepareMnemonic(input),
    secret = vault.draft.entropy;
  vault.discardDraft(first.draftID);
  assert(secret.every((x) => x === 0));
  await assert.rejects(
    vault.confirmMnemonic({ draftID: first.draftID, answers: [] }),
    /过期/,
  );
  const second = await vault.prepareMnemonic(input);
  vault.draft.expiresAt = Date.now() - 1;
  await assert.rejects(
    vault.confirmMnemonic({ draftID: second.draftID, answers: [] }),
    /过期/,
  );
  assert.equal(vault.draft, undefined);
  await assert.rejects(
    vault.restoreMnemonic({
      name: "Bad",
      password,
      mnemonic: "private-secret-never-echo",
      recoveryKind: STANDARD_RECOVERY,
    }),
    (e) => !e.message.includes("private-secret") && /校验和/.test(e.message),
  );
  assert.equal((await vault.list()).length, 0);
  const third = await vault.prepareMnemonic(input);
  const value = structuredClone(vault.draft.value);
  value.recovery.path = "m/44'/501'/1'/0'";
  await assert.rejects(decryptWallet(value, password), /派生参数/);
  value.recovery.path = DERIVATION_PATH;
  value.name = "Tampered";
  await assert.rejects(decryptWallet(value, password), /损坏/);
  vault.discardDraft(third.draftID);
});
