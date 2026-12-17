// Deterministic product identity changes. No changes to keys or signing algorithms.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const extension = path.resolve(root, '../../extension');
const file = relative => path.join(root, relative);
const edit = (relative, transform) => fs.writeFileSync(file(relative), transform(fs.readFileSync(file(relative), 'utf8')));
fs.writeFileSync(file('src/utils/ga4.ts'), `// Upstream analytics are disabled for the superfast fork.\nexport const ga4 = {\n  fireEvent: async (..._args: any[]) => undefined,\n  firePageViewEvent: async (..._args: any[]) => undefined,\n  fireErrorEvent: async (..._args: any[]) => undefined,\n};\n`);
fs.writeFileSync(file('src/utils/matomo-request.ts'), `// No upstream telemetry identity or network request.\nexport const matomoRequestEvent = async (..._args: any[]) => undefined;\n`);
fs.writeFileSync(file('src/stats.ts'), `// Preserve callers without constructing an upstream analytics client.\nexport default { report: async (..._args: any[]) => undefined };\n`);
for (const relative of ['src/background/index.ts', 'src/ui/app.tsx']) {
  edit(relative, text => text.replace(/Sentry\.init\(\{[\s\S]*?\n\}\);/, '// superfast: no upstream Sentry client is initialized.'));
}
edit('src/ui/app.tsx', text => text.replace('https://rabby.io/assets/images/logo-128.png', 'images/icon-128.png').replace("name.content = 'Rabby'", "name.content = 'superfast Wallet'"));
edit('src/background/service/uninstalled.ts', text => text.replace(/  setUninstalled = \(\) => \{[\s\S]*?\n  \};/, "  setUninstalled = () => {\n    // Do not send wallet-use metadata to upstream on uninstall.\n  };"));
const manifestPath = 'src/manifest/chrome-mv2/manifest.json';
const manifest = JSON.parse(fs.readFileSync(file(manifestPath), 'utf8'));
Object.assign(manifest, { name: 'superfast Wallet Desktop', short_name: 'superfast', version: '0.3.0', description: 'superfast Cosmos EVM wallet, powered by the RabbyX codebase', author: 'superfast' });
manifest.browser_action.default_title = 'superfast Wallet';
manifest.content_security_policy = "script-src 'self' 'wasm-eval'; object-src 'self'";
delete manifest.update_url; delete manifest.key;
fs.writeFileSync(file(manifestPath), JSON.stringify(manifest, null, 2) + '\n');
function brand(value) {
  if (typeof value === 'string') return value.replace(/\bRabby(?: Wallet)?\b/g, 'superfast Wallet');
  if (Array.isArray(value)) return value.map(brand);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, data]) => [key, brand(data)]));
  return value;
}
for (const locale of fs.readdirSync(file('_raw/_locales'))) {
  const name = `_raw/_locales/${locale}/messages.json`;
  if (fs.existsSync(file(name))) fs.writeFileSync(file(name), JSON.stringify(brand(JSON.parse(fs.readFileSync(file(name), 'utf8'))), null, 2) + '\n');
}
const svg = fs.readFileSync(path.join(extension, '_raw/images/superfast.svg'));
fs.writeFileSync(file('_raw/images/superfast.svg'), svg);
for (const relative of ['_raw/images/logo-rabby.svg', '_raw/images/rabby-site-logo.svg', 'src/ui/assets/rabby.svg', 'src/ui/assets/rabby-logo-circle.svg', 'src/ui/assets/unlock-logo.svg', 'src/ui/assets/logo.svg', 'src/ui/assets/logo-rabby-large.svg', 'src/ui/assets/rabby-white.svg', 'src/ui/assets/rabby-white-large.svg', 'src/ui/assets/success-logo.svg']) {
  if (fs.existsSync(file(relative))) fs.writeFileSync(file(relative), svg);
}
for (const name of fs.readdirSync(file('_raw/images'))) {
  if (/^icon(?:-lock)?-\d+\.png$/.test(name) && fs.existsSync(path.join(extension, '_raw/images', name))) fs.copyFileSync(path.join(extension, '_raw/images', name), file('_raw/images/' + name));
}
for (const name of fs.readdirSync(file('_raw')).filter(name => name.endsWith('.html'))) edit('_raw/' + name, text => text.replace(/<title>[^<]*Rabby[^<]*<\/title>/g, '<title>superfast Wallet</title>'));
console.log('Applied superfast product identity and disabled analytics.');
