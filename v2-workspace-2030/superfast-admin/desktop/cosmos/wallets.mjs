import {
  randomBytes,
  randomUUID,
  randomInt,
  scrypt,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { HDNodeWallet, Mnemonic, keccak256, getBytes } from "ethers";
import { toBech32 } from "@cosmjs/encoding";

export const walletPath = "m/44'/60'/0'/0/0";
const FORMAT = "superfast.cosmos.wallet-vault/v1",
  AAD = Buffer.from(FORMAT);
const parameters = { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const derive = promisify(scrypt);
function passwordBytes(value, strict = false) {
  if (
    typeof value !== "string" ||
    value.length < 6 ||
    Buffer.byteLength(value) > 512 ||
    (strict && (!/^[A-Za-z0-9]+$/.test(value) || value.length > 128))
  )
    throw new Error(
      strict
        ? "软件密码至少 6 位，只能使用数字和大小写字母。"
        : "软件密码至少 6 位。",
    );
  return Buffer.from(value);
}
function nameOf(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 40 ||
    /[\x00-\x1f]/.test(value)
  )
    throw new Error("钱包名称需为 1–40 个字符。");
  return value.trim();
}
function phraseOf(entropy) {
  return Mnemonic.fromEntropy(entropy).phrase;
}
function deriveWallet(entropy) {
  return HDNodeWallet.fromPhrase(phraseOf(entropy), "", walletPath);
}
export function walletIdentity(entropy) {
  const w = deriveWallet(entropy);
  return {
    address: toBech32("superfast", getBytes(w.address)),
    ethereum: w.address,
    publicKey: w.publicKey,
  };
}
function decode64(value, length) {
  if (typeof value !== "string") throw new Error("加密钱包文件无效。");
  const b = Buffer.from(value, "base64");
  if ((length && b.length !== length) || b.toString("base64") !== value)
    throw new Error("加密钱包文件无效。");
  return b;
}
function envelope(raw) {
  if (raw.length > 100000) throw new Error("钱包库文件过大。");
  const e = JSON.parse(raw);
  if (
    e.format !== FORMAT ||
    e.kdf !== "scrypt-65536-8-1" ||
    Object.keys(e).sort().join() !== "ciphertext,format,iv,kdf,salt,tag"
  )
    throw new Error("钱包库版本或加密参数无效。");
  decode64(e.salt, 16);
  decode64(e.iv, 12);
  decode64(e.tag, 16);
  decode64(e.ciphertext);
  return e;
}
function encrypt(body, key, salt) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(AAD);
  const plain = Buffer.from(JSON.stringify(body));
  try {
    return {
      format: FORMAT,
      kdf: "scrypt-65536-8-1",
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      ciphertext: Buffer.concat([
        cipher.update(plain),
        cipher.final(),
      ]).toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
    };
  } finally {
    plain.fill(0);
  }
}
function decrypt(e, key) {
  const cipher = createDecipheriv("aes-256-gcm", key, decode64(e.iv, 12));
  cipher.setAAD(AAD);
  cipher.setAuthTag(decode64(e.tag, 16));
  let plain;
  try {
    plain = Buffer.concat([
      cipher.update(decode64(e.ciphertext)),
      cipher.final(),
    ]);
    return JSON.parse(plain.toString());
  } catch {
    throw new Error("密码不正确，或加密钱包文件已损坏。");
  } finally {
    plain?.fill(0);
  }
}
export class CosmosWallets {
  #key;
  #salt;
  #wallets = [];
  #active = "";
  #draft;
  #timer;
  #epoch = 0;
  #attempts = 0;
  #retryAt = 0;
  constructor(dataDirectory) {
    this.file = join(dataDirectory, "wallet-vault.json");
    this.exists = false;
  }
  async load() {
    try {
      envelope(await readFile(this.file, "utf8"));
      this.exists = true;
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error("钱包库无法读取，请保留文件并检查安装目录。");
    }
  }
  get unlocked() {
    return Boolean(this.#key) && this.#wallets.length > 0;
  }
  requireUnlocked() {
    if (!this.unlocked) throw new Error("请先输入软件密码解锁。");
  }
  status() {
    return {
      initialized: this.exists,
      locked: !this.unlocked,
      ...(this.unlocked
        ? {
            wallets: this.#wallets.map(({ entropy, ...w }) => w),
            activeId: this.#active,
          }
        : {}),
    };
  }
  lock() {
    this.#epoch++;
    this.cancel();
    this.#key?.fill(0);
    this.#key = undefined;
    this.#salt = undefined;
    for (const w of this.#wallets) w.entropy.fill(0);
    this.#wallets = [];
    this.#active = "";
  }
  cancel() {
    clearTimeout(this.#timer);
    this.#draft?.entropy.fill(0);
    this.#draft?.key?.fill(0);
    this.#draft = undefined;
  }
  async keyFor(password, salt, strict = false) {
    const bytes = passwordBytes(password, strict);
    try {
      return Buffer.from(await derive(bytes, salt, 32, parameters));
    } finally {
      bytes.fill(0);
    }
  }
  async unlock(password) {
    if (Date.now() < this.#retryAt)
      throw new Error("密码尝试过于频繁，请稍后重试。");
    const epoch = this.#epoch,
      e = envelope(await readFile(this.file, "utf8")),
      salt = decode64(e.salt, 16),
      key = await this.keyFor(password, salt);
    let body,
      wallets = [];
    try {
      body = decrypt(e, key);
      if (
        !Array.isArray(body.wallets) ||
        !body.wallets.length ||
        body.wallets.length > 32
      )
        throw new Error("钱包库内容无效。");
      for (const w of body.wallets) {
        const entropy = decode64(w.entropy);
        if (
          ![16, 20, 24, 28, 32].includes(entropy.length) ||
          !/^[-0-9a-f]{36}$/.test(w.id) ||
          nameOf(w.name) !== w.name
        )
          throw new Error("钱包记录无效。");
        const identity = walletIdentity(entropy);
        if (
          identity.address !== w.address ||
          identity.publicKey !== w.publicKey ||
          identity.ethereum !== w.ethereum
        ) {
          entropy.fill(0);
          throw new Error("钱包身份校验失败。");
        }
        wallets.push({ ...w, entropy });
      }
      if (
        new Set(wallets.map((w) => w.address)).size !== wallets.length ||
        new Set(wallets.map((w) => w.id)).size !== wallets.length ||
        !wallets.some((w) => w.id === body.activeId)
      )
        throw new Error("钱包记录重复或默认钱包无效。");
      if (epoch !== this.#epoch) throw new Error("解锁已取消。");
      this.lock();
      this.#key = Buffer.from(key);
      this.#salt = salt;
      this.#wallets = wallets;
      this.#active = body.activeId;
      this.#attempts = 0;
      this.#retryAt = 0;
      return this.status();
    } catch (e) {
      for (const w of wallets) w.entropy.fill(0);
      this.#attempts++;
      this.#retryAt =
        Date.now() +
        Math.min(30000, 1000 * 2 ** Math.min(5, this.#attempts - 1));
      throw e;
    } finally {
      key.fill(0);
    }
  }
  async checkPassword(password) {
    this.requireUnlocked();
    const epoch = this.#epoch,
      key = await this.keyFor(password, this.#salt);
    try {
      if (
        epoch !== this.#epoch ||
        !this.#key ||
        !timingSafeEqual(key, this.#key)
      )
        throw new Error("软件密码不正确或会话已锁定。");
    } finally {
      key.fill(0);
    }
  }
  async persist(
    wallets = this.#wallets,
    activeId = this.#active,
    key = this.#key,
    salt = this.#salt,
  ) {
    const epoch = this.#epoch,
      tmp = this.file + "." + randomUUID() + ".tmp";
    const body = {
      wallets: wallets.map((w) => ({
        ...w,
        entropy: w.entropy.toString("base64"),
      })),
      activeId,
    };
    await writeFile(tmp, JSON.stringify(encrypt(body, key, salt)), {
      flag: "wx",
      mode: 0o600,
    });
    try {
      if (epoch !== this.#epoch) throw new Error("操作期间钱包已锁定。");
      await rename(tmp, this.file);
      this.exists = true;
      if (epoch !== this.#epoch)
        throw new Error("操作期间钱包已锁定，请重新解锁。");
    } finally {
      await unlink(tmp).catch(() => {});
    }
    if (epoch !== this.#epoch)
      throw new Error("操作期间钱包已锁定，请重新解锁。");
  }
  async begin(value) {
    this.cancel();
    const name = nameOf(value.name);
    if (![12, 24].includes(value.count))
      throw new Error("请选择 12 或 24 个助记词。");
    if (this.exists) this.requireUnlocked();
    if (this.#wallets.length >= 32) throw new Error("最多保存 32 个钱包。");
    const epoch = this.#epoch,
      salt = this.exists ? undefined : randomBytes(16),
      key = salt ? await this.keyFor(value.password, salt, true) : undefined;
    if (epoch !== this.#epoch) {
      key?.fill(0);
      throw new Error("操作已取消。");
    }
    const entropy = randomBytes(value.count === 12 ? 16 : 32),
      token = randomUUID(),
      indices = [];
    while (indices.length < 3) {
      const i = randomInt(value.count);
      if (!indices.includes(i)) indices.push(i);
    }
    this.#draft = { name, entropy, token, indices, key, salt };
    this.#timer = setTimeout(() => this.cancel(), 300000);
    this.#timer.unref();
    return {
      token,
      words: phraseOf(entropy).split(" "),
      indices,
      ...walletIdentity(entropy),
    };
  }
  async confirm(value) {
    const d = this.#draft;
    if (!d || d.token !== value.token)
      throw new Error("助记词草稿已过期，请重新创建。");
    if (this.exists) this.requireUnlocked();
    const words = phraseOf(d.entropy).split(" ");
    if (
      !Array.isArray(value.answers) ||
      value.answers.length !== 3 ||
      d.indices.some(
        (n, i) => value.answers[i]?.trim().toLowerCase() !== words[n],
      )
    )
      throw new Error("备份单词不匹配，请按指定位置核对。");
    const w = {
      id: randomUUID(),
      name: d.name,
      ...walletIdentity(d.entropy),
      entropy: Buffer.from(d.entropy),
    };
    const key = this.#key || d.key,
      salt = this.#salt || d.salt;
    try {
      await this.persist([...this.#wallets, w], w.id, key, salt);
      if (!this.#key) {
        this.#key = Buffer.from(key);
        this.#salt = Buffer.from(salt);
      }
      this.#wallets.push(w);
      this.#active = w.id;
      this.cancel();
      return this.status();
    } catch (e) {
      w.entropy.fill(0);
      throw e;
    }
  }
  async restore(value) {
    const name = nameOf(value.name);
    if (this.exists) this.requireUnlocked();
    if (this.#wallets.length >= 32) throw new Error("最多保存 32 个钱包。");
    let entropy;
    try {
      if (typeof value.words !== "string" || value.words.length > 2048)
        throw new Error();
      entropy = Buffer.from(
        getBytes(
          Mnemonic.fromPhrase(
            value.words
              .normalize("NFKD")
              .trim()
              .toLowerCase()
              .split(/\s+/)
              .join(" "),
          ).entropy,
        ),
      );
    } catch {
      throw new Error("助记词单词、顺序或校验和不正确。");
    }
    const identity = walletIdentity(entropy);
    if (this.#wallets.some((w) => w.address === identity.address)) {
      entropy.fill(0);
      throw new Error("这个钱包已经存在。");
    }
    const epoch = this.#epoch,
      salt = this.#salt || randomBytes(16),
      fresh = !this.#key;
    let key;
    try {
      key = this.#key || (await this.keyFor(value.password, salt, fresh));
      if (epoch !== this.#epoch) throw new Error("操作已取消。");
      const w = { id: randomUUID(), name, ...identity, entropy };
      await this.persist([...this.#wallets, w], w.id, key, salt);
      if (fresh) {
        this.#key = Buffer.from(key);
        this.#salt = salt;
      }
      this.#wallets.push(w);
      this.#active = w.id;
      return this.status();
    } catch (e) {
      entropy.fill(0);
      throw e;
    } finally {
      if (fresh) key?.fill(0);
    }
  }
  async select(id) {
    this.requireUnlocked();
    if (!this.#wallets.some((w) => w.id === id))
      throw new Error("钱包不存在。");
    await this.persist(this.#wallets, id);
    this.#active = id;
    return this.status();
  }
  async backup(id, password) {
    await this.checkPassword(password);
    const w = this.#wallets.find((w) => w.id === id);
    if (!w) throw new Error("钱包不存在。");
    return {
      words: phraseOf(w.entropy).split(" "),
      address: w.address,
      path: walletPath,
    };
  }
  async changePassword(oldPassword, newPassword) {
    await this.checkPassword(oldPassword);
    const epoch = this.#epoch,
      salt = randomBytes(16),
      key = await this.keyFor(newPassword, salt, true);
    try {
      if (epoch !== this.#epoch) throw new Error("钱包已锁定。");
      await this.persist(this.#wallets, this.#active, key, salt);
      this.#key.fill(0);
      this.#key = Buffer.from(key);
      this.#salt = salt;
    } finally {
      key.fill(0);
    }
  }
  // Main-process only. Governance and wallet transactions validate their fixed, fully reviewed message types.
  signGovernance(address, bytes) {
    this.requireUnlocked();
    const w = this.#wallets.find((w) => w.address === address);
    if (!w) throw new Error("此签名者的钱包未保存在本机，请导入其外部签名。");
    const signature = deriveWallet(w.entropy).signingKey.sign(keccak256(bytes));
    return Buffer.from(getBytes(signature.r + signature.s.slice(2)));
  }
}
