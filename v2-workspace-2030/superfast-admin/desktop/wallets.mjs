import { validatorRewardMessage } from "./reward-message.mjs";
import { transferMessage, validateFresh } from "../shared/native-wallet.mjs";
import {
  randomBytes,
  randomUUID,
  createPrivateKey,
  createPublicKey,
  createCipheriv,
  createDecipheriv,
  scrypt,
  sign,
  randomInt,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdir, readdir, readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parse, stringify } from "lossless-json";
import {
  STANDARD_RECOVERY,
  LEGACY_RECOVERY,
  DERIVATION_PATH,
  entropySeed,
  entropyWords,
  wordsEntropy,
  normalizeMnemonic,
} from "./mnemonic.mjs";

const derive = promisify(scrypt);
const FORMAT = "superfast.ed25519.keystore.v1";
const HD_FORMAT = "superfast.ed25519.mnemonic-keystore.v2";
const GENESIS = "9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP";
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const PRIVATE_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const PUBLIC_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const PARAMETERS = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const isID = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
export function base58(bytes) {
  let number = BigInt("0x" + Buffer.from(bytes).toString("hex")),
    text = "";
  while (number) {
    text = ALPHABET[Number(number % 58n)] + text;
    number /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = "1" + text;
  }
  return text;
}
export function seedPublicKey(seed) {
  if (!Buffer.isBuffer(seed) || seed.length !== 32)
    throw new Error("钱包密钥格式无效");
  const encoded = Buffer.concat([PRIVATE_PREFIX, seed]);
  try {
    const key = createPrivateKey({
      key: encoded,
      format: "der",
      type: "pkcs8",
    });
    const publicDER = createPublicKey(key).export({
      format: "der",
      type: "spki",
    });
    if (
      publicDER.length !== 44 ||
      !publicDER.subarray(0, 12).equals(PUBLIC_PREFIX)
    )
      throw new Error("钱包公钥格式无效");
    return base58(publicDER.subarray(12));
  } finally {
    encoded.fill(0);
  }
}
function passwordBytes(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    Buffer.byteLength(password) > 512
  )
    throw new Error("钱包密码至少需要 12 个字符，且不超过 512 字节");
  return Buffer.from(password, "utf8");
}
function nameOf(name) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 48 ||
    /[\x00-\x1f\x7f]/.test(name)
  )
    throw new Error("钱包名称需要 1–48 个字符");
  return name.trim();
}
const aad = (value) =>
  Buffer.from(
    JSON.stringify([
      value.format,
      value.id,
      value.name,
      value.publicKey,
      value.address,
      value.createdAt,
      ...(value.format === HD_FORMAT
        ? [
            value.recovery.kind,
            value.recovery.language,
            Number(String(value.recovery.wordCount)),
            value.recovery.path,
            value.recovery.passphrase,
          ]
        : []),
    ]),
  );
