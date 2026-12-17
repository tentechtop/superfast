import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const code = await fs.readFile(new URL('../src/ui/wallet.js', import.meta.url), 'utf8');
const html = await fs.readFile(new URL('../src/ui/index.html', import.meta.url), 'utf8');
const address = '0x' + '1'.repeat(40);
const recipient = '0x' + '2'.repeat(40);
const secret = 'test-only-ui-fixture-never-a-wallet';
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(hasWallet = false) {
  const tags = [...html.matchAll(/<[^>]+id="([^"]+)"[^>]*>/g)];
  const elements = new Map(tags.map(([tag, id]) => [id, {
    tag, value: '', textContent: '', hidden: true, disabled: false, handlers: {},
    addEventListener(event, handler) { (this.handlers[event] ||= []).push(handler); },
    emit(event) { for (const handler of this.handlers[event] || []) handler({ preventDefault() {} }); },
  }]));
  const element = id => { assert.ok(elements.has(id), 'missing HTML element ' + id); return elements.get(id); };
  const events = {}; const calls = []; const timeouts = [];
  let status = { hasWallet, locked: !hasWallet, accounts: hasWallet ? [{ id: address.toLowerCase(), address }] : [], currentAccountId: hasWallet ? address.toLowerCase() : null, network: { rpcUrl: 'http://127.0.0.1:8545/', expectedChainId: '9001' }, pendingCreation: false };
  const api = {
    walletStatus: async () => ({ ...status }),
    onWalletLocked: fn => { events.locked = fn; },
    cancelTransfer: async () => { calls.push(['cancelTransfer']); },
    lockWallet: async () => { status = { ...status, locked: true, pendingCreation: false }; return status; },
    createWallet: async input => { calls.push(['createWallet', input]); status.pendingCreation = true; return { creationId: 'create-1', mnemonic: secret, challengeIndices: [1, 3, 5] }; },
    confirmCreate: async input => { calls.push(['confirmCreate', input]); status = { ...status, hasWallet: true, locked: false, pendingCreation: false, accounts: [{ address }], currentAccountId: address.toLowerCase() }; return status; },
    importWallet: async input => { calls.push(['importWallet', input]); return status; },
    unlockWallet: async () => { status.locked = false; return status; },
    changePassword: async () => { status.locked = true; return status; },
    exportBackup: async input => { calls.push(['exportBackup', input]); return { kind: 'mnemonic', mnemonic: secret }; },
    selectAccount: async () => status,
    setWalletNetwork: async input => { status.network = { rpcUrl: new URL(input.rpcUrl).href, expectedChainId: input.expectedChainId }; return status; },
    prepareTransfer: async input => {
      calls.push(['prepareTransfer', input]);
      return { approvalId: 'approval-1', rpcUrl: status.network.rpcUrl, chainId: '9001', sender: address, recipient: input.recipient, amount: input.amount, maxFeeSfast: '0.0000252', maxTotalSfast: '1.0000252', nonce: '7', gasLimit: '25200', expiresAt: Date.now() + 90000 };
    },
    confirmTransfer: async input => { calls.push(['confirmTransfer', input]); return { txHash: '0x' + 'a'.repeat(64) }; },
    cancelCreate: async () => { status.pendingCreation = false; return status; },
  };
  const document = {
    getElementById: element,
    querySelectorAll(selector) {
      if (selector === '[data-secret]') return [...elements.values()].filter(x => x.tag.includes('data-secret'));
      return [...elements.values()].filter(x => x.tag.startsWith('<button') && !x.tag.includes('wallet-lock'));
    },
  };
  const window = { superfastHost: api, addEventListener: (name, fn) => { events[name] = fn; } };
  vm.runInNewContext(code, { window, document, URL, Date, BigInt, setTimeout: fn => { timeouts.push(fn); return timeouts.length; }, clearTimeout() {}, setInterval() {} });
  element('wallet-rpc').value = status.network.rpcUrl; element('wallet-chain').value = '9001';
  element('transfer-recipient').value = recipient; element('transfer-amount').value = '1';
  return { element, api, calls, events, timeouts };
}
test('creation clears passwords, shows backup challenge, then removes phrase after confirmation', async () => {
  const h = harness(); await tick();
  h.element('create-password').value = h.element('create-password-again').value = 'temporary-password';
  h.element('wallet-create-form').emit('submit'); await tick();
  assert.equal(h.element('create-password').value, '');
  assert.equal(h.element('wallet-secret-display').textContent, secret);
  assert.equal(h.element('challenge-label-1').textContent, '第 4 个单词');
  for (let i = 0; i < 3; i++) h.element('challenge-' + i).value = 'word';
  h.element('wallet-backup-confirm').emit('submit'); await tick();
  assert.ok(h.calls.some(call => call[0] === 'confirmCreate' && call[1].creationId === 'create-1'));
  assert.equal(h.element('wallet-secret-display').textContent, '');
  assert.equal(h.element('wallet-secret-panel').hidden, true);
});
test('import secrets clear before an asynchronous IPC finishes', async () => {
  const h = harness(); await tick();
  let release;
  h.api.importWallet = () => new Promise(resolve => { release = resolve; });
  h.element('import-kind').value = 'mnemonic'; h.element('import-secret').value = secret;
  h.element('import-password').value = h.element('import-password-again').value = 'temporary-password';
  h.element('wallet-import-form').emit('submit');
  assert.equal(h.element('import-secret').value, '');
  assert.equal(h.element('import-password').value, '');
  release(await h.api.walletStatus()); await tick();
});
test('window blur clears shown backup and late backup response cannot redisplay it', async () => {
  const h = harness(true); await tick();
  let release;
  h.api.exportBackup = () => new Promise(resolve => { release = resolve; });
  h.element('backup-password').value = 'temporary-password';
  h.element('wallet-export-form').emit('submit');
  h.events.blur();
  release({ kind: 'mnemonic', mnemonic: secret }); await tick();
  assert.equal(h.element('wallet-secret-display').textContent, '');
  assert.equal(h.element('wallet-secret-panel').hidden, true);
  assert.equal(h.element('backup-password').value, '');
});
test('backup timeout clears plaintext and locks the wallet', async () => {
  const h = harness(true); await tick();
  h.element('backup-password').value = 'temporary-password';
  h.element('wallet-export-form').emit('submit'); await tick();
  assert.equal(h.element('wallet-secret-display').textContent, secret);
  h.timeouts.at(-1)(); await tick();
  assert.equal(h.element('wallet-secret-display').textContent, '');
  assert.equal((await h.api.walletStatus()).locked, true);
});
test('transfer requires a second explicit confirmation and only passes approval ID', async () => {
  const h = harness(true); await tick();
  h.element('wallet-transfer-form').emit('submit'); await tick();
  assert.equal(h.calls.some(call => call[0] === 'confirmTransfer'), false);
  assert.equal(h.element('wallet-confirm-panel').hidden, false);
  assert.match(h.element('wallet-confirm-summary').textContent, /9001/);
  assert.match(h.element('wallet-confirm-summary').textContent, /0.0000252/);
  h.element('wallet-confirm-transfer').emit('click'); await tick();
  const call = h.calls.find(call => call[0] === 'confirmTransfer');
  assert.deepEqual(Object.keys(call[1]), ['approvalId']);
  assert.equal(call[1].approvalId, 'approval-1');
  assert.match(h.element('wallet-transfer-result').textContent, /已提交，等待链上确认/);
});
test('editing transfer fields hides and cancels the prior approval', async () => {
  const h = harness(true); await tick();
  h.element('wallet-transfer-form').emit('submit'); await tick();
  h.element('transfer-amount').value = '2'; h.element('transfer-amount').emit('input');
  h.element('wallet-confirm-transfer').emit('click'); await tick();
  assert.equal(h.element('wallet-confirm-panel').hidden, true);
  assert.equal(h.calls.some(call => call[0] === 'confirmTransfer'), false);
  assert.ok(h.calls.some(call => call[0] === 'cancelTransfer'));
});
test('edited but unapplied network cannot silently use the old signing network', async () => {
  const h = harness(true); await tick();
  h.element('wallet-rpc').value = 'http://127.0.0.1:9999';
  h.element('wallet-transfer-form').emit('submit'); await tick();
  assert.equal(h.calls.some(call => call[0] === 'prepareTransfer'), false);
  assert.match(h.element('wallet-error').textContent, /先核验/);
});

