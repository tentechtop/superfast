// Host orchestration for Rabby's existing non-production scenario framework.
// No coordinate input, production profile access, or secrets in commands/logs.
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const mobileRequire = createRequire(path.join(root, 'rabby-mobile/apps/mobile/package.json'));
const { Wallet } = mobileRequire('ethers');
const adbPath = process.env.SUPERFAST_ADB || 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe';
const device = process.env.SUPERFAST_TEST_DEVICE || '11785d69';
const pkg = 'io.superfast.wallet.android.acceptance';
const activity = `${pkg}/com.debank.rabbymobile.MainActivity`;
const apk = path.resolve(process.argv[2] || path.join(root, 'build/rabby-0.3.0-acceptance/superfast-wallet-0.3.0-rabby-acceptance-arm64-v8a.apk'));
const run = `rabby-device-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const reportPath = path.join(root, 'build', `${run}.json`);
const report = { run, device, layer: 'physical-device typed scenarios', package: pkg, apkSha256: '', tests: [], result: 'RUNNING' };
let installed = false;
let fixtureFile;
let pid;
let chain;
const reversePorts = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function adb(args, timeout = 30000) {
  return execFileSync(adbPath, ['-s', device, ...args], { encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
}
function command(params) {
  const query = new URLSearchParams({ mode: 'lifecycle-e2e', ...params });
  const url = `superfast-wallet://app/mobile/test?${query}`;
  const result = adb(['shell', 'am', 'start', '-W', '-n', activity, '-a', 'android.intent.action.VIEW', '-d', `'${url}'`]);
  if (/Error:|Exception/.test(result)) throw new Error('Android rejected the scenario intent');
}
function events() {
  const output = adb(['logcat', '-d', '--pid', pid, '-v', 'raw', 'ReactNativeJS:I', '*:S']);
  return output.split('\n').flatMap(line => {
    if (!line.includes('[RabbyRegressionScenario]')) return [];
    const start = line.indexOf('{');
    if (start < 0) return [];
    let value;
    try { value = JSON.parse(line.slice(start).trim().replace(/'$/, '')); } catch { return []; }
    return [value];
  });
}
async function waitFor(predicate, timeout = 180000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!adb(['shell', 'pidof', pkg]).trim()) throw new Error('Acceptance app stopped');
    const result = predicate(events());
    if (result) return result;
    await delay(1500);
  }
  throw new Error('Timed out waiting for a typed scenario result');
}
async function scenario(name, params = {}, expectRejected = false) {
  const runId = `${run}-${report.tests.length}`;
  command({ action: 'start', scenario: name, runId, ...params });
  const result = await waitFor(rows => {
    const relevant = rows.filter(row => row.runId === runId);
    const end = relevant.find(row => ['scenario-passed', 'scenario-failed'].includes(row.event));
    return end && { end, assertions: relevant.filter(row => row.event === 'assertion').map(row => row.data) };
  });
  const passed = expectRejected
    ? result.end.event === 'scenario-failed' && !result.assertions.some(row => row.assertion === 'superfast-testnet-approval-bound')
    : result.end.event === 'scenario-passed' && !result.assertions.some(row => row.passed === false);
  // Only documented, non-sensitive assertion observations leave the test app.
  report.tests.push({ name, runId, passed, expectedRejection: expectRejected, scenarioEvent: result.end.event, assertions: result.assertions });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ scenario: name, passed, assertions: result.assertions }));
  if (!passed) throw new Error(`Scenario failed: ${name}`);
}
(async () => {
  try {
    if (adb(['get-state']).trim() !== 'device') throw new Error('Phone not authorized');
    if (adb(['shell', 'pm', 'list', 'packages', pkg]).split(/\r?\n/).includes(`package:${pkg}`)) {
      throw new Error('Acceptance package already exists; refusing to touch an unowned profile');
    }
    report.apkSha256 = crypto.createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
    const verified = JSON.parse(fs.readFileSync(apk + '.verification.json', 'utf8').replace(/^\uFEFF/, ''));
    assert(verified.result === 'PASS' && verified.packageName === pkg && verified.apkSha256 === report.apkSha256 && verified.sameDevelopmentCertificate, 'Acceptance package verification missing or mismatched');
    const install = adb(['install', '--no-incremental', apk], 180000);
    if (!install.includes('Success')) throw new Error('Acceptance APK installation did not succeed');
    installed = true;
    adb(['shell', 'am', 'start', '-W', '-n', activity]);
    await delay(10000);
    pid = adb(['shell', 'pidof', pkg]).trim();
    if (!/^\d+$/.test(pid)) throw new Error('Acceptance app did not remain running');
    command({ action: 'configure', enabled: 'true' });
    await waitFor(rows => rows.find(row => row.message === 'configured' && row.enabled), 30000);
    await scenario('wallet-create');
    await scenario('wallet-backup', { createIfMissing: 'false' });
    await scenario('lock-unlock', { autoSubmit: 'true' });
    const privateWallet = Wallet.createRandom();
    const mnemonicWallet = Wallet.createRandom();
    const fixtureId = `${run}-import`;
    fixtureFile = path.join(root, 'build', `${fixtureId}.json`);
    fs.writeFileSync(fixtureFile, JSON.stringify({ privateKeys: [privateWallet.privateKey], seedPhrases: [mnemonicWallet.mnemonic.phrase] }), { flag: 'wx' });
    const destination = `/sdcard/Android/data/${pkg}/files/rabby-regression-fixtures`;
    adb(['shell', 'mkdir', '-p', destination]);
    adb(['push', fixtureFile, `${destination}/${fixtureId}.json`]);
    fs.unlinkSync(fixtureFile);
    fixtureFile = undefined;
    await scenario('wallet-onboarding', { fixture: fixtureId });
    await scenario('lock-unlock', { autoSubmit: 'true' });
    const { IsolatedWalletChain } = await import(pathToFileURL(path.join(root, '../tools/isolated-chain.mjs')).href);
    chain = new IsolatedWalletChain('rabby-mobile');
    await chain.initialize([privateWallet.address]);
    report.chainId = chain.chainId;
    report.chainEvidence = path.join(chain.stage, 'verification.json');
    const mappings = adb(['reverse', '--list']);
    for (const url of [chain.evmRpc, chain.rest, chain.comet]) {
      const port = new URL(url).port;
      if (mappings.includes(`tcp:${port} `)) throw new Error('Refusing to replace an existing USB mapping');
      adb(['reverse', `tcp:${port}`, `tcp:${port}`]);
      reversePorts.push(port);
    }
    const recipient = Wallet.createRandom().address;
    const transfer = {
      chain: `custom_${chain.evmId}`, localCosmosChainId: chain.chainId,
      localRpc: chain.evmRpc, localRest: chain.rest, localComet: chain.comet,
      fromAddress: privateWallet.address, toAddress: recipient,
      accountSuffix: privateWallet.address.slice(-8), broadcast: 'true',
    };
    report.transfers = [];
    for (const amount of ['0.000000000000000001', '1.000000000000000001']) {
      const raw = amount === '0.000000000000000001' ? 1n : 1000000000000000001n;
      const senderBefore = BigInt(await chain.rpc('eth_getBalance', [privateWallet.address, 'latest']));
      const recipientBefore = BigInt(await chain.rpc('eth_getBalance', [recipient, 'latest']));
      let scanned = BigInt(await chain.rpc('eth_blockNumber'));
      await scenario('send-transfer', { ...transfer, amount });
      const tx = await chain.until(async () => {
        const head = BigInt(await chain.rpc('eth_blockNumber'));
        while (scanned < head) {
          const block = await chain.rpc('eth_getBlockByNumber', [`0x${(++scanned).toString(16)}`, true]);
          const match = block.transactions.find(item => item.from.toLowerCase() === privateWallet.address.toLowerCase() && item.to?.toLowerCase() === recipient.toLowerCase() && BigInt(item.value) === raw);
          if (match) return match;
        }
        return false;
      }, 'signed phone transaction committed');
      const receipt = await chain.receipt(tx.hash);
      assert.equal(receipt.status, '0x1');
      const fee = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice || tx.gasPrice);
      const senderAfter = BigInt(await chain.rpc('eth_getBalance', [privateWallet.address, receipt.blockNumber]));
      const recipientAfter = BigInt(await chain.rpc('eth_getBalance', [recipient, receipt.blockNumber]));
      assert.equal(recipientAfter - recipientBefore, raw);
      assert.equal(senderBefore - senderAfter, raw + fee);
      report.transfers.push({ amount, valueAsfast: raw.toString(), hash: tx.hash, feeAsfast: fee.toString(), exactBalanceDeltas: true, status: receipt.status });
      console.log(JSON.stringify({ phoneTransfer: 'PASS', ...report.transfers.at(-1) }));
    }
    const nonceBeforeRejection = await chain.rpc('eth_getTransactionCount', [privateWallet.address, 'latest']);
    const wrongId = (BigInt(chain.evmId) + 1n).toString();
    await scenario('send-transfer', { ...transfer, amount: '0.000000000000000001', chain: `custom_${wrongId}`, localCosmosChainId: `superfast-local-${wrongId}` }, true);
    assert.equal(await chain.rpc('eth_getTransactionCount', [privateWallet.address, 'latest']), nonceBeforeRejection);
    report.wrongChainRejectedWithoutBroadcast = true;
    await chain.stop();
    await chain.start();
    assert.equal(BigInt(await chain.rpc('eth_getBalance', [recipient, 'latest'])), 1000000000000000002n);
    report.chainRestartPreservedBalances = true;
    // Cold process restart must decrypt the same persisted native vault.
    adb(['shell', 'am', 'force-stop', pkg]);
    adb(['shell', 'am', 'start', '-W', '-n', activity]);
    await delay(10000);
    pid = adb(['shell', 'pidof', pkg]).trim();
    await scenario('lock-unlock', { autoSubmit: 'true' });
    await scenario('wallet-backup', { createIfMissing: 'false' });
    report.result = 'PASS';
    chain.report.result = 'PASS';
  } catch (error) {
    report.result = 'FAIL';
    // Never forward arbitrary child-process output or fixtures into evidence.
    report.error = error.message.split('\n')[0].slice(0, 240);
    process.exitCode = 1;
  } finally {
    const cleanupErrors = [];
    if (fixtureFile) { try { fs.unlinkSync(fixtureFile); } catch { cleanupErrors.push('host-fixture'); } }
    if (chain) {
      chain.report.result = report.result === 'PASS' ? 'PASS' : 'FAIL';
      try { await chain.dispose(); } catch { cleanupErrors.push('owned-chain'); }
    }
    for (const port of reversePorts) { try { adb(['reverse', '--remove', `tcp:${port}`]); } catch { cleanupErrors.push('usb-mapping'); } }
    if (installed) {
      try {
        const result = adb(['uninstall', pkg], 60000);
        report.testPackageRemoved = result.includes('Success');
        if (!report.testPackageRemoved) cleanupErrors.push('test-package');
      } catch { cleanupErrors.push('test-package'); }
    }
    report.cleanupErrors = cleanupErrors;
    if (cleanupErrors.length) { report.result = 'FAIL'; process.exitCode = 1; }
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ result: report.result, reportPath, error: report.error, testPackageRemoved: report.testPackageRemoved }));
  }
})();
