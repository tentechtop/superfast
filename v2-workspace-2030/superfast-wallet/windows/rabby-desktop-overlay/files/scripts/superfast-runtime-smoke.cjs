// Run with the pinned Electron executable. Fresh profile only; no GUI input.
const { app, session, ipcMain, BrowserWindow } = require('electron');
const { ElectronChromeExtensions } = require('@rabby-wallet/electron-chrome-extensions');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const parent = path.join(root, 'tmp');
fs.mkdirSync(parent, { recursive: true });
const directory = path.resolve(process.env.SUPERFAST_RUNTIME_FIXTURE || '');
assert(directory.startsWith(parent + path.sep + 'superfast-runtime-'));
assert.equal(fs.readFileSync(path.join(directory, 'fixture-owner'), 'utf8'), 'superfast-runtime-v1');
const restoring = process.env.SUPERFAST_RUNTIME_PHASE === 'restore';
// The Windows GUI subsystem does not preserve stdin reliably. This is a fresh
// test-only credential file owned and removed by the parent runner, never user data.
const input = JSON.parse(fs.readFileSync(path.join(directory, 'fixture-input.json'), 'utf8'));
app.setPath('userData', directory);
app.setPath('sessionData', path.join(directory, 'session'));
app.disableHardwareAcceleration();
const report = { result: 'RUNNING', electron: process.versions.electron, tests: [], guiInteractionTested: false, externalNetworkAllowed: false };
let stage = 'startup';
const watchdog = setTimeout(() => {
  report.result = 'FAIL'; report.failedStage = stage; report.timeout = true;
  fs.writeFileSync(path.join(directory, 'public-result.json'), JSON.stringify(report, null, 2));
  app.exit(1);
}, 120000);
process.on('uncaughtException', error => {
  report.result = 'FAIL'; report.failedStage = stage;
  report.errorType = error.name;
  if (stage === 'startup' || stage === 'load original source-built extension') report.startupError = error.message;
  fs.writeFileSync(path.join(directory, 'public-result.json'), JSON.stringify(report, null, 2));
  app.exit(1);
});
let extension, background, visiblePage;
const pending = new Map();
let readyResolve;
let ready = new Promise(resolve => { readyResolve = resolve; });
ipcMain.handle('__outer_rpc:mainwindow:is-dapp-view', () => ({ isDappView: false }));
ipcMain.handle('__outer_rpc:check-if-requestable', () => ({ result: false }));
ipcMain.handle('rabbyx:get-app-version', () => ({ version: '0.2.0-rabby.2', appChannel: 'prod' }));
ipcMain.on('rabbyx-initialized', event => { background = event.sender; readyResolve(); });
ipcMain.on('rabbyx-rpc-respond', (event, value) => {
  if (event.sender !== background) return;
  const response = JSON.parse(value);
  const handler = pending.get(response.rpcId);
  if (!handler) return;
  pending.delete(response.rpcId);
  response.error ? handler.reject(new Error('Wallet operation rejected')) : handler.resolve(response.result);
});
function bounded(promise, label, ms = 45000) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), ms); })]).finally(() => clearTimeout(timer));
}
function query(method, params = []) {
  const rpcId = crypto.randomUUID();
  const result = new Promise((resolve, reject) => pending.set(rpcId, { resolve, reject }));
  background.executeJavaScript(`document.dispatchEvent(new CustomEvent('rabbyx-rpc-query', { detail: ${JSON.stringify({ rpcId, method: 'walletController.' + method, params })} }));`).catch(() => pending.get(rpcId)?.reject(new Error('Dispatch failed')));
  return bounded(result, 'Controller timeout').finally(() => pending.delete(rpcId));
}
async function reject(action) { await assert.rejects(action); }
async function run() {
  await app.whenReady();
  fs.writeFileSync(path.join(directory, 'public-progress.json'), JSON.stringify({ ready: true }));
  const ses = session.defaultSession;
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }));
  const preloadPath = path.join(root, 'release/app/dist/main/preload.js');
  ses.setPreloads([preloadPath]);
  new ElectronChromeExtensions({ session: ses, preloadPath,
    createTab: async () => { throw new Error('No external tabs in this fixture'); },
    createWindow: async () => { throw new Error('No external windows in this fixture'); },
  });
  stage = 'load original source-built extension';
  extension = await ses.loadExtension(path.join(root, 'assets/chrome_exts/rabby'), { allowFileAccess: true });
  await bounded(ready, 'Background initialization timeout');
  assert.equal(background.getType(), 'backgroundPage');
  assert.equal(new URL(background.getURL()).hostname, extension.id);
  let { password, nextPassword } = await input;
  assert(typeof password === 'string' && password.length > 30 && typeof nextPassword === 'string' && nextPassword.length > 30);
  if (restoring) {
    stage = 'fresh process restores persisted vault';
    assert.equal(await query('isBooted'), true);
    assert.equal(await query('isUnlocked'), false);
    await reject(() => query('unlock', [password]));
    await query('unlock', [nextPassword]);
    assert.equal(await query('getAccountsCount'), 2);
    await query('lockWallet');
    report.tests.push('process-restart-preserves-vault', 'restart-requires-password', 'old-password-still-rejected');
    report.result = 'PASS';
    return;
  }
  assert.equal(await query('isBooted'), false);
  report.tests.push('source-built-background-ready', 'fresh-profile-not-booted');
  let privateKey = crypto.randomBytes(32).toString('hex');
  stage = 'original controller boot and import';
  await query('boot', [password]);
  await query('importPrivateKey', [privateKey]);
  assert.equal(await query('getAccountsCount'), 1);
  report.tests.push('user-password-boot', 'private-key-import');
  stage = 'original mnemonic generation and derivation';
  let mnemonic = await query('generateMnemonic');
  assert.equal(mnemonic.split(' ').length, 12);
  await query('createKeyringWithMnemonics', [mnemonic]);
  await query('deriveNewAccountFromMnemonic');
  assert.equal(await query('getAccountsCount'), 2);
  report.tests.push('mnemonic-create-and-derive');
  stage = 'lock and password rejection';
  await query('lockWallet');
  assert.equal(await query('isUnlocked'), false);
  await reject(() => query('unlock', [password + '-wrong']));
  assert.equal(await query('isUnlocked'), false);
  await query('unlock', [password]);
  assert.equal(await query('getAccountsCount'), 2);
  report.tests.push('lock', 'wrong-password-rejected', 'unlock-restores-accounts');
  stage = 'password change';
  await query('updatePassword', [password, nextPassword]);
  // Immediate locking must not race the password-change persistence barrier.
  await query('lockWallet');
  await reject(() => query('unlock', [password]));
  await query('unlock', [nextPassword]);
  assert.equal(await query('getAccountsCount'), 2);
  report.tests.push('password-change-restores-accounts');
  stage = 'original extension page load';
  visiblePage = new BrowserWindow({ show: false, webPreferences: { session: ses, preload: preloadPath, contextIsolation: true, nodeIntegration: false } });
  await visiblePage.loadURL(`chrome-extension://${extension.id}/index.html#/dashboard`);
  const rendered = await bounded((async () => {
    for (let i = 0; i < 50; i++) {
      if (await visiblePage.webContents.executeJavaScript('document.body.innerText.trim().length > 0')) return true;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    return false;
  })(), 'Original page render timeout');
  assert(rendered);
  report.tests.push('original-extension-page-renders');
  await query('lockWallet');
  privateKey = mnemonic = password = nextPassword = '';
  report.result = 'PASS';
}
run().catch(error => {
  report.result = 'FAIL'; report.failedStage = stage;
  if (stage === 'startup' || stage === 'load original source-built extension') report.startupError = error.message;
}).finally(async () => {
  if (visiblePage && !visiblePage.isDestroyed()) visiblePage.destroy();
  session.defaultSession.flushStorageData();
  // Remove fresh profile after Electron releases its handles; parent runner owns cleanup.
  report.fixtureDirectory = directory;
  fs.writeFileSync(path.join(directory, 'public-result.json'), JSON.stringify(report, null, 2));
  process.stdout.write(JSON.stringify(report) + '\n');
  clearTimeout(watchdog);
  app.exit(report.result === 'PASS' ? 0 : 1);
});
