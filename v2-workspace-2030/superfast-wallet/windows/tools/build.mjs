import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');
const files = ['main.mjs', 'preload.cjs', 'policy.mjs', 'rpc.mjs', 'extension.mjs', 'WalletService.mjs', 'ui/index.html', 'ui/app.js', 'ui/wallet.js', 'ui/style.css'];
await fs.mkdir(output, { recursive: true });
const evidence = [];
for (const file of files) {
  const data = await fs.readFile(path.join(root, 'src', file));
  const target = path.join(output, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
  evidence.push({ path: file, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length });
}
const packageJson = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
await fs.writeFile(path.join(output, 'build-manifest.json'), JSON.stringify({ version: packageJson.version, files: evidence, extensionBundled: false, signingEnabled: true }, null, 2) + '\n');
console.log('Built ' + files.length + ' runtime files. No extension, keys, data or remote assets bundled.');

