import { BrowserWindow } from 'electron';
import { getBrowserWindowOpts, preloadPath } from '../utils/app';
import { handleIpcMainInvoke } from '../utils/ipcMainEvents';
import { getRabbyExtId } from '../utils/stream-helpers';
import { rabbyxQuery } from '../streams/rabbyIpcQuery/_base';

let flowWindow: BrowserWindow | undefined;
handleIpcMainInvoke('superfast:open-account-flow', async (_, action) => {
  if (!['create', 'import'].includes(action)) throw new Error('Unsupported account action');
  if (flowWindow && !flowWindow.isDestroyed()) { flowWindow.focus(); return; }
  const booted = await rabbyxQuery('walletController.isBooted', []);
  if (booted && !await rabbyxQuery('walletController.isUnlocked', [])) {
    throw new Error('Unlock your wallet before adding an account');
  }
  const route = action === 'create'
    ? (booted ? '/mnemonics/create' : '/new-user/guide')
    : (booted ? '/import/mnemonics' : '/new-user/import-list');
  const extensionId = await getRabbyExtId();
  const url = `chrome-extension://${extensionId}/index.html#${route}`;
  const win = new BrowserWindow(getBrowserWindowOpts({
    title: 'superfast Wallet', width: 1100, height: 760, frame: true,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false },
  }));
  flowWindow = win;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(`chrome-extension://${extensionId}/`)) event.preventDefault();
  });
  win.on('closed', () => { if (flowWindow === win) flowWindow = undefined; });
  await win.loadURL(url);
});
