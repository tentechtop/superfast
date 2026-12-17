// Explicit provided-device acceptance only: never attach to a user's wallet package.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { IsolatedWalletChain } from './isolated-chain.mjs';

const walletRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adb = process.env.WALLET_TEST_ADB || 'F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe';
const serial = process.env.WALLET_TEST_DEVICE;
assert(serial && /^[a-zA-Z0-9._:-]+$/.test(serial), 'Set WALLET_TEST_DEVICE to the explicitly provided phone');
const packageId = 'io.superfast.wallet.android.acceptance';
const runner = packageId + '/io.superfast.wallet.android.WalletDeviceTests';
const apk = path.join(walletRoot, 'android/build/superfast-wallet-android-device-tests.apk');
const chain = new IsolatedWalletChain('android-wallet');
const report = chain.report;
report.device = { serial, testPackage: packageId, testApkSha256: createHash('sha256').update(fs.readFileSync(apk)).digest('hex') };
const mappings = []; let installed = false, phase = 'device-preflight';
function device(args, timeout = 180000) {
  const response = spawnSync(adb, ['-s', serial, ...args], { encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 2 << 20 });
  assert.equal(response.status, 0, 'Provided-device command failed');
  return response.stdout.trim();
}
function instrument(name, args = {}) {
  const command = ['shell', 'am', 'instrument', '-w', '-r', '-e', 'phase', name];
  for (const [key, value] of Object.entries(args)) command.push('-e', key, String(value));
  command.push(runner);
  const output = device(command);
  const match = output.match(/^INSTRUMENTATION_RESULT: report=(\{.*\})\r?$/m);
  assert(match, 'Instrumentation did not return its bounded public report');
  const evidence = JSON.parse(match[1]);
  (report.device.phases ||= []).push(evidence);
  console.log(JSON.stringify({ phase: name, result: evidence.result, assertions: evidence.assertions, checks: evidence.checks, errorType: evidence.errorType, failedPhase: evidence.failedPhase, rpcDiagnostic: evidence.rpcDiagnostic }));
  assert.equal(evidence.result, 'PASS', 'Device acceptance phase failed');
  return evidence;
}
try {
  assert.equal(device(['get-state']), 'device');
  report.device.model = device(['shell', 'getprop', 'ro.product.model']);
  report.device.sdk = device(['shell', 'getprop', 'ro.build.version.sdk']);
  const existing = device(['shell', 'pm', 'list', 'packages', packageId]);
  if (existing) {
    // This flag is only for this run's immediately preceding test-only installation.
    assert(process.argv.includes('--adopt-just-installed-test-apk'), 'Existing acceptance app is not owned by this run');
    assert.equal(existing, 'package:' + packageId);
    installed = true;
  } else {
    const output = device(['install', '--no-incremental', apk]);
    assert(output.includes('Success'), 'Test APK installation failed'); installed = true;
  }
  phase = 'device-keystore';
  const prepared = instrument('prepare');
  assert.match(prepared.address, /^0x[0-9a-fA-F]{40}$/);
  phase = 'isolated-chain';
  await chain.initialize([prepared.address]);
  const existingReverse = device(['reverse', '--list']);
  report.device.existingReverseMappings = existingReverse.split(/\r?\n/).filter(Boolean).length;
  const devicePorts = [];
  for (const hostPort of [Number(new URL(chain.evmRpc).port), Number(new URL(chain.rest).port), Number(new URL(chain.comet).port)]) {
    let devicePort;
    do { devicePort = 41000 + randomBytes(2).readUInt16BE() % 20000; }
    while (devicePorts.includes(devicePort) || existingReverse.includes('tcp:' + devicePort));
    device(['reverse', '--no-rebind', 'tcp:' + devicePort, 'tcp:' + hostPort]);
    devicePorts.push(devicePort); mappings.push('tcp:' + devicePort);
  }
  const network = { chainId: chain.chainId, evmRpc: 'http://127.0.0.1:' + devicePorts[0], rest: 'http://127.0.0.1:' + devicePorts[1], comet: 'http://127.0.0.1:' + devicePorts[2] };
  const recipient = '0x' + randomBytes(20).toString('hex');
  phase = 'device-sign-and-broadcast';
  const transfer = instrument('transfer', { ...network, recipient });
  const receipt = await chain.receipt(transfer.txHash);
  assert.equal(receipt.status, '0x1');
  assert.equal(BigInt(await chain.rpc('eth_getBalance', [recipient, 'latest'])), 1000000000000000001n);
  const transaction = await chain.rpc('eth_getTransactionByHash', [transfer.txHash]);
  assert.equal(transaction.from.toLowerCase(), prepared.address.toLowerCase());
  assert.equal(transaction.to.toLowerCase(), recipient.toLowerCase());
  assert.equal(BigInt(transaction.value), 1000000000000000001n);
  phase = 'device-and-node-restart';
  await chain.stop(); await chain.start();
  assert.equal((await chain.receipt(transfer.txHash)).status, '0x1');
  instrument('restart', { ...network, address: prepared.address, txHash: transfer.txHash });
  phase = 'device-activity-lifecycle';
  instrument('lifecycle');
  report.device.hostVerifiedTransaction = true;
  report.device.realDeviceKeystore = true;
  report.device.realDeviceNativeSigning = true;
  report.device.actualPointerKeyboardUI = false;
  report.result = 'PASS';
} catch {
  report.result = 'FAIL'; report.failurePhase = phase;
  process.exitCode = 1;
} finally {
  for (const mapping of mappings) {
    try { device(['reverse', '--remove', mapping]); }
    catch { report.result = 'FAIL'; report.device.reverseCleanupFailed = true; process.exitCode = 1; }
  }
  report.device.ownedReverseMappingsRemoved = !report.device.reverseCleanupFailed;
  if (installed) {
    try { assert(device(['uninstall', packageId]).includes('Success')); report.device.isolatedTestPackageRemoved = true; }
    catch { report.result = 'FAIL'; report.device.isolatedTestPackageRemoved = false; process.exitCode = 1; }
  }
  try { await chain.dispose(); } catch { process.exitCode = 1; }
  console.log(JSON.stringify({ result: report.result, evidence: path.join(chain.stage, 'verification.json'), failurePhase: report.failurePhase }));
}
