import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Wallet, Transaction, keccak256, HDNodeWallet } from 'ethers';
import { WalletService } from '../src/WalletService.mjs';
const root = path.resolve('tmp');
const password = 'temporary-test-password-2026';
const nextPassword = 'temporary-new-password-2026';
await fs.mkdir(root, { recursive: true });

function network() {
  const state = { chainId: '0x2329', nonce: '0x0', balance: '0x56bc75e2d63100000', code: '0x', calls: [], sent: [], hooks: {} };
  const fetchFn = async (_url, options) => {
    const request = JSON.parse(options.body); state.calls.push(request.method);
    if (state.hooks[request.method]) await state.hooks[request.method]();
    let result = { eth_chainId: state.chainId, eth_getTransactionCount: state.nonce, eth_getBalance: state.balance, eth_getCode: state.code, eth_gasPrice: '0x3b9aca00', eth_estimateGas: '0x5208' }[request.method];
    if (request.method === 'eth_sendRawTransaction') {
      state.sent.push(request.params[0]); result = keccak256(request.params[0]);
    }
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }));
  };
  return { state, fetchFn };
}
async function fixture(t, imported = true) {
  const dataDirectory = await fs.mkdtemp(path.join(root, 'wallet-test-'));
  t.after(() => fs.rm(dataDirectory, { recursive: true, force: true }));
  let now = 1000;
  const { state, fetchFn } = network();
  const wallet = new WalletService({ dataDirectory, fetchFn, clock: () => now });
  await wallet.initialize();
  const identity = Wallet.createRandom();
  if (imported) await wallet.importWallet({ password, privateKey: identity.privateKey });
  return { wallet, state, identity, dataDirectory, fetchFn, setTime: value => { now = value; } };
}
const configure = wallet => wallet.setNetwork({ rpcUrl: 'http://127.0.0.1:8545', expectedChainId: '9001' });

test('expiry after asynchronous signing still prevents raw transaction broadcast', async t => {
  const f = await fixture(t); await configure(f.wallet); const approval = await prepare(f.wallet);
  const original = Wallet.prototype.signTransaction;
  Wallet.prototype.signTransaction = async function (tx) {
    const signed = await original.call(this, tx);
    f.setTime(approval.expiresAt);
    return signed;
  };
  try { await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /过期/); }
  finally { Wallet.prototype.signTransaction = original; }
  assert.equal(f.state.sent.length, 0);
});
test('a newer prepare supersedes an older in-flight prepare without replacing its approval', async t => {
  const f = await fixture(t); await configure(f.wallet);
  let release; let entered;
  const reached = new Promise(resolve => { entered = resolve; });
  f.state.hooks.eth_getBalance = async () => { entered(); await new Promise(resolve => { release = resolve; }); };
  const old = prepare(f.wallet); await reached;
  delete f.state.hooks.eth_getBalance;
  const current = await prepare(f.wallet);
  release(); await assert.rejects(old, /变化/);
  const result = await f.wallet.confirmTransfer({ approvalId: current.approvalId });
  assert.equal(result.status, 'submitted'); assert.equal(f.state.sent.length, 1);
});
test('a lock during password derivation prevents late unlock from restoring keys', async t => {
  const f = await fixture(t);
  f.wallet.lock();
  const pending = f.wallet.unlock({ password });
  f.wallet.lock();
  await assert.rejects(pending, /变化/);
  assert.equal(f.wallet.getStatus().locked, true);
});
const recipient = () => Wallet.createRandom().address;
const prepare = wallet => wallet.prepareTransfer({ recipient: recipient(), amount: '0.000000000000000001' });

