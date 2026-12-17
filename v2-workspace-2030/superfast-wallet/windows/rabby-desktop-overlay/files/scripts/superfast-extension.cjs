// Local source handoff only. Never downloads a Rabby release artifact.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const sourceRoot = path.resolve(root, '../rabbyx-extension');
const source = path.join(sourceRoot, 'dist-superfast');
const destination = path.join(root, 'assets/chrome_exts/rabby');
const expected = '2b3f0f0ac5ddb2138966f41e52c337f61d6d08de';
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: sourceRoot, encoding: 'utf8' }).trim();
if (head !== expected) throw new Error('Unexpected RabbyX source baseline');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
let name = manifest.name;
if (/^__MSG_/.test(name)) {
  const locale = JSON.parse(fs.readFileSync(path.join(source, '_locales', manifest.default_locale, 'messages.json')));
  name = locale[name.slice(6, -2)].message;
}
if (!/^superfast\b/i.test(name) || manifest.manifest_version !== 2 || manifest.background?.page !== 'background.html' || manifest.key || manifest.update_url) {
  throw new Error('Expected the branded source-built MV2 desktop extension without an official identity');
}
for (const file of ['background.html', 'background.js', 'blank.html', 'index.html']) {
  if (!fs.statSync(path.join(source, file)).isFile()) throw new Error(`Missing compatible desktop file: ${file}`);
}
const marker = path.join(destination, 'superfast-source.json');
if (fs.existsSync(destination) && fs.readdirSync(destination).length && !fs.existsSync(marker)) {
  throw new Error('Refusing to overwrite an unrecognized extension directory');
}
if (fs.existsSync(marker)) {
  const previous = JSON.parse(fs.readFileSync(marker, 'utf8'));
  if (previous.commit !== expected || !previous.files) throw new Error('Unrecognized staged source receipt');
  for (const relative of Object.keys(previous.files)) {
    const target = path.resolve(destination, relative);
    if (!target.startsWith(destination + path.sep)) throw new Error('Invalid staged file path');
    if (fs.existsSync(target)) {
      if (!fs.lstatSync(target).isFile() || fs.lstatSync(target).isSymbolicLink()) throw new Error('Staged file changed type');
      fs.unlinkSync(target);
    }
  }
}
const hashes = {};
function copy(directory, relative = '') {
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    if (item.isSymbolicLink()) throw new Error('Linked extension artifacts are not accepted');
    const rel = path.join(relative, item.name);
    const target = path.join(destination, rel);
    if (item.isDirectory()) { fs.mkdirSync(target, { recursive: true }); copy(path.join(directory, item.name), rel); }
    else {
      const bytes = fs.readFileSync(path.join(directory, item.name));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
      hashes[rel.replaceAll('\\', '/')] = crypto.createHash('sha256').update(bytes).digest('hex');
    }
  }
}
copy(source);
fs.writeFileSync(marker, JSON.stringify({ repository: 'https://github.com/RabbyHub/RabbyX', commit: head, files: hashes }, null, 2) + '\n');
fs.copyFileSync(path.join(sourceRoot, 'LICENSE'), path.join(destination, 'RabbyX-LICENSE.txt'));
console.log(`Staged ${Object.keys(hashes).length} locally built RabbyX files from ${head}`);
