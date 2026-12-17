'use strict';
// Inventory the installed, lockfile-resolved packages without running package scripts.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const project = path.resolve(__dirname, '..');
const repo = path.join(project, 'rabby-mobile');
const output = path.join(repo, 'apps/mobile/android/app/src/main/assets/licenses');
const visited = new Set();
const records = [];
const sections = [];
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const inside = candidate => candidate === repo || candidate.startsWith(repo + path.sep);
function inspectPackage(directory) {
  const real = fs.realpathSync(directory);
  if (!inside(real) || visited.has(real)) return;
  visited.add(real);
  const manifestPath = path.join(real, 'package.json');
  if (!fs.existsSync(manifestPath)) return;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.name || !manifest.version) return;
  const licenses = [];
  for (const entry of fs.readdirSync(real, { withFileTypes: true })) {
    if (!entry.isFile() || !/^(?:licen[cs]e|copying|notice)(?:[._-].*)?$/i.test(entry.name)) continue;
    const file = path.join(real, entry.name);
    if (fs.statSync(file).size > 1024 * 1024) throw new Error('Unexpectedly large dependency license: ' + manifest.name);
    const bytes = fs.readFileSync(file);
    licenses.push({ file: entry.name, sha256: sha256(bytes) });
    sections.push(`\n===== ${manifest.name}@${manifest.version} / ${entry.name} =====\n${bytes.toString('utf8')}\n`);
  }
  records.push({
    name: manifest.name, version: manifest.version,
    path: path.relative(repo, real).replaceAll(path.sep, '/'),
    declaredLicense: manifest.license || manifest.licenses || null,
    licenseFiles: licenses,
  });
  inspectModules(path.join(real, 'node_modules'));
}
function inspectModules(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const candidate = path.join(directory, entry.name);
    if (entry.name.startsWith('@')) {
      for (const child of fs.readdirSync(candidate)) inspectPackage(path.join(candidate, child));
    } else if (entry.isDirectory() || entry.isSymbolicLink()) inspectPackage(candidate);
  }
}
inspectModules(path.join(repo, 'node_modules'));
for (const group of ['apps', 'packages']) {
  for (const entry of fs.readdirSync(path.join(repo, group), { withFileTypes: true })) {
    if (entry.isDirectory()) inspectPackage(path.join(repo, group, entry.name));
  }
}
records.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version) || a.path.localeCompare(b.path));
if (records.length < 100) throw new Error('Installed dependency inventory is incomplete. Install the locked workspace first.');
const inventory = {
  schemaVersion: 1,
  scope: 'Installed monorepo packages, including build and test dependencies; broader than the runtime bundle.',
  lockfileSha256: sha256(fs.readFileSync(path.join(repo, 'yarn.lock'))),
  packageCount: records.length,
  missingRootLicenseFileCount: records.filter(record => record.licenseFiles.length === 0).length,
  packages: records,
};
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'rabby-dependencies.json'), JSON.stringify(inventory, null, 2) + '\n');
fs.writeFileSync(path.join(output, 'rabby-dependency-notices.txt'),
  'superfast Wallet / Rabby Mobile derivative\n' +
  'Upstream whole-app permission is based on the user-reported Rabby Mobile authorization.\n' +
  'The upstream app does not declare a general root license. Individual dependency licenses below keep their own scope.\n' +
  'This inventory records package declarations and installed root LICENSE/COPYING/NOTICE files; it is not a complete legal audit.\n' +
  sections.join(''));
fs.copyFileSync(path.join(project, 'UPSTREAM.json'), path.join(output, 'rabby-upstream.json'));
console.log(JSON.stringify({ packageCount: records.length, licenseFiles: sections.length, missingRootLicenseFiles: inventory.missingRootLicenseFileCount, lockfileSha256: inventory.lockfileSha256 }));