test('creation requires backup answers, encrypts only after confirmation, derives the Ethereum path', async t => {
  const f = await fixture(t, false);
  const draft = await f.wallet.createWallet({ password });
  assert.equal(draft.derivationPath, "m/44'/60'/0'/0/0");
  assert.ok(HDNodeWallet.fromPhrase(draft.mnemonic, undefined, draft.derivationPath).address === draft.address);
  assert.equal(f.wallet.getStatus().hasWallet, false);
  await assert.rejects(f.wallet.confirmCreate({ creationId: draft.creationId, answers: ['wrong', 'wrong', 'wrong'] }), /不匹配/);
  const words = draft.mnemonic.split(' ');
  await f.wallet.confirmCreate({ creationId: draft.creationId, answers: draft.challengeIndices.map(i => words[i]) });
  assert.equal(f.wallet.getStatus().locked, false);
  const disk = await fs.readFile(path.join(f.dataDirectory, 'wallet.vault.json'), 'utf8');
  assert.equal(disk.includes(draft.mnemonic), false);
  assert.equal(disk.includes(password), false);
  assert.equal(JSON.parse(disk).kdf.N, 131072);
  const restarted = new WalletService({ dataDirectory: f.dataDirectory });
  await restarted.initialize();
  assert.equal(restarted.getStatus().locked, true);
  await restarted.unlock({ password });
  assert.equal(restarted.getStatus().accounts[0].address, draft.address);
});
test('single-account imports never overwrite an existing vault, including another service instance', async t => {
  const f = await fixture(t);
  const before = await fs.readFile(path.join(f.dataDirectory, 'wallet.vault.json'));
  await assert.rejects(f.wallet.importWallet({ password, mnemonic: Wallet.createRandom().mnemonic.phrase }), /禁止覆盖/);
  const second = new WalletService({ dataDirectory: f.dataDirectory });
  await second.initialize();
  await assert.rejects(second.createWallet({ password }), /禁止覆盖/);
  assert.deepEqual(await fs.readFile(path.join(f.dataDirectory, 'wallet.vault.json')), before);
});
test('mnemonic import and explicit backup are password-bound, lock removes access', async t => {
  const f = await fixture(t, false);
  await f.wallet.importWallet({ password, mnemonic: f.identity.mnemonic.phrase });
  const backup = await f.wallet.exportBackup({ password });
  assert.ok(backup.mnemonic === f.identity.mnemonic.phrase);
  assert.equal(backup.derivationPath, "m/44'/60'/0'/0/0");
  await assert.rejects(f.wallet.exportBackup({ password: nextPassword }), /密码错误/);
  f.wallet.lock();
  await assert.rejects(f.wallet.exportBackup({ password }), /锁定/);
  await assert.rejects(f.wallet.unlock({ password: nextPassword }), /密码错误/);
});
test('change password atomically replaces ciphertext, locks and invalidates prior credentials', async t => {
  const f = await fixture(t);
  await configure(f.wallet); const approval = await prepare(f.wallet);
  const previous = await fs.readFile(path.join(f.dataDirectory, 'wallet.vault.json'), 'utf8');
  await f.wallet.changePassword({ oldPassword: password, newPassword: nextPassword });
  assert.equal(f.wallet.getStatus().locked, true);
  await assert.rejects(f.wallet.unlock({ password }), /密码错误/);
  await f.wallet.unlock({ password: nextPassword });
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不存在/);
  const disk = await fs.readFile(path.join(f.dataDirectory, 'wallet.vault.json'), 'utf8');
  assert.notEqual(disk, previous);
  assert.equal(disk.includes(f.identity.privateKey), false);
  assert.deepEqual((await fs.readdir(f.dataDirectory)).filter(name => name.endsWith('.tmp')), []);
});
test('idle lock expires keys and backup creation drafts', async t => {
  const f = await fixture(t);
  f.setTime(301000);
  assert.equal(f.wallet.getStatus().locked, true);
  await assert.rejects(f.wallet.prepareTransfer({ recipient: recipient(), amount: '1' }), /锁定/);
  const empty = await fixture(t, false);
  const draft = await empty.wallet.createWallet({ password });
  empty.setTime(301000);
  await assert.rejects(empty.wallet.confirmCreate({ creationId: draft.creationId, answers: draft.challengeIndices.map(i => draft.mnemonic.split(' ')[i]) }), /失效/);
});
test('vault authentication rejects ciphertext and public address tampering', async t => {
  const f = await fixture(t);
  const file = path.join(f.dataDirectory, 'wallet.vault.json');
  const record = JSON.parse(await fs.readFile(file, 'utf8'));
  f.wallet.lock();
  await fs.writeFile(file, JSON.stringify({ ...record, address: recipient() }));
  await assert.rejects(f.wallet.unlock({ password }), /损坏/);
  await fs.writeFile(file, JSON.stringify({ ...record, tag: '0'.repeat(32) }));
  await assert.rejects(f.wallet.unlock({ password }), /损坏/);
});
test('sensitive validation errors do not echo imported secrets', async t => {
  const f = await fixture(t, false);
  for (const value of ['bad-private-input-DO-NOT-ECHO', '0x' + '0'.repeat(64)]) {
    await assert.rejects(f.wallet.importWallet({ password, privateKey: value }), error => !error.message.includes(value));
  }
  await assert.rejects(f.wallet.importWallet({ password: 'short', privateKey: f.identity.privateKey }), /至少/);
  await assert.rejects(f.wallet.importWallet({ password }), /一种/);
});
test('native transfer signs the exact approved account/chain/nonce/value/fee and broadcasts once', async t => {
  const f = await fixture(t); await configure(f.wallet);
  const approval = await prepare(f.wallet);
  const result = await f.wallet.confirmTransfer({ approvalId: approval.approvalId });
  assert.equal(result.status, 'submitted'); assert.equal(f.state.sent.length, 1);
  const tx = Transaction.from(f.state.sent[0]);
  assert.equal(tx.from, f.identity.address); assert.equal(tx.to, approval.recipient);
  assert.equal(tx.chainId, 9001n); assert.equal(tx.value, 1n); assert.equal(tx.data, '0x');
  assert.equal(tx.gasPrice.toString(), approval.gasPrice);
  assert.equal(tx.gasLimit.toString(), approval.gasLimit);
  assert.equal(tx.nonce.toString(), approval.nonce);
  assert.equal(tx.hash, result.txHash);
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不存在/);
  assert.equal(f.state.sent.length, 1);
});
test('invalid values, addresses and arbitrary transaction fields are rejected before RPC', async t => {
  const f = await fixture(t); await configure(f.wallet); f.state.calls.length = 0;
  for (const amount of ['-1', '0', '1e3', '0.0000000000000000001', '01', ' 1', '+1']) {
    await assert.rejects(f.wallet.prepareTransfer({ recipient: recipient(), amount }));
  }
  await assert.rejects(f.wallet.prepareTransfer({ recipient: recipient(), amount: '1', data: '0x1234' }), /参数/);
  await assert.rejects(f.wallet.prepareTransfer({ recipient: '0x' + '0'.repeat(40), amount: '1' }), /零地址/);
  assert.equal(f.state.calls.length, 0);
});
test('wrong chain, changed nonce and insufficient balance each reject the single-use approval', async t => {
  const f = await fixture(t); await configure(f.wallet);
  let approval = await prepare(f.wallet); f.state.chainId = '0x1';
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不匹配/);
  f.state.chainId = '0x2329'; approval = await prepare(f.wallet); f.state.nonce = '0x1';
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /nonce/);
  approval = await prepare(f.wallet); f.state.balance = '0x1';
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /余额/);
  assert.equal(f.state.sent.length, 0);
});

