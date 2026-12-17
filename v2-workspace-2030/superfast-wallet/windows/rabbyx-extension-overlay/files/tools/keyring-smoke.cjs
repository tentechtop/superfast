'use strict';

// Offline acceptance of the installed Rabby keyring and vault primitives.
// Never load user profiles, persist fixtures, or print keys/vaults/raw transactions.
const assert = require('node:assert/strict');
const { randomBytes, randomInt } = require('node:crypto');
const SimpleKeyring = require('@rabby-wallet/eth-simple-keyring');
const { Common, Hardfork } = require('@ethereumjs/common');
const {
  Transaction: LegacyTransaction,
  FeeMarketEIP1559Transaction,
  TransactionFactory,
} = require('@ethereumjs/tx');
const passworder = require('@metamask/browser-passworder');

let currentStage = 'initialization';

async function mustReject(action, label) {
  let rejected = false;
  try {
    await action();
  } catch {
    rejected = true;
  }
  assert.ok(rejected, label);
}

function customCommon(chainId) {
  return Common.custom(
    { name: 'superfast-offline-fixture', chainId, networkId: chainId },
    { hardfork: Hardfork.London }
  );
}

function clearKeyring(keyring) {
  // Best effort only: JavaScript strings and library-internal copies are GC-managed.
  for (const wallet of keyring?.wallets || []) wallet.privateKey.fill(0);
  if (keyring) keyring.wallets = [];
}

