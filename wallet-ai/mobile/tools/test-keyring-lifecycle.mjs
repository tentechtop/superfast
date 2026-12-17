// In-memory capability check for the upstream keyring controller. The two
// phrases below are public test vectors; never use them to hold assets.
// This uses Node WebCrypto, not the mobile native Encryptor or a device.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const requireFromApp = createRequire(
  fileURLToPath(new URL("../metamask-mobile/package.json", import.meta.url)),
);
const fromApp = async (name) =>
  import(pathToFileURL(requireFromApp.resolve(name)).href);
const { KeyringController, KeyringTypes } = await fromApp(
  "@metamask/keyring-controller",
);
const { Messenger } = await fromApp("@metamask/messenger");
const encryptor = await fromApp("@metamask/browser-passworder");
const { wordlist } = await fromApp(
  "@metamask/scure-bip39/dist/wordlists/english.js",
);

const phrases = [
  "test test test test test test test test test test test junk",
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
];
const password = randomBytes(32).toString("hex");
// Match @metamask/wallet's importSecretRecoveryPhrase representation.
const bytes = (text) =>
  new Uint8Array(
    new Uint16Array(
      text.split(" ").map((word) => wordlist.indexOf(word)),
    ).buffer,
  );
const makeController = (state) =>
  new KeyringController({
    messenger: new Messenger({ namespace: "KeyringController" }),
    encryptor,
    state,
  });

const generated = makeController();
await generated.createNewVaultAndKeychain(password);
const generatedAccount = (await generated.getAccounts())[0];
assert.ok(generatedAccount);
await generated.setLocked();
await generated.submitPassword(password);
assert.equal((await generated.getAccounts())[0], generatedAccount);

const wallet = makeController();
await wallet.createNewVaultAndRestore(password, bytes(phrases[0]));
await wallet.addNewKeyring(KeyringTypes.hd, {
  mnemonic: bytes(phrases[1]),
  numberOfAccounts: 1,
});
const accounts = (await wallet.getAccounts()).map((value) =>
  value.toLowerCase(),
);
assert.equal(wallet.getKeyringsByType(KeyringTypes.hd).length, 2);
assert.equal(accounts.length, 2);
assert.notEqual(accounts[0], accounts[1]);
const encryptedVault = wallet.state.vault;
assert.equal(typeof encryptedVault, "string");
assert.equal(
  phrases.some((phrase) => encryptedVault.includes(phrase)),
  false,
);
await wallet.setLocked();
assert.equal(wallet.isUnlocked(), false);
await assert.rejects(wallet.submitPassword(`${password}x`));
assert.equal(wallet.isUnlocked(), false);
await wallet.submitPassword(password);
assert.deepEqual(
  (await wallet.getAccounts()).map((value) => value.toLowerCase()),
  accounts,
);

const reloaded = makeController({ vault: encryptedVault });
await reloaded.submitPassword(password);
assert.deepEqual(
  (await reloaded.getAccounts()).map((value) => value.toLowerCase()),
  accounts,
);
const restored = makeController();
await restored.createNewVaultAndRestore(password, bytes(phrases[1]));
assert.equal((await restored.getAccounts())[0].toLowerCase(), accounts[1]);
console.log(
  "PASS: new wallet, independent HD roots, encrypted in-memory vault, lock, wrong password, reload and recovery",
);
