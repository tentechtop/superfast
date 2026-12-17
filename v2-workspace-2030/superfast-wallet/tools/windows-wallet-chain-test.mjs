import assert from 'node:assert/strict';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Wallet } from '../windows/node_modules/ethers/lib.esm/index.js';
import { WalletService } from '../windows/src/WalletService.mjs';
import { IsolatedWalletChain } from './isolated-chain.mjs';

const chain = new IsolatedWalletChain('windows-wallet');
let phase = 'new-wallet';
const password = randomBytes(24).toString('base64');
const newPassword = randomBytes(24).toString('base64');
const accounts = [];
try {
  const vaultRoot = path.join(chain.stage, 'windows-vault');
  const service = new WalletService({ dataDirectory: path.join(vaultRoot, 'primary') });
  accounts.push(service); await service.initialize();
  const draft = await service.createWallet({ password });
  await assert.rejects(service.confirmCreate({ creationId: draft.creationId, answers: ['wrong', 'wrong', 'wrong'] }));
  const words = draft.mnemonic.split(' ');
  await service.confirmCreate({ creationId: draft.creationId, answers: draft.challengeIndices.map(i => words[i]) });
  assert(!service.getStatus().locked && service.getStatus().accounts[0].address === draft.address);
  const restored = new WalletService({ dataDirectory: path.join(vaultRoot, 'mnemonic-import') });
  accounts.push(restored); await restored.initialize();
  await restored.importWallet({ password, mnemonic: draft.mnemonic });
  assert(restored.getStatus().accounts[0].address === draft.address, 'Mnemonic recovery changed account');
  const privateImport = new WalletService({ dataDirectory: path.join(vaultRoot, 'private-import') });
  accounts.push(privateImport); await privateImport.initialize();
  const fresh = Wallet.createRandom();
  await privateImport.importWallet({ password, privateKey: fresh.privateKey });
  assert(privateImport.getStatus().accounts[0].address === fresh.address, 'Private key import changed account');
  await assert.rejects(privateImport.importWallet({ password, privateKey: Wallet.createRandom().privateKey }));
  restored.lock(); privateImport.lock();
  const backup = await service.exportBackup({ password });
  assert(backup.mnemonic === draft.mnemonic, 'Explicit backup changed secret');
  await service.changePassword({ oldPassword: password, newPassword });
  assert(service.getStatus().locked);
  await assert.rejects(service.unlock({ password }));
  await service.unlock({ password: newPassword });
  chain.report.wallet = { creationBackupConfirmed: true, mnemonicImport: true, privateKeyImport: true,
    overwriteRejected: true, explicitBackup: true, passwordChange: true, wrongPasswordRejected: true, address: draft.address };
  phase = 'chain-start';
  await chain.initialize([draft.address]);
  const network = { rpcUrl: chain.evmRpc, expectedChainId: chain.evmId };
  await service.setNetwork(network);
  const recipient = Wallet.createRandom().address;
  chain.report.recipient = recipient; chain.report.transactions = [];
  const pending = await service.prepareTransfer({ recipient, amount: '0.000000000000000001' });
  service.lock(); await assert.rejects(service.confirmTransfer({ approvalId: pending.approvalId }));
  await service.unlock({ password: newPassword });
  await service.setNetwork(network);
  const switched = await service.prepareTransfer({ recipient, amount: '0.000000000000000001' });
  await assert.rejects(service.setNetwork({ ...network, expectedChainId: (BigInt(chain.evmId) + 1n).toString() }));
  await assert.rejects(service.confirmTransfer({ approvalId: switched.approvalId }));
  await service.setNetwork(network);
  chain.report.wallet.lockInvalidatesApproval = true; chain.report.wallet.networkInvalidatesApproval = true;
  for (const amount of ['0.000000000000000001', '1.000000000000000001']) {
    phase = 'native-transfer';
    const before = BigInt(await chain.rpc('eth_getBalance', [draft.address, 'latest']));
    const preview = await service.prepareTransfer({ recipient, amount });
    const approvedValue = BigInt(preview.value);
    // Renderer-owned copies cannot change the exact main-process snapshot.
    preview.recipient = Wallet.createRandom().address; preview.amount = '99'; preview.value = '99';
    const sent = await service.confirmTransfer({ approvalId: preview.approvalId });
    await assert.rejects(service.confirmTransfer({ approvalId: preview.approvalId }));
    const receipt = await chain.receipt(sent.txHash);
    assert.equal(receipt.status, '0x1');
    const tx = await chain.rpc('eth_getTransactionByHash', [sent.txHash]);
    assert.equal(tx.to.toLowerCase(), recipient.toLowerCase());
    assert(BigInt(tx.value) === approvedValue, 'Signed value differs from approved snapshot');
    const fee = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice);
    const after = BigInt(await chain.rpc('eth_getBalance', [draft.address, 'latest']));
    assert(before - after === approvedValue + fee, 'Incorrect exact balance debit');
    chain.report.transactions.push({ txHash: sent.txHash, valueAsfast: approvedValue.toString(), feeAsfast: fee.toString(), block: BigInt(receipt.blockNumber).toString(), status: 'success' });
  }
  const balance = await chain.rpc('eth_getBalance', [recipient, 'latest']);
  assert.equal(BigInt(balance), 1000000000000000002n);
  chain.report.recipientBalanceAsfast = BigInt(balance).toString();
  phase = 'restart'; service.lock(); await chain.stop(); await chain.start();
  assert.equal(await chain.rpc('eth_getBalance', [recipient, 'latest']), balance);
  const reopened = new WalletService({ dataDirectory: path.join(vaultRoot, 'primary') });
  accounts.push(reopened); await reopened.initialize(); assert(reopened.getStatus().locked);
  await reopened.unlock({ password: newPassword });
  assert(reopened.getStatus().accounts[0].address === draft.address);
  chain.report.wallet.restartLockedAndRecoverable = true; chain.report.chainRestartPersistence = true;
  chain.report.wallet.approvalSingleUse = true; chain.report.wallet.rendererMutationIgnored = true;
  chain.report.actualDesktopUI = false;
  chain.report.result = 'PASS';
} catch {
  chain.report.result = 'FAIL'; chain.report.failurePhase = phase; process.exitCode = 1;
  console.error('Windows wallet chain test failed at ' + phase + '; secret-bearing errors suppressed.');
} finally {
  for (const account of accounts) account.lock();
  try { await chain.dispose(); } catch { process.exitCode = 1; console.error('Fixture cleanup failed; see public report.'); }
  console.log(JSON.stringify({ result: chain.report.result, evidence: path.join(chain.stage, 'verification.json') }));
}