function exactKeys(value, expected) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== expected.length ||
    expected.some((key) => !Object.hasOwn(value, key))
  )
    throw new Error("加密钱包文件格式无效");
}
function decode(value, length) {
  if (typeof value !== "string") throw new Error("加密钱包文件格式无效");
  const bytes = Buffer.from(value, "base64");
  if (bytes.length !== length || bytes.toString("base64") !== value)
    throw new Error("加密钱包文件格式无效");
  return bytes;
}
export function validateKeystore(value) {
  const hd = value?.format === HD_FORMAT;
  exactKeys(value, [
    "format",
    "id",
    "name",
    "publicKey",
    "address",
    "createdAt",
    "crypto",
    ...(hd ? ["recovery"] : []),
  ]);
  if (
    ![FORMAT, HD_FORMAT].includes(value.format) ||
    !isID(value.id) ||
    nameOf(value.name) !== value.name ||
    typeof value.publicKey !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.publicKey) ||
    value.publicKey === GENESIS ||
    value.address !== "T" + value.publicKey ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    throw new Error("加密钱包身份信息无效");
  if (hd) {
    exactKeys(value.recovery, [
      "kind",
      "language",
      "wordCount",
      "path",
      "passphrase",
    ]);
    const r = value.recovery;
    if (
      r.kind !== STANDARD_RECOVERY ||
      r.language !== "english" ||
      ![12, 15, 18, 21, 24].includes(Number(String(r.wordCount))) ||
      r.path !== DERIVATION_PATH ||
      r.passphrase !== false
    )
      throw new Error("不支持的助记词派生参数");
  }
  let number = 0n;
  for (const char of value.publicKey)
    number = number * 58n + BigInt(ALPHABET.indexOf(char));
  let bytes = 0;
  while (number) {
    bytes++;
    number >>= 8n;
  }
  if (bytes + (value.publicKey.match(/^1*/)?.[0].length || 0) !== 32)
    throw new Error("钱包公钥长度无效");
  exactKeys(value.crypto, [
    "kdf",
    "n",
    "r",
    "p",
    "salt",
    "iv",
    "tag",
    "ciphertext",
  ]);
  const c = value.crypto;
  if (
    c.kdf !== "scrypt" ||
    String(c.n) !== "65536" ||
    String(c.r) !== "8" ||
    String(c.p) !== "1"
  )
    throw new Error("不支持的加密钱包参数");
  decode(c.salt, 16);
  decode(c.iv, 12);
  decode(c.tag, 16);
  decode(
    c.ciphertext,
    hd ? (Number(String(value.recovery.wordCount)) / 3) * 4 : 32,
  );
  return value;
}
export const walletPublic = (value) => ({
  id: value.id,
  name: value.name,
  address: value.address,
  publicKey: value.publicKey,
  createdAt: value.createdAt,
  recoveryKind:
    value.format === HD_FORMAT ? STANDARD_RECOVERY : LEGACY_RECOVERY,
});
function parseKeystore(raw) {
  try {
    return validateKeystore(parse(raw));
  } catch {
    // Importing the wrong file must never echo its contents into an IPC error.
    throw new Error("加密钱包文件格式无效或不受支持");
  }
}
export async function encryptWallet(seed, name, password) {
  return encryptPayload(seed, name, password);
}
export async function encryptMnemonicWallet(entropy, name, password) {
  return encryptPayload(entropy, name, password, {
    kind: STANDARD_RECOVERY,
    language: "english",
    wordCount: (entropy.length / 4) * 3,
    path: DERIVATION_PATH,
    passphrase: false,
  });
}
async function encryptPayload(payload, name, password, recovery) {
  const pass = passwordBytes(password);
  let key, seed;
  try {
    seed = recovery ? entropySeed(payload) : Buffer.from(payload);
    const publicKey = seedPublicKey(seed);
    if (publicKey === GENESIS) throw new Error("不能替代固定创世账户");
    const value = {
      format: recovery ? HD_FORMAT : FORMAT,
      id: randomUUID(),
      name: nameOf(name),
      publicKey,
      address: "T" + publicKey,
      createdAt: new Date().toISOString(),
      ...(recovery ? { recovery } : {}),
    };
    const salt = randomBytes(16),
      iv = randomBytes(12);
    key = await derive(pass, salt, 32, PARAMETERS);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad(value));
    const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
    value.crypto = {
      kdf: "scrypt",
      n: 65536,
      r: 8,
      p: 1,
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    };
    return value;
  } finally {
    pass.fill(0);
    key?.fill(0);
    seed?.fill(0);
  }
}
export async function decryptWallet(value, password) {
  const payload = await decryptPayload(value, password);
  if (value.format === FORMAT) return payload;
  try {
    return entropySeed(payload);
  } finally {
    payload.fill(0);
  }
}
async function decryptPayload(value, password) {
  validateKeystore(value);
  const pass = passwordBytes(password);
  let key, seed, payload;
  try {
    const c = value.crypto;
    key = await derive(pass, decode(c.salt, 16), 32, PARAMETERS);
    const cipher = createDecipheriv("aes-256-gcm", key, decode(c.iv, 12));
    cipher.setAAD(aad(value));
    cipher.setAuthTag(decode(c.tag, 16));
    payload = Buffer.concat([
      cipher.update(
        decode(
          c.ciphertext,
          value.format === HD_FORMAT
            ? (Number(String(value.recovery.wordCount)) / 3) * 4
            : 32,
        ),
      ),
      cipher.final(),
    ]);
    seed =
      value.format === HD_FORMAT ? entropySeed(payload) : Buffer.from(payload);
    if (seedPublicKey(seed) !== value.publicKey)
      throw new Error("identity mismatch");
    return payload;
  } catch {
    payload?.fill(0);
    throw new Error("密码不正确或备份文件已损坏");
  } finally {
    pass.fill(0);
    key?.fill(0);
    seed?.fill(0);
  }
}
export class WalletVault {
  constructor(root) {
    this.directory = join(root, "wallets");
    this.pending = false;
    this.draft = undefined;
  }
  path(id) {
    if (!isID(id)) throw new Error("钱包 ID 无效");
    return join(this.directory, id + ".json");
  }
  async read(id) {
    const path = this.path(id);
    if (!(await stat(path)).isFile() || (await stat(path)).size > 65536)
      throw new Error("钱包文件过大或无效");
    const value = parseKeystore(await readFile(path, "utf8"));
    if (value.id !== id) throw new Error("钱包文件身份不一致");
    return value;
  }
  async list() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const entries = [];
    for (const file of await readdir(this.directory)) {
      if (!file.endsWith(".json") || !isID(file.slice(0, -5))) continue;
      const value = await this.read(file.slice(0, -5));
      if (value.id !== file.slice(0, -5)) throw new Error("钱包文件身份不一致");
      entries.push(walletPublic(value));
    }
    return entries.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async mutate(action) {
    if (this.pending) throw new Error("正在处理钱包，请稍候");
    this.pending = true;
    try {
      if ((await this.list()).length >= 32)
        throw new Error("最多保存 32 个钱包");
      return await action();
    } finally {
      this.pending = false;
    }
  }
  async create(input) {
    exactKeys(input, ["name", "password"]);
    return this.mutate(async () => {
      const seed = randomBytes(32);
      try {
        const value = await encryptWallet(seed, input.name, input.password);
        await writeFile(
          this.path(value.id),
          JSON.stringify(value, null, 2) + "\n",
          { flag: "wx", mode: 0o600, flush: true },
        );
        return walletPublic(value);
      } finally {
        seed.fill(0);
      }
    });
  }
  discardDraft(id) {
    if (this.draft && (id === undefined || this.draft.id === id)) {
      clearTimeout(this.draft.timer);
      this.draft.entropy.fill(0);
      this.draft = undefined;
    }
    return { discarded: true };
  }
  async prepareMnemonic(input) {
    exactKeys(input, ["name", "password", "wordCount"]);
    if (![12, 24].includes(input.wordCount))
      throw new Error("请选择 12 或 24 个助记词");
    return this.mutate(async () => {
      this.discardDraft();
      const entropy = randomBytes((input.wordCount / 3) * 4);
      try {
        const value = await encryptMnemonicWallet(
          entropy,
          input.name,
          input.password,
        );
        const selected = new Set();
        while (selected.size < 3) selected.add(randomInt(input.wordCount));
        const id = randomUUID(),
          expiresAt = Date.now() + 5 * 60 * 1000;
        this.draft = {
          id,
          value,
          entropy,
          expiresAt,
          challenge: [...selected].sort((a, b) => a - b),
        };
        this.draft.timer = setTimeout(
          () => this.discardDraft(id),
          5 * 60 * 1000,
        );
        this.draft.timer.unref?.();
        return {
          draftID: id,
          mnemonic: entropyWords(entropy),
          address: value.address,
          publicKey: value.publicKey,
          recoveryKind: STANDARD_RECOVERY,
          path: DERIVATION_PATH,
          expiresAt,
          challenge: this.draft.challenge,
        };
      } catch (error) {
        entropy.fill(0);
        throw error;
      }
    });
  }
  async confirmMnemonic(input) {
    exactKeys(input, ["draftID", "answers"]);
    return this.mutate(async () => {
      const d = this.draft;
      if (!d || d.id !== input.draftID || d.expiresAt <= Date.now()) {
        this.discardDraft();
        throw new Error("助记词备份已过期，请重新创建");
      }
      const words = entropyWords(d.entropy).split(" ");
      if (
        !Array.isArray(input.answers) ||
        input.answers.length !== 3 ||
        input.answers.some(
          (s, i) =>
            typeof s !== "string" ||
            s.length > 20 ||
            normalizeMnemonic(s) !== words[d.challenge[i]],
        )
      )
        throw new Error("备份确认未通过，请核对指定位置的单词");
      await this.rejectDuplicate(d.value.publicKey);
      await writeFile(
        this.path(d.value.id),
        JSON.stringify(d.value, null, 2) + "\n",
        { flag: "wx", mode: 0o600, flush: true },
      );
      const result = walletPublic(d.value);
      this.discardDraft(d.id);
      return result;
    });
  }
  async rejectDuplicate(publicKey) {
    if ((await this.list()).some((w) => w.publicKey === publicKey))
      throw new Error("该地址的钱包已经存在，不会覆盖现有钱包");
  }
  async restoreMnemonic(input) {
    exactKeys(input, ["name", "password", "mnemonic", "recoveryKind"]);
    if (![STANDARD_RECOVERY, LEGACY_RECOVERY].includes(input.recoveryKind))
      throw new Error("请选择正确的钱包恢复类型");
    return this.mutate(async () => {
      const entropy = wordsEntropy(input.mnemonic);
      try {
        if (input.recoveryKind === LEGACY_RECOVERY && entropy.length !== 32)
          throw new Error("旧版钱包备份必须为 24 个单词");
        const value =
          input.recoveryKind === STANDARD_RECOVERY
            ? await encryptMnemonicWallet(entropy, input.name, input.password)
            : await encryptWallet(entropy, input.name, input.password);
        await this.rejectDuplicate(value.publicKey);
        await writeFile(
          this.path(value.id),
          JSON.stringify(value, null, 2) + "\n",
          { flag: "wx", mode: 0o600, flush: true },
        );
        return walletPublic(value);
      } finally {
        entropy.fill(0);
      }
    });
  }
  async revealMnemonic(input) {
    exactKeys(input, ["id", "password"]);
    if (this.pending) throw new Error("正在处理钱包，请稍候");
    this.pending = true;
    try {
      const value = await this.read(input.id);
      const payload = await decryptPayload(value, input.password);
      try {
        return {
          mnemonic: entropyWords(payload),
          recoveryKind:
            value.format === HD_FORMAT ? STANDARD_RECOVERY : LEGACY_RECOVERY,
          path:
            value.format === HD_FORMAT
              ? DERIVATION_PATH
              : "原始 Ed25519 seed（不派生）",
          address: value.address,
          expiresAt: Date.now() + 60000,
        };
      } finally {
        payload.fill(0);
      }
    } finally {
      this.pending = false;
    }
  }
  async importFile(path, password) {
    return this.mutate(async () => {
      const info = await stat(path);
      if (!info.isFile() || info.size > 65536)
        throw new Error("请选择不超过 64 KiB 的加密钱包文件");
      const raw = await readFile(path, "utf8"),
        value = parseKeystore(raw);
      const seed = await decryptWallet(value, password);
      seed.fill(0);
      try {
        await writeFile(this.path(value.id), raw, {
          flag: "wx",
          mode: 0o600,
          flush: true,
        });
      } catch (error) {
        if (error.code === "EEXIST")
          throw new Error("该钱包已经存在，不会覆盖现有钱包");
        throw error;
      }
      return walletPublic(value);
    });
  }
  async backup(id) {
    return stringify(await this.read(id), null, 2) + "\n";
  }
  // Internal main-process operation. No generic signing method is exposed to
  // IPC/HTTP: callers supply the core's fresh node/chain ownership requests.
  async signNodeOwnership(id, password, requests) {
    const value = await this.read(id);
    if (!Array.isArray(requests) || requests.length !== 4)
      throw new Error("需要四个创世节点的归属请求");
    const messages = requests.map((r) => {
      const fields = [
        "version",
        "owner_public_key",
        "node_peer_id",
        "chain_identity_hash",
        "nonce",
        "signature_base64",
      ];
      exactKeys(r, fields);
      if (
        String(r.version) !== "1" ||
        r.owner_public_key !== value.publicKey ||
        !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(r.node_peer_id) ||
        !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(r.chain_identity_hash) ||
        !/^[0-9a-f]{64}$/.test(r.nonce) ||
        r.signature_base64 !== ""
      )
        throw new Error("节点归属请求与钱包不一致");
      return Buffer.from(
        `superfast.node.deployment.owner.v1\nversion=1\nowner_public_key=${r.owner_public_key}\nnode_peer_id=${r.node_peer_id}\nchain_identity_hash=${r.chain_identity_hash}\nnonce=${r.nonce}\n`,
      );
    });
    const seed = await decryptWallet(value, password);
    const encoded = Buffer.concat([PRIVATE_PREFIX, seed]);
    try {
      const key = createPrivateKey({
        key: encoded,
        format: "der",
        type: "pkcs8",
      });
      return requests.map((r, i) => ({
        ...r,
        version: 1,
        signature_base64: sign(null, messages[i], key).toString("base64"),
      }));
    } finally {
      seed.fill(0);
      encoded.fill(0);
    }
  }

