const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const read = (p) => fs.readFileSync(path.join(dist, p), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.version, '0.1.0');
assert.equal(manifest.action.default_title, 'superfast Wallet');
assert(!manifest.key && !manifest.update_url, 'Upstream extension identity/update source must be absent');
assert.equal(JSON.parse(read('_locales/en/messages.json')).appName.message, 'superfast Wallet');
const provider = read('pageProvider.js');
assert(provider.includes('superfast Wallet') && provider.includes('local.superfast.wallet'));
assert(!provider.includes('name: "Rabby Wallet"') && !provider.includes('rdns: "io.rabby"'));
assert(provider.includes('isSuperfast'));
assert(provider.includes('superfast-page-provider') && provider.includes('superfast-content-script'));
assert(!provider.includes('rabby-page-provider') && !provider.includes('rabby-content-script'));
assert(!provider.includes('superfast.extension.transport.v1'), 'DApp network globals must not be patched');
for (const file of ['background.js', 'ui.js', 'offscreen.js']) {
  assert(read(file).includes('superfast.extension.transport.v1'), `Missing extension HTTP guard: ${file}`);
}
for (const file of ['popup.html', 'index.html', 'notification.html', 'desktop.html']) {
  assert(!read(file).includes('/vendor/matomo.js'), `Unexpected telemetry loader: ${file}`);
}
assert(read('superfast-upstream-license.txt').includes('MIT'));
assert.equal(JSON.parse(read('superfast-source.json')).commit, 'bae583c63ea45ffad1cb5a40ce46e9e17db85218');
for (const file of ['popup.html', 'index.html', 'notification.html', 'background.js', 'ui.js', 'sw.js']) {
  assert(fs.statSync(path.join(dist, file)).size > 0, `Missing ${file}`);
}
const files = fs.readdirSync(dist, {recursive:true}).filter((p) => fs.statSync(path.join(dist, p)).isFile()).sort();
const hashes = Object.fromEntries(files.map((p) => [p.replaceAll('\\', '/'), crypto.createHash('sha256').update(fs.readFileSync(path.join(dist, p))).digest('hex')]));
const report = {version:manifest.version, upstream:'bae583c63ea45ffad1cb5a40ce46e9e17db85218', manifestVersion:3, files:files.length, sha256:hashes};
fs.mkdirSync(path.join(root, 'tmp'), {recursive:true});
fs.writeFileSync(path.join(root, 'tmp/superfast-build-verification.json'), JSON.stringify(report,null,2)+'\n');
console.log(`Verified superfast MV3 preview: ${files.length} files; package metadata/provider identity only (no UI acceptance).`);