async function runKeyringSmoke({ chainId } = {}) {
  const requestedId = String(
    chainId ?? 9_000_000_000_000 + randomInt(1_000_000)
  );
  assert.ok(
    /^[1-9][0-9]{0,14}$/.test(requestedId),
    'chain-id must be a positive integer of at most 15 digits'
  );
  const expectedChainId = BigInt(requestedId);
  const common = customCommon(expectedChainId);
  const wrongCommon = customCommon(expectedChainId + 1n);
  const keyring = new SimpleKeyring();
  const restored = new SimpleKeyring();
  const passwordBytes = randomBytes(32);
  let password = passwordBytes.toString('base64');
  let serialized;
  let decrypted;
  let encrypted;
  let reencrypted;
  const checks = [];

  try {
    currentStage = 'fresh Rabby keyring accounts';
    const addresses = await keyring.addAccounts(2);
    assert.ok(
      addresses.length === 2 && addresses[0] !== addresses[1],
      'fresh keyring account generation failed'
    );
    serialized = [{ type: keyring.type, data: await keyring.serialize() }];
    assert.ok(
      serialized[0].data.length === 2,
      'unexpected serialized account count'
    );
    checks.push('fresh-rabby-keyring');

    currentStage = 'vault encryption and restore';
    // Matches the extension password helper's explicit-password primitives.
    encrypted = await passworder.encryptWithDetail(password, serialized);
    reencrypted = await passworder.encryptWithDetail(password, serialized);
    assert.ok(
      encrypted.vault !== reencrypted.vault,
      'vault encryption must be randomized'
    );
    const envelope = JSON.parse(encrypted.vault);
    assert.ok(
      envelope.keyMetadata?.algorithm === 'PBKDF2' &&
        envelope.keyMetadata.params.iterations >= 900000,
      'unexpected vault derivation parameters'
    );
    decrypted = await passworder.decryptWithDetail(password, encrypted.vault);
    assert.ok(
      JSON.stringify(decrypted.vault) === JSON.stringify(serialized),
      'vault round trip changed serialized keyring'
    );
    assert.ok(
      decrypted.vault[0].type === keyring.type,
      'restored keyring type differs'
    );
    await restored.deserialize(decrypted.vault[0].data);
    const restoredAddresses = await restored.getAccounts();
    assert.ok(
      JSON.stringify(restoredAddresses) === JSON.stringify(addresses),
      'restored account addresses differ'
    );
    checks.push('randomized-vault-encryption', 'vault-restore');

    currentStage = 'vault wrong-password and tamper rejection';
    await mustReject(
      () => passworder.decrypt(`${password}-wrong`, encrypted.vault),
      'wrong password was accepted'
    );
    envelope.data = `${
      envelope.data[0] === 'A' ? 'B' : 'A'
    }${envelope.data.slice(1)}`;
    await mustReject(
      () => passworder.decrypt(password, JSON.stringify(envelope)),
      'modified ciphertext was accepted'
    );
    checks.push('wrong-password-rejected', 'tampered-vault-rejected');

    const examples = [
      {
        name: 'legacy-eip155',
        type: 0,
        value: 1000000000000000001n,
        unsigned: LegacyTransaction.fromTxData(
          {
            nonce: 0n,
            gasPrice: 2000000000n,
            gasLimit: 21000n,
            to: addresses[1],
            value: 1000000000000000001n,
            data: '0x',
          },
          { common }
        ),
      },
      {
        name: 'type2-eip1559',
        type: 2,
        value: 1n,
        unsigned: FeeMarketEIP1559Transaction.fromTxData(
          {
            chainId: expectedChainId,
            nonce: 1n,
            maxFeePerGas: 3000000000n,
            maxPriorityFeePerGas: 1000000000n,
            gasLimit: 21000n,
            to: addresses[1],
            value: 1n,
            data: '0x',
            accessList: [],
          },
          { common }
        ),
      },
    ];

    for (const example of examples) {
      currentStage = `${example.name} signing and sender recovery`;
      const signed = await restored.signTransaction(
        addresses[0],
        example.unsigned
      );
      assert.ok(
        signed.isSigned() && signed.verifySignature(),
        'keyring returned an invalid signature'
      );
      const decoded = TransactionFactory.fromSerializedData(
        signed.serialize(),
        { common }
      );
      assert.ok(
        decoded.type === example.type,
        'decoded transaction type differs'
      );
      assert.ok(
        decoded.common.chainId() === expectedChainId,
        'decoded transaction chain ID differs'
      );
      assert.ok(
        decoded.getSenderAddress().toString().toLowerCase() ===
          addresses[0].toLowerCase(),
        'decoded sender differs from selected keyring account'
      );
      assert.ok(
        decoded.value === example.value,
        'decoded integer value lost precision'
      );
      assert.ok(
        decoded.to.toString().toLowerCase() === addresses[1].toLowerCase(),
        'decoded recipient differs'
      );
      assert.ok(
        decoded.nonce === BigInt(example.type === 0 ? 0 : 1),
        'decoded nonce differs'
      );
      if (example.type === 0) {
        assert.ok(
          (decoded.v - 35n) / 2n === expectedChainId,
          'legacy signature is not EIP-155 protected'
        );
      } else {
        assert.ok(
          decoded.chainId === expectedChainId,
          'type-2 payload chain ID differs'
        );
      }
      await mustReject(
        () =>
          TransactionFactory.fromSerializedData(signed.serialize(), {
            common: wrongCommon,
          }),
        'wrong chain context accepted signed transaction'
      );
      checks.push(
        `${example.name}-signed`,
        `${example.name}-sender-recovered`,
        `${example.name}-wrong-chain-rejected`
      );
    }

    currentStage = 'unknown keyring account rejection';
    await mustReject(
      () =>
        restored.signTransaction(
          '0x0000000000000000000000000000000000000000',
          examples[0].unsigned
        ),
      'unknown account was allowed to sign'
    );
    checks.push('unknown-account-rejected');
    currentStage = 'complete';
    return {
      status: 'passed',
      mode: 'offline',
      chainId: requestedId,
      keyring: '@rabby-wallet/eth-simple-keyring',
      checks,
      count: checks.length,
      broadcast: false,
      persistedFixtures: false,
    };
  } finally {
    clearKeyring(keyring);
    clearKeyring(restored);
    passwordBytes.fill(0);
    password = '';
    serialized = decrypted = encrypted = reencrypted = undefined;
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--chain-id')) {
    process.stderr.write(
      'Usage: node tools/keyring-smoke.cjs [--chain-id <positive integer, at most 15 digits>]\n'
    );
    process.exitCode = 1;
  } else {
    runKeyringSmoke({ chainId: args[1] }).then(
      (report) => process.stdout.write(`${JSON.stringify(report, null, 2)}\n`),
      () => {
        // Dependency errors can include input data. Never print their objects or stacks.
        process.stderr.write(
          `Keyring smoke failed during: ${currentStage}. No fixture data was printed.\n`
        );
        process.exitCode = 1;
      }
    );
  }
}

module.exports = { runKeyringSmoke };
