import path from 'node:path';
import fs from 'node:fs';

export const APP_ORIGIN = 'superfast-wallet://app';
export const APP_URL = APP_ORIGIN + '/index.html';
export const IPC = Object.freeze({
  status: 'superfast:status',
  inspectExtension: 'superfast:inspect-extension',
  inspectNetwork: 'superfast:inspect-network',
});

export function requireTrustedSender(event, webContents) {
  if (!webContents || webContents.isDestroyed() ||
      event.sender !== webContents ||
      event.senderFrame !== webContents.mainFrame ||
      event.senderFrame?.url !== APP_URL) {
    throw new Error('未授权的窗口请求。');
  }
}

export function rendererPath(requestUrl, root) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  const allowed = new Set(['/index.html', '/app.js', '/wallet.js', '/style.css']);
  if (url.origin !== 'null' && url.origin !== APP_ORIGIN) return null;
  if (url.protocol !== 'superfast-wallet:' || url.hostname !== 'app' ||
      url.username || url.password || url.port || url.search ||
      !allowed.has(url.pathname)) return null;
  return path.join(root, url.pathname.slice(1));
}

export function prepareDataDirectorySync(directory) {
  if (!path.isAbsolute(directory)) throw new Error('数据目录必须是绝对路径。');
  fs.mkdirSync(directory, { recursive: true });
  const stat = fs.lstatSync(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Error('数据目录不能是链接。');
  }
  const markerPath = path.join(directory, 'superfast-wallet-host.json');
  const entries = fs.readdirSync(directory);
  if (!entries.length) {
    fs.writeFileSync(markerPath, JSON.stringify({ owner: 'superfast-wallet-windows', version: 1 }), { flag: 'wx' });
  } else {
    let marker;
    try { marker = JSON.parse(fs.readFileSync(markerPath, 'utf8')); }
    catch { throw new Error('所选目录已有数据且不属于此宿主，请选择新的空目录。'); }
    if (marker.owner !== 'superfast-wallet-windows' || marker.version !== 1) {
      throw new Error('数据目录身份不匹配。');
    }
  }
  return fs.realpathSync(directory);
}

export async function prepareDataDirectory(directory) {
  return prepareDataDirectorySync(directory);
}

