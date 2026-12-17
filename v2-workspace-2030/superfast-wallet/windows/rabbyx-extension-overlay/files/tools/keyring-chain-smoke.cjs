// Actual RabbyX keyring primitives against a fresh native Windows Cosmos EVM node.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const SimpleKeyring = require('@rabby-wallet/eth-simple-keyring');
const { Common, Hardfork } = require('@ethereumjs/common');
const { Transaction, FeeMarketEIP1559Transaction, TransactionFactory } = require('@ethereumjs/tx');
const passworder = require('@metamask/browser-passworder');
async function main() {
  const { IsolatedWalletChain } = await import(pathToFileURL(path.resolve(__dirname, '../../../tools/isolated-chain.mjs')));
  const chain = new IsolatedWalletChain('rabbyx-keyring');
  const original = new SimpleKeyring();
  const signer = new SimpleKeyring();
  let password = randomBytes(32).toString('base64');
  let serialized, vault;
  let phase = 'fresh keyring';
  try {
    const [from, to] = await original.addAccounts(2);
    serialized = await original.serialize();
    vault = await passworder.encrypt(password, serialized);
    await signer.deserialize(await passworder.decrypt(password, vault));
    phase = 'fresh Windows chain';
    await chain.initialize([from]);
    const common = Common.custom({ name: chain.chainId, chainId: BigInt(chain.evmId), networkId: BigInt(chain.evmId) }, { hardfork: Hardfork.London });
    const receipts = [];
    let expectedBalance = 0n, firstRaw;
    for (const [type, value] of [[0, 1n], [2, 1000000000000000001n]]) {
      phase = 'sign and broadcast type ' + type;
      const nonce = BigInt(await chain.rpc('eth_getTransactionCount', [from, 'pending']));
      const before = BigInt(await chain.rpc('eth_getBalance', [from, 'latest']));
      const quoted = BigInt(await chain.rpc('eth_gasPrice'));
      const price = quoted > 2000000000n ? quoted : 2000000000n;
      const data = { nonce, gasLimit: 21000n, to, value, data: '0x' };
      const unsigned = type === 0 ? Transaction.fromTxData({ ...data, gasPrice: price }, { common })
        : FeeMarketEIP1559Transaction.fromTxData({ ...data, chainId: BigInt(chain.evmId), maxFeePerGas: price * 2n, maxPriorityFeePerGas: 1000000000n }, { common });
      const signed = await signer.signTransaction(from, unsigned);
      const decoded = TransactionFactory.fromSerializedData(signed.serialize(), { common });
      assert.equal(decoded.value, value);
      assert.equal(decoded.getSenderAddress().toString().toLowerCase(), from.toLowerCase());
      const raw = '0x' + Buffer.from(signed.serialize()).toString('hex');
      firstRaw ||= raw;
      const hash = await chain.rpc('eth_sendRawTransaction', [raw]);
      assert.equal(hash, '0x' + Buffer.from(signed.hash()).toString('hex'));
      const receipt = await chain.receipt(hash);
      assert.equal(receipt.status, '0x1');
      const fee = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice);
      expectedBalance += value;
      assert.equal(BigInt(await chain.rpc('eth_getBalance', [to, 'latest'])), expectedBalance);
      assert.equal(before - BigInt(await chain.rpc('eth_getBalance', [from, 'latest'])), value + fee);
      receipts.push({ hash, type, amountAsfast: value.toString(), feeAsfast: fee.toString(), status: receipt.status });
    }
    phase = 'replay and wrong chain';
    await assert.rejects(() => chain.rpc('eth_sendRawTransaction', [firstRaw]));
    const wrongCommon = Common.custom({ chainId: BigInt(chain.evmId) + 1n, networkId: BigInt(chain.evmId) + 1n }, { hardfork: Hardfork.London });
    const wrong = await signer.signTransaction(from, Transaction.fromTxData({ nonce: 2n, gasLimit: 21000n, gasPrice: 2000000000n, to, value: 1n }, { common: wrongCommon }));
    await assert.rejects(() => chain.rpc('eth_sendRawTransaction', ['0x' + Buffer.from(wrong.serialize()).toString('hex')]));
    phase = 'node restart';
    await chain.stop();
    await chain.start();
    assert.equal(BigInt(await chain.rpc('eth_getBalance', [to, 'latest'])), expectedBalance);
    for (const receipt of receipts) assert.equal((await chain.receipt(receipt.hash)).status, '0x1');
    Object.assign(chain.report, { result: 'PASS', receipts, recipientBalanceAsfast: expectedBalance.toString(), replayRejected: true, wrongChainRejected: true, restartPersistence: true,
      source: 'RabbyX 2b3f0f0', signingProvider: '@rabby-wallet/eth-simple-keyring', desktopGuiApprovalTested: false });
  } catch {
    chain.report.result = 'FAIL'; chain.report.failedPhase = phase;
  } finally {
    for (const keyring of [original, signer]) {
      for (const wallet of keyring.wallets || []) wallet.privateKey.fill(0);
      keyring.wallets = [];
    }
    password = ''; serialized = vault = undefined;
    await chain.dispose();
    if (chain.report.result !== 'PASS') process.exitCode = 1;
  }
}
main().catch(() => { console.error('Fixture could not complete; no key material was printed.'); process.exitCode = 1; });