  async signValidatorRewardClaim(id, password, request) {
    const value = await this.read(id);
    if (request.stakerAddress !== value.publicKey)
      throw new Error("只能由验证者归属钱包签名领取");
    const message = validatorRewardMessage(request);
    const seed = await decryptWallet(value, password),
      encoded = Buffer.concat([PRIVATE_PREFIX, seed]);
    try {
      const key = createPrivateKey({
        key: encoded,
        format: "der",
        type: "pkcs8",
      });
      const signature = sign(null, message, key);
      return {
        signature: base58(signature),
        transactionBase64: Buffer.concat([
          Buffer.from([1]),
          signature,
          message,
        ]).toString("base64"),
      };
    } finally {
      seed.fill(0);
      encoded.fill(0);
    }
  }

  // Internal fixed transfer only; the IPC accepts a stored quote ID, never bytes.
  async signNativeTransfer(id, password, intent) {
    const value = await this.read(id);
    if (intent.from !== value.publicKey) throw new Error("转账钱包不一致");
    validateFresh(intent);
    const message = transferMessage(intent);
    const seed = await decryptWallet(value, password),
      encoded = Buffer.concat([PRIVATE_PREFIX, seed]);
    try {
      const key = createPrivateKey({
        key: encoded,
        format: "der",
        type: "pkcs8",
      });
      validateFresh(intent);
      const signature = sign(null, message, key);
      return {
        signature: base58(signature),
        signatureHex: signature.toString("hex"),
      };
    } finally {
      seed.fill(0);
      encoded.fill(0);
    }
  }

