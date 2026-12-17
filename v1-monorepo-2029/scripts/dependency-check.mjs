import { createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
const rootManifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
for (const [name, version] of Object.entries(rootManifest.overrides ?? {})) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version))
    throw new Error(`Unpinned dependency override: ${name}`);
  const records = Object.entries(lock.packages).filter(([path]) =>
    path.endsWith(`node_modules/${name}`),
  );
  if (records.length === 0 || records.some(([, record]) => record.version !== version))
    throw new Error(`Dependency override not fully applied: ${name} ${version}`);
}
for (const project of [
  '',
  'superfast-wallet/',
  'superfast-admin/',
  'packages/node-client/',
  'packages/wallet-ui/',
]) {
  const manifest = JSON.parse(readFileSync(resolve(root, `${project}package.json`), 'utf8'));
  for (const version of Object.values({ ...manifest.dependencies, ...manifest.devDependencies })) {
    if (!/^\d+\.\d+\.\d+$/.test(version))
      throw new Error(`Unpinned direct dependency in ${project || 'root'}`);
  }
}
const accepted = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-3-Clause',
  'BSD-2-Clause',
  'ISC',
  'BlueOak-1.0.0',
  'Python-2.0',
  'CC-BY-4.0',
  '0BSD',
  '(MIT OR Apache-2.0)',
  '(MIT OR CC0-1.0)',
]);
const inventory = [];
for (const [path, record] of Object.entries(lock.packages)) {
  if (!path.includes('node_modules/') || record.link) continue;
  if (!record.integrity || !record.resolved?.startsWith('https://registry.npmjs.org/'))
    throw new Error(`Unverified dependency source: ${path}`);
  const installedPath = resolve(root, path, 'package.json');
  const platformExcluded = record.optional && record.os && !record.os.includes(process.platform);
  if (!existsSync(installedPath) && !platformExcluded)
    throw new Error(`Missing installed dependency: ${path}`);
  const manifest = existsSync(installedPath)
    ? JSON.parse(readFileSync(installedPath, 'utf8'))
    : {
        name: path.split('node_modules/').at(-1),
        version: record.version,
        license: record.license,
      };
  if (manifest.version !== record.version)
    throw new Error(`Installed/locked version mismatch: ${path}`);
  let license = manifest.license;
  if (manifest.name === 'rechoir' && manifest.version === '0.6.2' && !license) {
    const text = readFileSync(resolve(root, path, 'LICENSE'));
    const hash = createHash('sha256').update(text).digest('hex');
    if (hash !== '55d982a7adf646503ff21d0de490091d6d74a9f3447ba6959bf4fbd9ee7385ae')
      throw new Error('rechoir license evidence changed');
    license = 'MIT';
  }
  if (!accepted.has(license)) throw new Error(`License needs review: ${manifest.name} ${license}`);
  inventory.push({
    name: manifest.name,
    version: manifest.version,
    license,
    path,
    integrity: record.integrity,
    installed: !platformExcluded,
  });
}
mkdirSync(resolve(root, '.build'), { recursive: true });
writeFileSync(
  resolve(root, '.build/npm-dependencies.json'),
  JSON.stringify(inventory, null, 2) + '\n',
);
console.log(
  `Locked dependency and license metadata checked: ${inventory.length}; native transitive notices require release review.`,
);
