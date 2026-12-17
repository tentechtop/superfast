// Deterministic branding migration for the pinned upstream checkout.
// Internal protocol/type names and license attributions deliberately stay intact.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const write = (p, value) => fs.writeFileSync(path.join(root, p), value);
const json = (p, value) => write(p, JSON.stringify(value, null, 2) + '\n');
for (const file of ['manifest.json', 'manifest.dev.json']) {
  const p = `src/manifest/chrome-mv3/${file}`;
  const data = JSON.parse(read(p));
  delete data.key;
  delete data.update_url;
  data.version = '0.1.0';
  data.version_name = '0.1.0-dev (superfast preview)';
  data.action.default_title = 'superfast Wallet';
  data.author = 'superfast contributors';
  json(p, data);
}
for (const dir of fs.readdirSync(path.join(root, '_raw/_locales'))) {
  const p = `_raw/_locales/${dir}/messages.json`;
  const data = JSON.parse(read(p));
  data.appName.message = 'superfast Wallet';
  data.appDescription.message = 'superfast Cosmos EVM wallet development preview. SFAST uses 18 decimals.';
  json(p, data);
}
// Brand migration, not a translation backfill. Do not touch keys, placeholders,
// protocol names or links to upstream services.
function brand(value) {
  if (typeof value === 'string') return value.replace(/\bRabby\b/g, 'superfast');
  if (Array.isArray(value)) return value.map(brand);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, k === '__skip_translation' ? v : brand(v)])
  );
  return value;
}
for (const dir of fs.readdirSync(path.join(root, '_raw/locales'))) {
  const p = `_raw/locales/${dir}/messages.json`;
  if (fs.existsSync(path.join(root, p))) json(p, brand(JSON.parse(read(p))));
}
for (const file of ['popup', 'notification', 'index', 'desktop']) {
  const p = `src/ui/${file}.html`;
  write(p, read(p).replace(/<title>.*?<\/title>/, '<title>superfast Wallet</title>')
    .replace(/\s*<script src="\/vendor\/matomo.js"><\/script>/g, ''));
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#0e1728"/><path d="M46 18H25L17 31H44L36 46H16" stroke="#4cf5b0" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/></svg>\n';
write('_raw/images/superfast.svg', svg);
for (const p of [
  '_raw/images/logo-rabby.svg', '_raw/images/logo-white.svg',
  'src/ui/assets/logo.svg', 'src/ui/assets/logo-rabby-large.svg',
  'src/ui/assets/unlock-logo.svg', 'src/ui/assets/rabby.svg',
  'src/ui/assets/rabby-logo-circle.svg', 'src/ui/assets/icon-rabby-circle.svg',
  'src/ui/assets/unlock/rabby.svg', 'src/ui/assets/dashboard/rabby.svg',
  'src/ui/assets/new-user-import/logo.svg', 'src/ui/assets/settings/update/logo.svg',
  'src/ui/assets/success-logo.svg', 'src/ui/assets/sign/tx/rabby.svg',
  'src/ui/assets/swap/rabby.svg', 'src/ui/assets/swap/logo.svg',
  'src/ui/assets/sync-to-mobile/rabby-circle.svg',
]) write(p, svg);
const pkg = JSON.parse(read('package.json'));
pkg.scripts['build:superfast'] = 'node tools/build-superfast.cjs';
pkg.scripts['verify:superfast'] = 'node tools/verify-superfast-build.cjs';
json('package.json', pkg);
console.log('superfast branding applied; upstream metadata retained for provenance');
