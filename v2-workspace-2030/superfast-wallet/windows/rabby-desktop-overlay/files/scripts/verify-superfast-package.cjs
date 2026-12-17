const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const output = path.join(root, `release/superfast-${pkg.version}/win-unpacked`);
const archive = path.join(output, 'resources/app.asar');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const packaged = JSON.parse(asar.extractFile(archive, 'package.json'));
assert.equal(packaged.version, pkg.version);
assert.equal(packaged.name, pkg.name);
for (const relative of ['dist/main/main.js', 'dist/main/preload.js']) {
  assert.equal(sha(asar.extractFile(archive, path.normalize(relative))), sha(fs.readFileSync(path.join(root, 'release/app', relative))));
}
const extension = path.join(output, 'resources/assets/chrome_exts/rabby');
const receipt = JSON.parse(fs.readFileSync(path.join(extension, 'superfast-source.json')));
for (const [relative, digest] of Object.entries(receipt.files)) assert.equal(sha(fs.readFileSync(path.join(extension, relative))), digest);
const manifest = JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json')));
assert.equal(manifest.name, 'superfast Wallet Desktop');
assert.equal(manifest.background.page, 'background.html');
assert.equal(manifest.key, undefined); assert.equal(manifest.update_url, undefined);
assert(fs.existsSync(path.join(extension, 'RabbyX-LICENSE.txt')));
assert(fs.existsSync(path.join(output, 'resources/licenses/RabbyDesktop-LICENSE.txt')));
for (const file of asar.listPackage(archive)) {
  assert(!/(?:^|[/\\])(?:fixture-input\.json|\.env|wallet\.vault\.json|keyring-test|superfast-runtime-[^/\\]+)(?:[/\\]|$)/i.test(file));
}
assert(!fs.existsSync(path.join(output, 'data')));
assert(!fs.existsSync(path.join(output, 'resources/assets/fonts/SF-Pro-Text-Regular.otf')));
const report = { result: 'PASS', version: pkg.version, directory: output, executableSha256: sha(fs.readFileSync(path.join(output, 'superfast Wallet.exe'))),
  asarSha256: sha(fs.readFileSync(archive)), sourceMainAndPreloadMatch: true, verifiedExtensionFiles: Object.keys(receipt.files).length,
  extensionCommit: receipt.commit, licensesPresent: true, userDataIncluded: false, installerTested: false, guiInteractionTested: false };
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/superfast-package-verification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