  // Internal, fixed-domain self-stake authorization. Only the trusted desktop
  // service supplies a request freshly derived from a local node configuration.
  async signBootstrapRegistration(id, password, r) {
    exactKeys(r, [
      "chain_id",
      "node_name",
      "peer_id",
      "advertised_ip",
      "advertised_port",
      "network",
      "staker_address",
      "validator_address",
      "consensus_public_key",
      "bls_public_key_base64",
      "stake_lamports",
      "commission_bps",
      "registered_at_unix_milli",
      "staker_signature",
      "signature",
    ]);
    const value = await this.read(id);
    const keyText = (s) =>
      typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
    if (
      r.staker_address !== value.publicKey ||
      !/^superfast-stage-[a-zA-Z0-9-]+$/.test(r.chain_id) ||
      typeof r.node_name !== "string" ||
      !r.node_name.trim() ||
      /[\r\n\x00-\x1f]/.test(r.node_name) ||
      r.node_name.length > 128 ||
      ![r.peer_id, r.validator_address, r.consensus_public_key].every(
        keyText,
      ) ||
      r.advertised_ip !== "127.0.0.1" ||
      r.network !== "tcp" ||
      !Number.isInteger(r.advertised_port) ||
      r.advertised_port < 1024 ||
      r.advertised_port > 65535 ||
      String(r.stake_lamports) !== "100000000" ||
      String(r.commission_bps) !== "500" ||
      !Number.isSafeInteger(r.registered_at_unix_milli) ||
      Math.abs(Date.now() - r.registered_at_unix_milli) > 300000 ||
      r.staker_signature !== "" ||
      typeof r.signature !== "string" ||
      !r.signature ||
      typeof r.bls_public_key_base64 !== "string" ||
      !/^[a-zA-Z0-9+/]+={0,2}$/.test(r.bls_public_key_base64)
    )
      throw new Error("质押登记与本机节点、钱包或创世政策不一致");
    const message = Buffer.from(
      [
        "pos-bootstrap-register-v1",
        r.chain_id,
        r.node_name,
        r.peer_id,
        r.advertised_ip,
        String(r.advertised_port),
        r.network,
        r.staker_address,
        r.validator_address,
        r.consensus_public_key,
        r.bls_public_key_base64,
        "100000000",
        "500",
        String(r.registered_at_unix_milli),
      ].join("\n"),
    );
    const seed = await decryptWallet(value, password),
      encoded = Buffer.concat([PRIVATE_PREFIX, seed]);
    try {
      const key = createPrivateKey({
        key: encoded,
        format: "der",
        type: "pkcs8",
      });
      return { ...r, staker_signature: base58(sign(null, message, key)) };
    } finally {
      seed.fill(0);
      encoded.fill(0);
    }
  }
}
