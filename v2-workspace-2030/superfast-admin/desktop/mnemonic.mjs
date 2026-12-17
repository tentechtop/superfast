import { createHmac } from "node:crypto";
import {
  entropyToMnemonic,
  mnemonicToEntropy,
  mnemonicToSeedSync,
} from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

export const STANDARD_RECOVERY = "bip39-slip10-ed25519";
export const LEGACY_RECOVERY = "superfast-raw-seed-words-v1";
export const DERIVATION_PATH = "m/44'/501'/0'/0'";

export function normalizeMnemonic(value) {
  if (typeof value !== "string" || value.length > 2048)
    throw new Error("助记词格式或校验和无效");
  return value.normalize("NFKD").trim().toLowerCase().split(/\s+/u).join(" ");
}
export const entropyWords = (entropy) => entropyToMnemonic(entropy, wordlist);
export function wordsEntropy(words) {
  try {
    const value = mnemonicToEntropy(normalizeMnemonic(words), wordlist);
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  } catch {
    throw new Error("助记词格式或校验和无效，请核对单词与顺序");
  }
}

// Mirrors superfast-node/utils/hd_wallet.go and the SLIP-0010 Ed25519
// hardened-only derivation. Indices are internal, never renderer-provided paths.
export function slip10Seed(seed, indices = [44, 501, 0, 0]) {
  let node = createHmac("sha512", "ed25519 seed").update(seed).digest();
  try {
    for (const index of indices) {
      if (!Number.isInteger(index) || index < 0 || index >= 0x80000000)
        throw new Error("派生路径无效");
      const data = Buffer.alloc(37);
      node.copy(data, 1, 0, 32);
      data.writeUInt32BE(index + 0x80000000, 33);
      let next;
      try {
        next = createHmac("sha512", node.subarray(32)).update(data).digest();
      } finally {
        data.fill(0);
      }
      node.fill(0);
      node = next;
    }
    return Buffer.from(node.subarray(0, 32));
  } finally {
    node.fill(0);
  }
}
export function entropySeed(entropy) {
  // Wallet encryption password is separate from BIP39's optional passphrase.
  // This version deliberately uses the empty BIP39 passphrase, matching core.
  const seed = mnemonicToSeedSync(entropyWords(entropy), "");
  try {
    return slip10Seed(seed);
  } finally {
    seed.fill(0);
  }
}
