import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomInt, randomUUID, createCipheriv, createDecipheriv, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { Wallet, HDNodeWallet, Mnemonic, getAddress, parseUnits, keccak256 } from 'ethers';
import { rpc, quantity, formatUnits18, validateNetworkInput } from './rpc.mjs';

const scrypt = promisify(scryptCallback);
const FORMAT = 'superfast-wallet-v1';
const DERIVATION = "m/44'/60'/0'/0/0";
const KDF = Object.freeze({ name: 'scrypt', N: 131072, r: 8, p: 1 });
const IDLE_MS = 5 * 60_000;
const APPROVAL_MS = 90_000;
const MAX256 = (1n << 256n) - 1n;
function fail(message) { throw new Error(message); }
function exact(input, keys) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !keys.includes(key))) fail('参数不正确。');
}
function passwordCheck(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 1024) fail('密码须至少 12 个字符且不超过 1024 字节。');
}
function secretWallet(secret) {
  try {
    if (secret.kind === 'mnemonic' && typeof secret.mnemonic === 'string' && Mnemonic.isValidMnemonic(secret.mnemonic)) {
      return HDNodeWallet.fromPhrase(secret.mnemonic, undefined, DERIVATION);
    }
    if (secret.kind === 'privateKey' && /^0x[0-9a-fA-F]{64}$/.test(secret.privateKey)) return new Wallet(secret.privateKey);
  } catch { /* ethers errors can contain user input; expose only a fixed message. */ }
  fail('助记词或私钥无效。');
}
function header(record) {
  return { format: record.format, address: record.address, kdf: record.kdf, salt: record.salt, iv: record.iv };
}
function validateRecord(record) {
  exact(record, ['format', 'address', 'kdf', 'salt', 'iv', 'ciphertext', 'tag']);
  if (record.format !== FORMAT || JSON.stringify(record.kdf) !== JSON.stringify(KDF) ||
      typeof record.address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(record.address) ||
      !/^[0-9a-f]{64}$/.test(record.salt) || !/^[0-9a-f]{24}$/.test(record.iv) ||
      !/^[0-9a-f]{32}$/.test(record.tag) ||
      typeof record.ciphertext !== 'string' || !/^[0-9a-f]+$/.test(record.ciphertext) ||
      record.ciphertext.length % 2 || record.ciphertext.length > 8192) fail('钱包文件格式不正确。');
  return record;
}
async function derive(password, salt) {
  passwordCheck(password);
  return scrypt(password, Buffer.from(salt, 'hex'), 32, { ...KDF, maxmem: 256 * 1024 * 1024 });
}
async function encrypt(secret, password) {
  const wallet = secretWallet(secret);
  const record = { format: FORMAT, address: wallet.address, kdf: { ...KDF }, salt: randomBytes(32).toString('hex'), iv: randomBytes(12).toString('hex') };
  const key = await derive(password, record.salt);
  const plaintext = Buffer.from(JSON.stringify(secret));
  try {
    const cipher = createCipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'hex'));
    cipher.setAAD(Buffer.from(JSON.stringify(header(record))));
    record.ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]).toString('hex');
    record.tag = cipher.getAuthTag().toString('hex');
    return record;
  } finally { key.fill(0); plaintext.fill(0); }
}
async function decrypt(record, password) {
  validateRecord(record);
  const key = await derive(password, record.salt);
  let plaintext;
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(record.iv, 'hex'));
    cipher.setAAD(Buffer.from(JSON.stringify(header(record))));
    cipher.setAuthTag(Buffer.from(record.tag, 'hex'));
    plaintext = Buffer.concat([cipher.update(Buffer.from(record.ciphertext, 'hex')), cipher.final()]);
    const secret = JSON.parse(plaintext.toString('utf8'));
    const wallet = secretWallet(secret);
    if (wallet.address !== record.address) fail('address');
    return { secret, wallet };
  } catch { fail('密码错误或钱包文件损坏。'); }
  finally { key.fill(0); plaintext?.fill(0); }
}
function amountValue(amount) {
  if (typeof amount !== 'string' || amount.length > 100 || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,18})?$/.test(amount)) fail('金额必须为正十进制数，最多 18 位小数。');
  const value = parseUnits(amount, 18);
  if (value <= 0n || value > MAX256) fail('金额超出范围。');
  return value;
}
function publicAddress(value) {
  try { if (typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)) return getAddress(value); }
  catch { /* no input-bearing library errors */ }
  fail('收款地址无效。');
}

