(() => {
  const api = window.superfastHost;
  if (!api?.walletStatus) return;
  const el = id => document.getElementById(id);
  let status = null, draft = null, approval = null, busy = false, revision = 0, secretTimer;
  function clearSecrets() {
    for (const field of document.querySelectorAll('[data-secret]')) {
      if ('value' in field) field.value = '';
      field.textContent = '';
    }
    el('wallet-secret-panel').hidden = true;
    el('wallet-backup-confirm').hidden = true;
    clearTimeout(secretTimer);
  }
  function clearApproval() {
    approval = null;
    el('wallet-confirm-panel').hidden = true;
    el('wallet-confirm-summary').textContent = '';
  }
  function invalidate() {
    revision++; clearApproval();
    api.cancelTransfer().catch(() => {});
  }
  function render(next) {
    if ((status && !status.locked && next.locked) || (draft && !next.pendingCreation)) {
      clearSecrets(); draft = null; clearApproval();
    }
    status = next;
    el('wallet-state').textContent = !next.hasWallet ? '尚无账户' : next.locked ? '已锁定' : '已解锁';
    el('wallet-address').textContent = next.accounts[0]?.address || '尚未创建账户';
    el('wallet-empty').hidden = next.hasWallet || !!draft;
    el('wallet-unlock-form').hidden = !next.hasWallet || !next.locked;
    el('wallet-unlocked').hidden = !next.hasWallet || next.locked;
    el('wallet-network-status').textContent = next.network
      ? '已选网络：' + next.network.rpcUrl + ' · Chain ID ' + next.network.expectedChainId
      : '尚未选择签名网络';
  }
  async function refresh() { render(await api.walletStatus()); }
  async function run(work) {
    if (busy) return;
    busy = true; const token = revision;
    el('wallet-error').hidden = true; el('wallet-message').textContent = '';
    for (const button of document.querySelectorAll('#wallet-area button:not(#wallet-lock)')) button.disabled = true;
    try {
      await work(() => token === revision);
    } catch (error) {
      if (token === revision) {
        el('wallet-error').textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
        el('wallet-error').hidden = false;
      }
    } finally {
      busy = false;
      for (const button of document.querySelectorAll('#wallet-area button:not(#wallet-lock)')) button.disabled = false;
      await refresh().catch(() => {});
    }
  }
  function passwordPair(first, second) {
    const password = el(first).value;
    if (password !== el(second).value) throw new Error('两次密码不一致。');
    return password;
  }
  function showSecret(text, milliseconds) {
    clearSecrets();
    el('wallet-secret-display').textContent = text;
    el('wallet-secret-panel').hidden = false;
    secretTimer = setTimeout(() => { clearSecrets(); draft = null; api.lockWallet().then(render).catch(() => {}); }, milliseconds);
  }
  function locked() {
    revision++; clearSecrets(); clearApproval(); draft = null;
    if (status) render({ ...status, locked: true, pendingCreation: false });
  }
  api.onWalletLocked(locked);
  el('wallet-lock').addEventListener('click', () => { locked(); api.lockWallet().then(render).catch(() => {}); });
  window.addEventListener('blur', () => { locked(); api.lockWallet().then(render).catch(() => {}); });
  window.addEventListener('beforeunload', clearSecrets);
  el('wallet-create-form').addEventListener('submit', event => {
    event.preventDefault();
    run(async current => {
      const password = passwordPair('create-password', 'create-password-again');
      clearSecrets();
      const result = await api.createWallet({ password });
      if (!current()) return;
      draft = { creationId: result.creationId, challengeIndices: result.challengeIndices };
      showSecret(result.mnemonic, 5 * 60_000);
      el('wallet-backup-confirm').hidden = false;
      result.challengeIndices.forEach((index, i) => { el('challenge-label-' + i).textContent = '第 ' + (index + 1) + ' 个单词'; });
    });
  });
  el('wallet-backup-confirm').addEventListener('submit', event => {
    event.preventDefault();
    run(async current => {
      if (!draft) throw new Error('创建确认已失效。');
      const input = { creationId: draft.creationId, answers: [0, 1, 2].map(i => el('challenge-' + i).value.trim()) };
      const result = await api.confirmCreate(input);
      if (!current()) return;
      draft = null; clearSecrets(); render(result);
      el('wallet-message').textContent = '备份已确认，钱包已加密保存。';
    });
  });
  el('wallet-secret-close').addEventListener('click', () => {
    revision++; clearSecrets(); draft = null;
    api.cancelCreate().then(render).catch(() => {});
  });
  el('wallet-import-form').addEventListener('submit', event => {
    event.preventDefault();
    run(async current => {
      const password = passwordPair('import-password', 'import-password-again');
      const input = { password, [el('import-kind').value]: el('import-secret').value };
      clearSecrets(); const result = await api.importWallet(input);
      if (current()) { render(result); el('wallet-message').textContent = '账户已加密导入。'; }
    });
  });
  el('wallet-unlock-form').addEventListener('submit', event => {
    event.preventDefault(); run(async current => {
      const password = el('unlock-password').value; clearSecrets();
      const result = await api.unlockWallet({ password });
      if (current()) render(result);
    });
  });
  el('wallet-password-form').addEventListener('submit', event => {
    event.preventDefault(); run(async current => {
      const input = { oldPassword: el('old-password').value, newPassword: passwordPair('new-password', 'new-password-again') };
      clearSecrets(); clearApproval(); const result = await api.changePassword(input);
      if (current()) { render(result); el('wallet-message').textContent = '密码已更新，请使用新密码解锁。'; }
    });
  });
  el('wallet-export-form').addEventListener('submit', event => {
    event.preventDefault(); run(async current => {
      const password = el('backup-password').value; clearSecrets(); clearApproval();
      const result = await api.exportBackup({ password });
      if (current()) showSecret(result.kind === 'mnemonic' ? result.mnemonic : result.privateKey, 60_000);
    });
  });
  el('wallet-select-account').addEventListener('click', () => {
    invalidate(); run(async current => {
      const result = await api.selectAccount({ accountId: status.currentAccountId });
      if (current()) render(result);
    });
  });
  for (const id of ['wallet-rpc', 'wallet-chain', 'transfer-recipient', 'transfer-amount']) {
    el(id).addEventListener('input', invalidate);
    el(id).addEventListener('change', invalidate);
  }
  el('wallet-network-form').addEventListener('submit', event => {
    event.preventDefault(); invalidate(); run(async current => {
      const result = await api.setWalletNetwork({ rpcUrl: el('wallet-rpc').value.trim(), expectedChainId: el('wallet-chain').value.trim() });
      if (current()) render(result);
    });
  });
  el('wallet-transfer-form').addEventListener('submit', event => {
    event.preventDefault(); clearApproval(); run(async current => {
      if (!status?.network || new URL(el('wallet-rpc').value.trim()).href !== status.network.rpcUrl ||
          BigInt(el('wallet-chain').value.trim()) !== BigInt(status.network.expectedChainId)) {
        throw new Error('请先核验并选择当前填写的签名网络。');
      }
      const input = { recipient: el('transfer-recipient').value.trim(), amount: el('transfer-amount').value };
      const result = await api.prepareTransfer(input);
      if (!current()) return;
      approval = result;
      el('wallet-confirm-summary').textContent = [
        '网络：' + result.rpcUrl, 'Chain ID：' + result.chainId,
        '发送账户：' + result.sender, '收款账户：' + result.recipient,
        '金额：' + result.amount + ' SFAST', '最高手续费：' + result.maxFeeSfast + ' SFAST',
        '最高合计：' + result.maxTotalSfast + ' SFAST',
        'Nonce：' + result.nonce, 'Gas limit：' + result.gasLimit,
        '有效至：' + new Date(result.expiresAt).toLocaleTimeString(),
      ].join('\n');
      el('wallet-confirm-panel').hidden = false;
    });
  });
  el('wallet-cancel-transfer').addEventListener('click', invalidate);
  el('wallet-confirm-transfer').addEventListener('click', () => {
    run(async current => {
      if (!approval) throw new Error('请重新准备转账。');
      const approvalId = approval.approvalId; clearApproval();
      const result = await api.confirmTransfer({ approvalId });
      if (current()) el('wallet-transfer-result').textContent = '已提交，等待链上确认：' + result.txHash;
    });
  });
  refresh().catch(error => { el('wallet-error').textContent = error.message; el('wallet-error').hidden = false; });
  setInterval(() => { if (!busy) refresh().catch(() => {}); }, 2000);
})();