test('reserved precompiles are rejected before RPC and contract code is checked at prepare and confirm', async t => {
  const f = await fixture(t); await configure(f.wallet); f.state.calls.length = 0;
  for (const low of [1, 9, 0x800, 0x804, 0xffff]) {
    await assert.rejects(f.wallet.prepareTransfer({ recipient: '0x' + low.toString(16).padStart(40, '0'), amount: '1' }), /预编译/);
  }
  assert.equal(f.state.calls.length, 0);
  for (const code of ['0x00', '0x6000', '0xef0100' + '11'.repeat(20), null, 'garbage']) {
    f.state.code = code;
    await assert.rejects(prepare(f.wallet), /无代码账户/);
  }
  f.state.code = '0x';
  const approval = await prepare(f.wallet);
  f.state.code = '0x6000';
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /无代码账户/);
  assert.equal(f.state.sent.length, 0);
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不存在/);
});
test('lock/re-unlock, selecting account, changing network and cancellation invalidate approvals', async t => {
  const f = await fixture(t); await configure(f.wallet);
  for (const boundary of [
    async () => { f.wallet.lock(); await f.wallet.unlock({ password }); },
    async () => f.wallet.selectAccount({ accountId: f.identity.address.toLowerCase() }),
    async () => configure(f.wallet),
    async () => f.wallet.cancelTransfer(),
  ]) {
    const approval = await prepare(f.wallet); await boundary();
    await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不存在/);
  }
  assert.equal(f.state.sent.length, 0);
});
test('approval expires while RPC is pending and never signs or broadcasts after expiry', async t => {
  const f = await fixture(t); await configure(f.wallet); const approval = await prepare(f.wallet);
  f.setTime(90000);
  f.state.hooks.eth_getBalance = async () => f.setTime(92000);
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /过期/);
  assert.equal(f.state.sent.length, 0);
});
test('concurrent confirmation is single-use and a lock during RPC prevents broadcast', async t => {
  const f = await fixture(t); await configure(f.wallet); const approval = await prepare(f.wallet);
  let release; let entered;
  const reached = new Promise(resolve => { entered = resolve; });
  f.state.hooks.eth_chainId = async () => { entered(); await new Promise(resolve => { release = resolve; }); };
  const pending = f.wallet.confirmTransfer({ approvalId: approval.approvalId });
  await reached;
  await assert.rejects(f.wallet.confirmTransfer({ approvalId: approval.approvalId }), /不存在/);
  f.wallet.lock(); release();
  await assert.rejects(pending, /变化/);
  assert.equal(f.state.sent.length, 0);
});
test('late prepare and network responses cannot restore authorization after cancellation', async t => {
  const f = await fixture(t); await configure(f.wallet);
  let release; let entered;
  const reached = new Promise(resolve => { entered = resolve; });
  f.state.hooks.eth_getBalance = async () => { entered(); await new Promise(resolve => { release = resolve; }); };
  const pending = prepare(f.wallet); await reached;
  f.wallet.cancelTransfer(); release();
  await assert.rejects(pending, /变化/);
  delete f.state.hooks.eth_getBalance;
  let networkRelease; let networkEntered;
  const networkReached = new Promise(resolve => { networkEntered = resolve; });
  f.state.hooks.eth_chainId = async () => { networkEntered(); await new Promise(resolve => { networkRelease = resolve; }); };
  const configuring = configure(f.wallet); await networkReached;
  f.wallet.lock(); networkRelease();
  await assert.rejects(configuring, /变化/);
  assert.equal(f.wallet.getStatus().network, null);
});

