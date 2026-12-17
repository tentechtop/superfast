import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let count = 0;
async function walk(relative) {
  for (const entry of await fs.readdir(path.join(root, relative), { withFileTypes: true })) {
    const file = path.join(relative, entry.name);
    if (entry.isDirectory()) { await walk(file); continue; }
    if (!/\.(?:mjs|cjs|js)$/.test(entry.name)) continue;
    const result = spawnSync(process.execPath, ['--check', path.join(root, file)], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(file + '\n' + result.stderr);
    count++;
  }
}
for (const directory of ['src', 'tools', 'tests']) await walk(directory);
JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
JSON.parse(await fs.readFile(path.join(root, 'UPSTREAM.json'), 'utf8'));
console.log('Syntax and metadata checks passed: ' + count + ' JavaScript files.');

