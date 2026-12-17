import { app, BrowserWindow, dialog, ipcMain, protocol, session, Menu } from 'electron';
import fs from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_URL, IPC, prepareDataDirectorySync, rendererPath, requireTrustedSender } from './policy.mjs';
import { inspectExtension } from './extension.mjs';
import { inspectNetwork } from './rpc.mjs';
import { WalletService } from './WalletService.mjs';

const codeRoot = path.dirname(fileURLToPath(import.meta.url));
let window;
let networkBusy = false;
let extensionBusy = false;
let lastExtension = null;
let walletService;
app.setName('superfast Wallet');
app.setAppUserModelId('org.superfast.wallet.windows');
app.enableSandbox();
protocol.registerSchemesAsPrivileged([{
  scheme: 'superfast-wallet',
  privileges: { standard: true, secure: true, supportFetchAPI: false },
}]);

function explicitDataPath() {
  const args = process.argv.filter(arg => arg.startsWith('--data-dir='));
  if (args.length > 1) throw new Error('只能指定一个数据目录。');
  if (args.length) return args[0].slice('--data-dir='.length);
  if (!app.isPackaged) return path.join(app.getAppPath(), '.local', 'data');
  return path.join(process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe')), 'data');
}

async function main() {
  // Validate and redirect storage synchronously before Chromium reaches app.ready.
  const dataDirectory = prepareDataDirectorySync(explicitDataPath());
  mkdirSync(path.join(dataDirectory, 'session'), { recursive: true });
  app.setPath('userData', dataDirectory);
  app.setPath('sessionData', path.join(dataDirectory, 'session'));
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  walletService = new WalletService({ dataDirectory });
  await walletService.initialize();
  app.on('second-instance', () => {
    if (window) { if (window.isMinimized()) window.restore(); window.focus(); }
  });
  await app.whenReady();
  Menu.setApplicationMenu(null);
  const isolatedSession = session.fromPartition('superfast-wallet-shell');
  isolatedSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  isolatedSession.setPermissionCheckHandler(() => false);
  isolatedSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !rendererPath(details.url, path.join(codeRoot, 'ui')) });
  });
  isolatedSession.protocol.handle('superfast-wallet', async request => {
    const target = rendererPath(request.url, path.join(codeRoot, 'ui'));
    if (!target || request.method !== 'GET') return new Response('Not found', { status: 404 });
    const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
    return new Response(await fs.readFile(target), {
      headers: { 'content-type': mime[path.extname(target)], 'x-content-type-options': 'nosniff' },
    });
  });
  window = new BrowserWindow({
    width: 1120, height: 820, minWidth: 920, minHeight: 700, show: false,
    title: 'superfast Wallet · Windows Preview', backgroundColor: '#101513',
    webPreferences: {
      session: isolatedSession, preload: path.join(codeRoot, 'preload.cjs'),
      nodeIntegration: false, nodeIntegrationInWorker: false,
      contextIsolation: true, sandbox: true, webSecurity: true,
      webviewTag: false, devTools: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== APP_URL) event.preventDefault(); });
  window.webContents.on('will-redirect', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  ipcMain.handle(IPC.status, event => {
    requireTrustedSender(event, window.webContents);
    return { version: app.getVersion(), platform: process.platform, decimals: 18,
      dataDirectory, signingEnabled: true, extensionExecutionEnabled: false,
      telemetry: false, autoUpdate: false, extension: lastExtension };
  });
  ipcMain.handle(IPC.inspectExtension, async event => {
    requireTrustedSender(event, window.webContents);
    if (extensionBusy) throw new Error('已有扩展检查正在进行。');
    extensionBusy = true;
    try {
      const choice = await dialog.showOpenDialog(window, {
        title: '选择 superfast 扩展的本地构建产物', properties: ['openDirectory'],
      });
      if (choice.canceled) return null;
      const result = await inspectExtension(choice.filePaths[0]);
      const { files, ...summary } = result;
      lastExtension = summary;
      return summary;
    } finally { extensionBusy = false; }
  });
  ipcMain.handle(IPC.inspectNetwork, async (event, input) => {
    requireTrustedSender(event, window.webContents);
    if (networkBusy) throw new Error('已有网络检查正在进行。');
    networkBusy = true;
    try { return await inspectNetwork(input); }
    finally { networkBusy = false; }
  });
  const walletMethods = {
    status: 'getStatus', create: 'createWallet', confirmCreate: 'confirmCreate',
    cancelCreate: 'cancelCreate', import: 'importWallet', unlock: 'unlock', lock: 'lock',
    changePassword: 'changePassword', backup: 'exportBackup', selectAccount: 'selectAccount',
    setNetwork: 'setNetwork', prepareTransfer: 'prepareTransfer', confirmTransfer: 'confirmTransfer',
    cancelTransfer: 'cancelTransfer',
  };
  for (const [channel, method] of Object.entries(walletMethods)) {
    ipcMain.handle('superfast:wallet:' + channel, async (event, input) => {
      requireTrustedSender(event, window.webContents);
      const result = await walletService[method](input);
      requireTrustedSender(event, window.webContents);
      return result;
    });
  }
  const notifyLock = () => {
    walletService.lock();
    if (window && !window.isDestroyed()) window.webContents.send('superfast:wallet:locked');
  };
  window.on('blur', notifyLock);
  window.on('closed', () => walletService.lock());
  const idleTimer = setInterval(() => {
    if (walletService.enforceIdleLock() && window && !window.isDestroyed()) {
      window.webContents.send('superfast:wallet:locked');
    }
  }, 1000);
  idleTimer.unref();
  await window.loadURL(APP_URL);
  window.show();
}
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => walletService?.lock());
main().catch(error => {
  // Startup failure never falls back to another data location.
  console.error('superfast Wallet startup:', error.message);
  app.exit(1);
});

