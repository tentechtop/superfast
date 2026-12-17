'use strict';

// Native Windows integration. All identities belong to a newly created loopback fixture.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { createServer } = require('node:net');
const { resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const SimpleKeyring = require('@rabby-wallet/eth-simple-keyring');
const { Common, Hardfork } = require('@ethereumjs/common');
const {
  LegacyTransaction,
  FeeMarketEIP1559Transaction,
  TransactionFactory,
} = require('@ethereumjs/tx');
const passworder = require('@metamask/browser-passworder');

const workspace = resolve(__dirname, '../../..');
const cosmosRoot = resolve(workspace, 'super-fast-cosmos');
const defaultBinary = resolve(cosmosRoot, 'bin/superfastd.exe');
const stageParent = resolve(workspace, 'superfast-node/tmp');
// Deliberately a test fixture, not the ID of a released extension.
const allowedOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const deniedOrigin = 'chrome-extension://pppppppppppppppppppppppppppppppp';
const scale = 10n ** 18n;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function listen(port = 0) {
  const server = createServer();
  await new Promise((done, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', done);
  });
  return server;
}

async function close(server) {
  if (server.listening) await new Promise((done) => server.close(done));
}

async function bounded(promise, ms, message) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function runKeyringChainSmoke({ binary = defaultBinary } = {}) {
  assert.ok(process.platform === 'win32', 'Native Windows is required');
  binary = resolve(binary);
  assert.ok(
    binary.endsWith('.exe') && existsSync(binary),
    'Build the Windows node EXE first'
  );
  assert.ok(
    existsSync(stageParent),
    'The isolated superfast-node/tmp parent must exist'
  );
  const evmId = BigInt(Date.now());
  const chainId = `superfast-local-${evmId}`;
  const stage = resolve(
    stageParent,
    `superfast-stage-cosmos-wallet-keyring-${evmId}-${randomBytes(4).toString(
      'hex'
    )}`
  );
  assert.ok(
    stage.startsWith(`${stageParent}${sep}`),
    'Fixture path is outside the allowed parent'
  );
  mkdirSync(stage); // Exclusive creation: never reuse or overwrite a node home.
  const home = resolve(stage, 'node1');
  const report = {
    result: 'RUNNING',
    platform: `${process.platform}/${process.arch}`,
    chain_id: chainId,
    evm_chain_id: evmId.toString(),
    native_decimals: 18,
    binary_sha256: createHash('sha256')
      .update(readFileSync(binary))
      .digest('hex'),
    signing_provider: '@rabby-wallet/eth-simple-keyring',
    browser_ui_tested: false,
    extension_origin_fixture: allowedOrigin,
    transactions: [],
    runs: [],
  };
  let phase = 'initialization';
  let child;
  let exit;
  let tail = '';
  let run;
  let interrupted = false;
  const reserved = [];
  const ports = [];
  const original = new SimpleKeyring();
  const signer = new SimpleKeyring();
  const passwordBytes = randomBytes(32);
  let secretData;
  let vault;
  let password = passwordBytes.toString('base64');
  let ethUrl;
  let restUrl;
  let cometUrl;
  let nodeArgs;
  const onInterrupt = () => {
    interrupted = true;
    if (child && child.exitCode === null && !child.stdin.destroyed)
      child.stdin.end('shutdown\n');
  };
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onInterrupt);

  function cli(args) {
    const result = spawnSync(binary, [...args, '--home', home], {
      cwd: cosmosRoot,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60_000,
      maxBuffer: 8 << 20,
    });
    // CLI output is never reflected in errors; it may contain sensitive fixture fields.
    assert.ok(result.status === 0, `Node CLI failed during ${phase}`);
    return result.stdout.trim();
  }

  async function request(url, options = {}) {
    return fetch(url, {
      ...options,
      credentials: 'omit',
      redirect: 'error',
      headers: { Origin: allowedOrigin, ...options.headers },
      signal: AbortSignal.timeout(10_000),
    });
  }

  async function rpcEnvelope(method, params = []) {
    const response = await request(ethUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    assert.ok(response.status === 200, 'Ethereum RPC did not return HTTP 200');
    assert.ok(
      response.headers.get('access-control-allow-origin') === allowedOrigin,
      'RPC did not authorize the exact test origin'
    );
    const body = await response.json();
    assert.ok(
      body.jsonrpc === '2.0' && body.id === 1,
      'Invalid JSON-RPC response envelope'
    );
    return body;
  }

  async function rpc(method, params = []) {
    const body = await rpcEnvelope(method, params);
    assert.ok(!body.error, `Ethereum RPC rejected ${method}`);
    return body.result;
  }

  async function until(check, label, timeoutMs = 90_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      assert.ok(!interrupted, 'Fixture interrupted');
      assert.ok(
        !child || child.exitCode === null,
        'Owned node exited unexpectedly'
      );
      const result = await check();
      if (result) return result;
      await sleep(250);
    }
    throw new Error(`Timed out: ${label}`);
  }

  async function start() {
    tail = '';
    run = { pid: null, graceful_shutdown: false, forced_termination: false };
    report.runs.push(run);
    child = spawn(binary, nodeArgs, {
      cwd: cosmosRoot,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    run.pid = child.pid;
    child.stdin.on('error', () => undefined);
    const capture = (bytes) => {
      tail = `${tail}${bytes}`.slice(-256_000);
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    exit = new Promise((done) => {
      child.once('exit', (code, signal) => done({ code, signal }));
      child.once('error', () => done({ code: -1, spawn_error: true }));
    });
    await until(async () => {
      try {
        return (
          BigInt(await rpc('eth_chainId')) === evmId &&
          BigInt(await rpc('eth_blockNumber')) >= 3n
        );
      } catch {
        return false;
      }
    }, 'new node initial blocks');
  }

  async function stop() {
    if (!child) return;
    const owned = child;
    if (owned.exitCode === null && !owned.stdin.destroyed)
      owned.stdin.end('shutdown\n');
    let outcome;
    try {
      outcome = await bounded(exit, 30_000, 'Managed shutdown timed out');
    } catch {
      run.forced_termination = true;
      // Last-resort cleanup is restricted to this exact child; it is a failed acceptance.
      owned.kill();
      outcome = await bounded(
        exit,
        5_000,
        'Owned node did not exit after cleanup'
      );
    }
    run.exit_code = outcome.code;
    run.graceful_shutdown =
      outcome.code === 0 &&
      !run.forced_termination &&
      /graceful shutdown requested/.test(tail);
    child = undefined;
    tail = '';
    assert.ok(
      run.graceful_shutdown,
      'Node did not complete managed graceful shutdown'
    );
  }

  function bankBalance(address) {
    const result = JSON.parse(
      cli([
        'query',
        'bank',
        'balances',
        address,
        '--node',
        cometUrl,
        '--output',
        'json',
      ])
    );
    return BigInt(
      result.balances.find((coin) => coin.denom === 'asfast')?.amount ?? '0'
    );
  }

  try {
    process.stdout.write(`Isolated keyring-chain fixture: ${stage}\n`);
    phase = 'reserve loopback ports';
    for (let i = 0; i < 5; i++) {
      const server = await listen();
      reserved.push(server);
      ports.push(server.address().port);
    }
    const [cometPort, p2pPort, grpcPort, ethPort, restPort] = ports;
    cometUrl = `http://127.0.0.1:${cometPort}`;
    ethUrl = `http://127.0.0.1:${ethPort}`;
    restUrl = `http://127.0.0.1:${restPort}`;
    report.endpoints = { comet: cometUrl, evm: ethUrl, rest: restUrl };

    phase = 'fresh Rabby fixture vault';
    const [sender, recipient] = await original.addAccounts(2);
    secretData = await original.serialize();
    vault = await passworder.encrypt(password, secretData);
    await signer.deserialize(await passworder.decrypt(password, vault));
    assert.ok(
      (await signer.getAccounts())[0] === sender,
      'Rabby vault restored a different account'
    );
    report.sender = sender;
    report.recipient = recipient;
    report.ephemeral_vault_restored = true;

    phase = 'new isolated genesis';
    cli(['init', 'superfast-rabby-keyring-fixture', '--chain-id', chainId]);
    cli([
      'keys',
      'add',
      'validator',
      '--algo',
      'eth_secp256k1',
      '--no-backup',
      '--keyring-backend',
      'test',
      '--output',
      'json',
    ]);
    const validator = cli([
      'keys',
      'show',
      'validator',
      '--address',
      '--keyring-backend',
      'test',
    ]);
    cli([
      'genesis',
      'add-genesis-account',
      validator,
      `${1_000_000n * scale}asfast`,
    ]);
    cli(['genesis', 'add-genesis-account', sender, `${100n * scale}asfast`]);
    cli([
      'genesis',
      'gentx',
      'validator',
      `${100_000n * scale}asfast`,
      '--chain-id',
      chainId,
      '--keyring-backend',
      'test',
    ]);
    cli(['genesis', 'collect-gentxs']);
    cli(['genesis', 'validate-genesis']);
    report.genesis_sha256 = createHash('sha256')
      .update(readFileSync(resolve(home, 'config/genesis.json')))
      .digest('hex');
    report.test_funds_only = true;
    nodeArgs = [
      'start',
      '--home',
      home,
      '--managed',
      '--rpc.laddr',
      `tcp://127.0.0.1:${cometPort}`,
      '--p2p.laddr',
      `tcp://127.0.0.1:${p2pPort}`,
      '--grpc.address',
      `127.0.0.1:${grpcPort}`,
      '--json-rpc.address',
      `127.0.0.1:${ethPort}`,
      '--json-rpc.cors',
      allowedOrigin,
      '--api.enable',
      '--api.address',
      `tcp://127.0.0.1:${restPort}`,
      '--api.cors',
      allowedOrigin,
      '--log_no_color',
    ];
    for (const server of reserved) await close(server);
    phase = 'native Windows node start';
    await start();

    phase = 'chain identity and extension-origin policy';
    const nodeInfo = await request(
      `${restUrl}/cosmos/base/tendermint/v1beta1/node_info`
    );
    assert.ok(
      nodeInfo.status === 200 &&
        nodeInfo.headers.get('access-control-allow-origin') === allowedOrigin,
      'REST did not authorize the exact test origin'
    );
    assert.ok(
      (await nodeInfo.json()).default_node_info.network === chainId,
      'Cosmos REST chain identity mismatch'
    );
    for (const [endpoint, method] of [
      [ethUrl, 'POST'],
      [`${restUrl}/cosmos/base/tendermint/v1beta1/node_info`, 'GET'],
    ]) {
      const allowed = await request(endpoint, {
        method: 'OPTIONS',
        headers: {
          'Access-Control-Request-Method': method,
          'Access-Control-Request-Headers': 'content-type',
        },
      });
      assert.ok(
        allowed.status === 204 &&
          allowed.headers.get('access-control-allow-origin') === allowedOrigin,
        'Explicit extension preflight was not authorized'
      );
      const denied = await request(endpoint, {
        method,
        headers: { Origin: deniedOrigin, 'Content-Type': 'application/json' },
        ...(method === 'POST' ? { body: '{}' } : {}),
      });
      assert.ok(
        denied.status === 403 &&
          !denied.headers.get('access-control-allow-origin'),
        'Unknown extension origin was allowed'
      );
    }
    report.extension_origin_protocol = {
      rpc_allowed: true,
      rpc_denied_unknown: true,
      rest_allowed: true,
      rest_denied_unknown: true,
      actual_browser: false,
    };
    assert.ok(
      (await rpc('eth_accounts')).length === 0,
      'Node unexpectedly exposes signing accounts'
    );
    for (const method of [
      'eth_sign',
      'eth_sendTransaction',
      'personal_unlockAccount',
    ]) {
      assert.ok(
        (await rpcEnvelope(method)).error?.code === -32601,
        'Node unexpectedly exposes a signing method'
      );
    }
    report.node_never_signs = true;

    phase = 'initial exact balances';
    assert.ok(
      BigInt(await rpc('eth_getBalance', [sender, 'latest'])) === 100n * scale,
      'Fresh Rabby account genesis funding differs'
    );
    assert.ok(
      BigInt(await rpc('eth_getBalance', [recipient, 'latest'])) === 0n,
      'Fresh recipient was unexpectedly funded'
    );
    assert.ok(
      bankBalance(sender) === 100n * scale,
      'Cosmos genesis balance differs'
    );
    const common = Common.custom(
      { name: chainId, chainId: evmId, networkId: evmId },
      { hardfork: Hardfork.London }
    );
    let firstRaw;
    let lastRecipientBalance = 0n;
    for (const [type, value] of [
      [0, 1n],
      [2, 1000000000000000001n],
    ]) {
      phase = `Rabby type-${type} signed transfer`;
      const nonce = BigInt(
        await rpc('eth_getTransactionCount', [sender, 'pending'])
      );
      const senderBefore = BigInt(
        await rpc('eth_getBalance', [sender, 'latest'])
      );
      const quotedPrice = BigInt(await rpc('eth_gasPrice'));
      const gasPrice =
        quotedPrice > 2_000_000_000n ? quotedPrice : 2_000_000_000n;
      const txData = {
        chainId: evmId,
        nonce,
        gasLimit: 21000n,
        to: recipient,
        value,
        data: '0x',
      };
      const unsigned =
        type === 0
          ? LegacyTransaction.fromTxData({ ...txData, gasPrice }, { common })
          : FeeMarketEIP1559Transaction.fromTxData(
              {
                ...txData,
                maxFeePerGas: gasPrice * 2n,
                maxPriorityFeePerGas: 1_000_000_000n,
                accessList: [],
              },
              { common }
            );
      const signed = await signer.signTransaction(sender, unsigned);
      assert.ok(
        signed.verifySignature(),
        'Rabby keyring produced an invalid signature'
      );
      const bytes = signed.serialize();
      const decoded = TransactionFactory.fromSerializedData(bytes, { common });
      assert.ok(
        decoded.getSenderAddress().toString().toLowerCase() ===
          sender.toLowerCase() &&
          decoded.value === value &&
          decoded.common.chainId() === evmId,
        'Signed transaction differs from approved fixture'
      );
      const raw = `0x${Buffer.from(bytes).toString('hex')}`;
      if (!firstRaw) firstRaw = raw;
      const hash = await rpc('eth_sendRawTransaction', [raw]);
      assert.ok(
        hash === `0x${Buffer.from(signed.hash()).toString('hex')}`,
        'Node returned a different transaction hash'
      );
      const receipt = await until(
        () => rpc('eth_getTransactionReceipt', [hash]),
        'signed transfer receipt'
      );
      assert.ok(
        receipt.status === '0x1' && BigInt(receipt.type) === BigInt(type),
        'Transaction was not successfully executed with the requested type'
      );
      assert.ok(
        receipt.from.toLowerCase() === sender.toLowerCase() &&
          receipt.to.toLowerCase() === recipient.toLowerCase(),
        'Receipt account mismatch'
      );
      const gasUsed = BigInt(receipt.gasUsed);
      const effectiveGasPrice = BigInt(receipt.effectiveGasPrice);
      const fee = gasUsed * effectiveGasPrice;
      const senderAfter = BigInt(
        await rpc('eth_getBalance', [sender, 'latest'])
      );
      const recipientAfter = BigInt(
        await rpc('eth_getBalance', [recipient, 'latest'])
      );
      assert.ok(
        senderBefore - senderAfter === value + fee,
        'Sender balance does not equal value plus exact receipt fee'
      );
      assert.ok(
        recipientAfter === lastRecipientBalance + value,
        'Recipient lost base-unit precision'
      );
      assert.ok(
        bankBalance(recipient) === recipientAfter &&
          bankBalance(sender) === senderAfter,
        'Cosmos bank and Ethereum balances diverged'
      );
      assert.ok(
        BigInt(await rpc('eth_getTransactionCount', [sender, 'latest'])) ===
          nonce + 1n,
        'Sender nonce did not advance'
      );
      lastRecipientBalance = recipientAfter;
      report.transactions.push({
        type,
        hash,
        block: BigInt(receipt.blockNumber).toString(),
        value_asfast: value.toString(),
        gas_used: gasUsed.toString(),
        effective_gas_price_asfast: effectiveGasPrice.toString(),
        fee_asfast: fee.toString(),
        sender_balance_asfast: senderAfter.toString(),
        recipient_balance_asfast: recipientAfter.toString(),
        nonce: nonce.toString(),
        status: 'success',
      });
    }

    phase = 'Windows production read-only RPC module';
    const { inspectNetwork } = await import(
      pathToFileURL(resolve(__dirname, '../../windows/src/rpc.mjs')).href
    );
    const desktopRead = await inspectNetwork({
      rpcUrl: ethUrl,
      expectedChainId: evmId.toString(),
      address: recipient,
    });
    assert.ok(
      desktopRead.chainId === evmId.toString() &&
        desktopRead.balanceRaw === lastRecipientBalance.toString() &&
        desktopRead.balanceSfast === '1.000000000000000002' &&
        desktopRead.decimals === 18,
      'Windows read-only module returned an incorrect chain or balance'
    );
    let desktopMismatchRejected = false;
    try {
      await inspectNetwork({
        rpcUrl: ethUrl,
        expectedChainId: (evmId + 1n).toString(),
        address: recipient,
      });
    } catch {
      desktopMismatchRejected = true;
    }
    assert.ok(
      desktopMismatchRejected,
      'Windows read-only module accepted the wrong expected chain ID'
    );
    report.windows_rpc_module = {
      ...desktopRead,
      mismatch_rejected: true,
      actual_desktop_ui: false,
    };

    phase = 'replay and wrong-chain rejection';
    assert.ok(
      (await rpcEnvelope('eth_sendRawTransaction', [firstRaw])).error,
      'Already-confirmed transaction was accepted again'
    );
    const otherCommon = Common.custom(
      { chainId: evmId + 1n, networkId: evmId + 1n },
      { hardfork: Hardfork.London }
    );
    const wrongChainTx = LegacyTransaction.fromTxData(
      {
        nonce: 2n,
        to: recipient,
        value: 1n,
        gasLimit: 21000n,
        gasPrice: 2_000_000_000n,
      },
      { common: otherCommon }
    );
    const wrongChainSigned = await signer.signTransaction(sender, wrongChainTx);
    assert.ok(
      (
        await rpcEnvelope('eth_sendRawTransaction', [
          `0x${Buffer.from(wrongChainSigned.serialize()).toString('hex')}`,
        ])
      ).error,
      'Wrong-chain transaction was accepted'
    );
    report.replay_rejected = true;
    report.wrong_chain_rejected = true;

    phase = 'managed restart and persistence';
    const oldHeight = BigInt(await rpc('eth_blockNumber'));
    const savedSenderBalance = BigInt(
      await rpc('eth_getBalance', [sender, 'latest'])
    );
    await stop();
    await start();
    await until(
      async () => BigInt(await rpc('eth_blockNumber')) > oldHeight,
      'restart blocks'
    );
    assert.ok(
      BigInt(await rpc('eth_getBalance', [recipient, 'latest'])) ===
        lastRecipientBalance,
      'Recipient balance changed after restart'
    );
    assert.ok(
      BigInt(await rpc('eth_getBalance', [sender, 'latest'])) ===
        savedSenderBalance,
      'Sender balance changed after restart'
    );
    assert.ok(
      BigInt(await rpc('eth_getTransactionCount', [sender, 'latest'])) === 2n,
      'Sender nonce changed after restart'
    );
    for (const transaction of report.transactions)
      assert.ok(
        (await rpc('eth_getTransactionReceipt', [transaction.hash]))?.status ===
          '0x1',
        'Confirmed receipt disappeared after restart'
      );
    report.restart_persistence = true;
    report.result = 'PASS';
  } catch {
    report.result = 'FAIL';
    report.failed_phase = phase;
  } finally {
    for (const server of reserved) await close(server);
    try {
      await stop();
    } catch {
      report.result = 'FAIL';
      report.cleanup_failure = 'Owned node did not shut down gracefully';
    }
    report.ports_released = true;
    for (const port of ports) {
      try {
        await close(await listen(port));
      } catch {
        report.ports_released = false;
      }
    }
    if (!report.ports_released) report.result = 'FAIL';
    // Remove only identities created inside this exclusively owned fixture after process exit.
    if (!child) {
      try {
        for (const relative of [
          'keyring-test',
          'config/priv_validator_key.json',
          'config/node_key.json',
        ]) {
          const target = resolve(home, relative);
          assert.ok(
            target.startsWith(`${home}${sep}`) &&
              home.startsWith(`${stage}${sep}`),
            'Refusing fixture cleanup outside its home'
          );
          rmSync(target, {
            recursive: relative === 'keyring-test',
            force: true,
          });
        }
        report.fixture_identity_files_removed = true;
      } catch {
        report.result = 'FAIL';
        report.fixture_identity_files_removed = false;
      }
    }
    for (const keyring of [original, signer]) {
      for (const wallet of keyring.wallets) wallet.privateKey.fill(0);
      keyring.wallets = [];
    }
    passwordBytes.fill(0);
    password = '';
    secretData = vault = undefined;
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onInterrupt);
    const evidence = resolve(stage, 'verification.json');
    writeFileSync(evidence, `${JSON.stringify(report, null, 2)}\n`, {
      flag: 'wx',
    });
    process.stdout.write(
      `${JSON.stringify({ ...report, evidence }, null, 2)}\n`
    );
  }
  return report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--binary')) {
    process.stderr.write(
      'Usage: node tools/keyring-chain-smoke.cjs [--binary <Windows superfastd.exe>]\n'
    );
    process.exitCode = 1;
  } else {
    runKeyringChainSmoke({ binary: args[1] }).then(
      (report) => {
        if (report.result !== 'PASS') process.exitCode = 1;
      },
      () => {
        process.stderr.write(
          'Keyring chain smoke could not finish; no private fixture data was printed.\n'
        );
        process.exitCode = 1;
      }
    );
  }
}

module.exports = { runKeyringChainSmoke };