/** Main-process production service; no renderer, provider or arbitrary-sign API. */
export class WalletService {
  #directory; #file; #fetch; #clock; #ready = false; #record = null;
  #wallet = null; #draft = null; #approval = null; #network = null;
  #epoch = 0; #lastActivity = 0; #mutation = false; #rpcID = 10;
  constructor({ dataDirectory, fetchFn = fetch, clock = Date.now }) {
    if (!path.isAbsolute(dataDirectory)) fail('钱包目录须为绝对路径。');
    this.#directory = path.resolve(dataDirectory);
    this.#file = path.join(this.#directory, 'wallet.vault.json');
    this.#fetch = fetchFn; this.#clock = clock;
  }
  async initialize() {
    if (this.#ready) fail('钱包已初始化，请使用独立服务实例重新打开。');
    await fs.mkdir(this.#directory, { recursive: true });
    const stat = await fs.lstat(this.#directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) fail('钱包目录不能是链接。');
    this.#record = await this.#readRecord(true);
    this.#ready = true;
    return this.getStatus();
  }
  async #readRecord(optional = false) {
    try {
      const stat = await fs.lstat(this.#file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 16384) fail('钱包文件格式不正确。');
      return validateRecord(JSON.parse(await fs.readFile(this.#file, 'utf8')));
    } catch (error) {
      if (optional && error.code === 'ENOENT') return null;
      fail('无法读取有效钱包文件。');
    }
  }
  #invalidate() { this.#epoch++; this.#approval = null; this.#draft = null; }
  #same(epoch) { this.enforceIdleLock(); if (epoch !== this.#epoch) fail('授权状态已变化，请重新操作。'); }
  #requireReady() { if (!this.#ready) fail('钱包尚未初始化。'); }
  #unlocked() { this.#requireReady(); this.enforceIdleLock(); if (!this.#wallet) fail('钱包已锁定。'); }
  #touch() { this.#lastActivity = this.#clock(); }
  #status() {
    return {
      hasWallet: !!this.#record, locked: !this.#wallet,
      accounts: this.#record ? [{ id: this.#record.address.toLowerCase(), address: this.#record.address }] : [],
      currentAccountId: this.#record?.address.toLowerCase() || null,
      network: this.#network ? { rpcUrl: this.#network.rpcUrl, expectedChainId: this.#network.chainId.toString() } : null,
      idleTimeoutMs: IDLE_MS, approvalLifetimeMs: APPROVAL_MS,
      sessionVersion: this.#epoch, pendingCreation: !!this.#draft,
    };
  }
  getStatus() { this.#requireReady(); this.enforceIdleLock(); return this.#status(); }
  enforceIdleLock() {
    if ((this.#wallet && this.#clock() - this.#lastActivity >= IDLE_MS) ||
        (this.#draft && this.#clock() >= this.#draft.expiresAt)) { this.lock(); return true; }
    return false;
  }
  lock() { this.#wallet = null; this.#invalidate(); return this.#status(); }
  async #mutate(work) {
    this.#requireReady();
    if (this.#mutation) fail('已有钱包操作正在进行。');
    this.#mutation = true;
    try { return await work(); } finally { this.#mutation = false; }
  }
  async #write(record, exclusive, epoch) {
    this.#same(epoch);
    const temporary = path.join(this.#directory, 'vault-' + randomUUID() + '.tmp');
    let handle;
    try {
      handle = await fs.open(temporary, 'wx', 0o600);
      await handle.writeFile(JSON.stringify(record) + '\n');
      await handle.sync(); await handle.close(); handle = null;
      this.#same(epoch);
      if (exclusive) await fs.link(temporary, this.#file);
      else await fs.rename(temporary, this.#file);
    } catch (error) {
      if (error.code === 'EEXIST') fail('已有钱包，禁止覆盖。');
      throw error;
    } finally {
      await handle?.close().catch(() => {});
      await fs.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
  async createWallet(input) {
    exact(input, ['password']); passwordCheck(input.password);
    return this.#mutate(async () => {
      if (this.#record || await this.#readRecord(true)) fail('已有钱包，禁止覆盖。');
      this.#invalidate(); const epoch = this.#epoch;
      const wallet = Wallet.createRandom();
      const mnemonic = wallet.mnemonic.phrase;
      const record = await encrypt({ kind: 'mnemonic', mnemonic }, input.password);
      this.#same(epoch);
      const positions = new Set();
      while (positions.size < 3) positions.add(randomInt(12));
      const challengeIndices = [...positions].sort((a, b) => a - b);
      const creationId = randomUUID();
      this.#draft = { creationId, record, wallet, challengeIndices, answers: challengeIndices.map(i => mnemonic.split(' ')[i]), expiresAt: this.#clock() + IDLE_MS, epoch };
      return { creationId, mnemonic, challengeIndices, address: wallet.address, derivationPath: DERIVATION };
    });
  }
  async confirmCreate(input) {
    exact(input, ['creationId', 'answers']);
    return this.#mutate(async () => {
      this.enforceIdleLock(); const draft = this.#draft;
      if (!draft || input.creationId !== draft.creationId) fail('创建确认已失效。');
      if (!Array.isArray(input.answers) || input.answers.length !== 3 ||
          !input.answers.every((word, i) => typeof word === 'string' && word.trim() === draft.answers[i])) fail('备份单词不匹配。');
      this.#draft = null;
      await this.#write(draft.record, true, draft.epoch);
      this.#record = draft.record;
      this.#same(draft.epoch);
      this.#wallet = draft.wallet; this.#touch();
      return this.#status();
    });
  }
  cancelCreate() { this.#invalidate(); return this.#status(); }
  async importWallet(input) {
    exact(input, ['password', 'mnemonic', 'privateKey']); passwordCheck(input.password);
    if ((typeof input.mnemonic === 'string') === (typeof input.privateKey === 'string')) fail('请选择一种导入方式。');
    const secret = typeof input.mnemonic === 'string'
      ? { kind: 'mnemonic', mnemonic: input.mnemonic.trim().split(/\s+/).join(' ') }
      : { kind: 'privateKey', privateKey: input.privateKey.trim() };
    return this.#mutate(async () => {
      if (this.#record || await this.#readRecord(true)) fail('已有钱包，禁止覆盖。');
      this.#invalidate(); const epoch = this.#epoch;
      const wallet = secretWallet(secret);
      const record = await encrypt(secret, input.password);
      await this.#write(record, true, epoch);
      this.#record = record; this.#same(epoch);
      this.#wallet = wallet; this.#touch();
      return this.#status();
    });
  }
  async unlock(input) {
    exact(input, ['password']);
    return this.#mutate(async () => {
      this.lock(); const epoch = this.#epoch;
      const record = await this.#readRecord();
      const { wallet } = await decrypt(record, input.password);
      this.#same(epoch); this.#record = record; this.#wallet = wallet; this.#touch();
      return this.#status();
    });
  }
  async changePassword(input) {
    exact(input, ['oldPassword', 'newPassword']); passwordCheck(input.newPassword);
    return this.#mutate(async () => {
      this.#unlocked(); this.#invalidate(); const epoch = this.#epoch;
      const record = await this.#readRecord();
      const { secret } = await decrypt(record, input.oldPassword);
      this.#same(epoch);
      const encrypted = await encrypt(secret, input.newPassword);
      this.#same(epoch);
      const current = await this.#readRecord();
      if (JSON.stringify(current) !== JSON.stringify(record)) fail('钱包文件已变化，请重新解锁。');
      await this.#write(encrypted, false, epoch);
      this.#record = encrypted; this.lock();
      return this.#status();
    });
  }
  async exportBackup(input) {
    exact(input, ['password']);
    return this.#mutate(async () => {
      this.#unlocked(); this.#invalidate(); const epoch = this.#epoch;
      const { secret, wallet } = await decrypt(await this.#readRecord(), input.password);
      this.#same(epoch); this.#touch();
      return { ...secret, address: wallet.address, derivationPath: secret.kind === 'mnemonic' ? DERIVATION : null };
    });
  }
  selectAccount(input) {
    exact(input, ['accountId']); this.#unlocked(); this.#invalidate();
    if (input.accountId !== this.#record.address.toLowerCase()) fail('账户不存在。');
    this.#touch(); return this.#status();
  }
  async #request(network, method, params = []) {
    return rpc(network.rpcUrl, method, params, ++this.#rpcID, this.#fetch);
  }
  async #checkChain(network) {
    const chain = quantity(await this.#request(network, 'eth_chainId'), 'Chain ID');
    if (chain !== network.chainId) fail('RPC Chain ID 不匹配。');
  }
  async #checkRecipient(network, recipient) {
    // Reserved precompiles may return empty code but still execute on value transfer.
    if (BigInt(recipient) <= 0xffffn) fail('不能转入零地址或保留预编译地址。');
    const code = await this.#request(network, 'eth_getCode', [recipient, 'pending']);
    if (code !== '0x') fail('当前仅允许向普通无代码账户转账，不支持合约收款。');
  }
  async setNetwork(input) {
    exact(input, ['rpcUrl', 'expectedChainId']);
    this.#requireReady(); this.#invalidate(); this.#network = null;
    const epoch = this.#epoch;
    const parsed = validateNetworkInput(input);
    if (parsed.chainId > 999999999999999n) fail('superfast Chain ID 必须为 1 至 15 位正整数。');
    const network = { rpcUrl: parsed.rpcUrl, chainId: parsed.chainId };
    await this.#checkChain(network); this.#same(epoch);
    this.#network = network; this.#touch(); return this.#status();
  }
  cancelTransfer() { this.#invalidate(); return this.#status(); }
  async prepareTransfer(input) {
    exact(input, ['recipient', 'amount']); this.#unlocked(); this.#invalidate();
    if (!this.#network) fail('请先明确配置并核验网络。');
    const recipient = publicAddress(input.recipient);
    if (BigInt(recipient) <= 0xffffn) fail('不能转入零地址或保留预编译地址。');
    const value = amountValue(input.amount);
    const epoch = this.#epoch; const network = this.#network; const sender = this.#wallet.address;
    this.#touch(); await this.#checkChain(network); this.#same(epoch);
    await this.#checkRecipient(network, recipient); this.#same(epoch);
    const nonce = quantity(await this.#request(network, 'eth_getTransactionCount', [sender, 'pending']), 'nonce');
    if (nonce > BigInt(Number.MAX_SAFE_INTEGER)) fail('nonce 超出签名库的精确范围。');
    const gasPrice = quantity(await this.#request(network, 'eth_gasPrice'), 'gas price');
    if (gasPrice <= 0n) fail('手续费价格必须为正。');
    const tx = { from: sender, to: recipient, value: '0x' + value.toString(16), gasPrice: '0x' + gasPrice.toString(16) };
    const estimate = quantity(await this.#request(network, 'eth_estimateGas', [tx]), 'gas');
    const gasLimit = (estimate * 120n + 99n) / 100n;
    if (estimate < 21000n || gasLimit > 30000000n) fail('Gas 估算超出范围。');
    const balance = quantity(await this.#request(network, 'eth_getBalance', [sender, 'pending']), '余额');
    const fee = gasLimit * gasPrice;
    if (balance < value + fee) fail('余额不足以支付金额和最高手续费。');
    this.#same(epoch);
    const snapshot = {
      approvalId: randomUUID(), epoch, accountId: sender.toLowerCase(), sender, recipient,
      chainId: network.chainId.toString(), rpcUrl: network.rpcUrl,
      value: value.toString(), amount: formatUnits18(value), nonce: nonce.toString(),
      gasPrice: gasPrice.toString(), gasLimit: gasLimit.toString(),
      maxFee: fee.toString(), maxFeeSfast: formatUnits18(fee),
      maxTotalSfast: formatUnits18(value + fee), expiresAt: this.#clock() + APPROVAL_MS,
    };
    this.#approval = Object.freeze(snapshot); this.#touch();
    return { ...snapshot };
  }
  async confirmTransfer(input) {
    exact(input, ['approvalId']); this.#unlocked();
    const approval = this.#approval;
    if (!approval || typeof input.approvalId !== 'string' || approval.approvalId !== input.approvalId) fail('转账授权不存在或已使用。');
    this.#approval = null;
    const stillAuthorized = () => {
      this.#same(approval.epoch);
      if (this.#clock() >= approval.expiresAt) fail('转账授权已过期，请重新准备。');
    };
    stillAuthorized();
    const network = this.#network; const wallet = this.#wallet;
    if (!network || wallet.address !== approval.sender || network.rpcUrl !== approval.rpcUrl || network.chainId.toString() !== approval.chainId) fail('账户或网络已变化。');
    this.#touch(); await this.#checkChain(network); stillAuthorized();
    await this.#checkRecipient(network, approval.recipient); stillAuthorized();
    const nonce = quantity(await this.#request(network, 'eth_getTransactionCount', [approval.sender, 'pending']), 'nonce');
    stillAuthorized();
    if (nonce.toString() !== approval.nonce) fail('nonce 已变化，请重新准备。');
    const balance = quantity(await this.#request(network, 'eth_getBalance', [approval.sender, 'pending']), '余额');
    if (balance < BigInt(approval.value) + BigInt(approval.maxFee)) fail('余额已不足，请重新准备。');
    stillAuthorized();
    let raw;
    try {
      raw = await wallet.signTransaction({
        type: 0, chainId: BigInt(approval.chainId), nonce: Number(approval.nonce),
        to: approval.recipient, value: BigInt(approval.value), data: '0x',
        gasPrice: BigInt(approval.gasPrice), gasLimit: BigInt(approval.gasLimit),
      });
    } catch { fail('签名失败。'); }
    stillAuthorized();
    const txHash = keccak256(raw);
    try {
      const result = await this.#request(network, 'eth_sendRawTransaction', [raw]);
      if (typeof result !== 'string' || result.toLowerCase() !== txHash) fail('RPC 返回不匹配的交易哈希。');
    } catch {
      const error = new Error('广播结果未确认，请先查询该交易哈希，勿盲目重复转账：' + txHash);
      error.txHash = txHash; error.code = 'BROADCAST_UNKNOWN'; throw error;
    }
    return { txHash, chainId: approval.chainId, sender: approval.sender, recipient: approval.recipient, amount: approval.amount, status: 'submitted' };
  }
}

