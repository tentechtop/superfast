import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ALLOWED = new Set(['.js', '.mjs', '.json', '.html', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.woff', '.woff2', '.ttf', '.otf', '.wasm', '.txt', '.ico', '.map', '.mp3']);
// The unminified development extension includes a roughly 52 MB background bundle.
const MAX_FILE = 64 * 1024 * 1024;
const MAX_TOTAL = 300 * 1024 * 1024;
const hash = data => createHash('sha256').update(data).digest('hex');

async function readFileSafe(root, relative) {
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep)) throw new Error('扩展路径越界。');
  let ancestor = root;
  for (const segment of path.relative(root, target).split(path.sep).slice(0, -1)) {
    ancestor = path.join(ancestor, segment);
    const parentStat = await fs.lstat(ancestor);
    if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) throw new Error('扩展目录不能包含链接。');
  }
  const stat = await fs.lstat(target);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_FILE) throw new Error('扩展包含链接、特殊文件或超大文件。');
  return fs.readFile(target);
}

export async function inspectExtension(directory) {
  if (!path.isAbsolute(directory)) throw new Error('请选择本地扩展构建目录。');
  const root = path.resolve(directory);
  const rootStat = await fs.lstat(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('扩展目录不能是链接。');
  // Read the manifest first; never crawl a browser profile or a general directory.
  let manifest;
  try { manifest = JSON.parse((await readFileSafe(root, 'manifest.json')).toString('utf8')); }
  catch { throw new Error('目录中缺少有效的 manifest.json，请选择 extension 的构建产物。'); }
  if (![2, 3].includes(manifest.manifest_version)) throw new Error('仅识别 Manifest V2/V3。');
  if (typeof manifest.version !== 'string' || !/^\d+(?:\.\d+){0,3}$/.test(manifest.version)) throw new Error('扩展版本格式不正确。');
  if (manifest.key || manifest.update_url) throw new Error('本地扩展不得携带上游扩展 key 或自动更新地址。');
  let name = manifest.name;
  if (typeof name !== 'string') throw new Error('扩展缺少名称。');
  if (/^__MSG_[A-Za-z0-9_]+__$/.test(name)) {
    if (typeof manifest.default_locale !== 'string' || !/^[A-Za-z0-9_-]+$/.test(manifest.default_locale)) throw new Error('扩展语言标记不正确。');
    const relative = '_locales/' + manifest.default_locale + '/messages.json';
    const messages = JSON.parse((await readFileSafe(root, relative)).toString('utf8'));
    name = messages[name.slice(6, -2)]?.message;
  }
  if (typeof name !== 'string' || !/superfast/i.test(name) || /rabby/i.test(name)) {
    throw new Error('仅接受具有独立 superfast 名称的本地构建产物。');
  }
  const files = [];
  let totalBytes = 0;
  let entryCount = 0;
  async function walk(relative = '', depth = 0) {
    if (depth > 16) throw new Error('扩展目录层级超过限制。');
    const entries = await fs.readdir(path.join(root, relative), { withFileTypes: true });
    for (const entry of entries) {
      if (++entryCount > 20000) throw new Error('扩展产物超过目录项限制。');
      const file = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink() || entry.name.startsWith('.')) throw new Error('扩展产物不能包含链接或隐藏文件。');
      if (entry.isDirectory()) { await walk(file, depth + 1); continue; }
      if (!entry.isFile() || !ALLOWED.has(path.extname(entry.name).toLowerCase())) throw new Error('扩展产物含不允许的文件类型。');
      const data = await readFileSafe(root, file);
      totalBytes += data.length;
      if (totalBytes > MAX_TOTAL || files.length >= 20000) throw new Error('扩展产物超过大小或文件数限制。');
      files.push({ path: file, size: data.length, sha256: hash(data) });
    }
  }
  await walk();
  files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const digest = hash('superfast-local-extension/v1\n' + files.map(f => f.path + '\0' + f.size + '\0' + f.sha256).join('\n'));
  const reasons = ['本机 SFAST 钱包已独立实现；扩展与本机钱包的逐笔授权桥接尚未实现，宿主不会执行扩展。'];
  if (manifest.manifest_version === 3) reasons.unshift('Electron 未提供此钱包所需的完整 Manifest V3 后台/API 兼容保证。');
  return {
    contract: 'superfast-local-extension/v1', name, version: manifest.version,
    manifestVersion: manifest.manifest_version, digest, totalBytes,
    fileCount: files.length, files, executionAllowed: false, signingAllowed: false,
    compatibility: 'blocked', reasons,
  };
}

