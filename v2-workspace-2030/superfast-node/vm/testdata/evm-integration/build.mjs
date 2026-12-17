// Rebuild explicitly; normal Go tests use the checked-in offline artifacts.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
if (solc.version() !== '0.8.37+commit.f401782d.Emscripten.clang') throw new Error('Unexpected compiler version; run npm ci');
if (JSON.parse(readFileSync('node_modules/@openzeppelin/contracts/package.json', 'utf8')).version !== '5.4.0') throw new Error('Unexpected OpenZeppelin version; run npm ci');
const files = ['Standards.sol', 'DeFi.sol'];
const sha256 = data => createHash('sha256').update(data).digest('hex');
const sourceHashes = {};
const sources = Object.fromEntries(files.map(file => {
  const content = readFileSync(file, 'utf8');
  sourceHashes[file] = sha256(content);
  return [file, { content }];
}));
const input = { language: 'Solidity', sources, settings: {
  evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 }, viaIR: true,
  outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
} };
const output = JSON.parse(solc.compile(JSON.stringify(input), { import(path) {
  if (!path.startsWith('@openzeppelin/contracts/') || path.includes('..')) throw new Error(`Unexpected import ${path}`);
  const content = readFileSync(`node_modules/${path}`, 'utf8');
  sourceHashes[path] = sha256(content);
  return { contents: content };
} }));
const failures = output.errors?.filter(item => item.severity === 'error') ?? [];
if (failures.length) throw new Error(failures.map(item => item.formattedMessage).join('\n'));
const contracts = {};
for (const file of files) for (const [name, artifact] of Object.entries(output.contracts[file])) {
  if (artifact.evm.bytecode.object) contracts[name] = artifact;
}
writeFileSync('artifacts.json', JSON.stringify({ compiler: solc.version(), evmVersion: 'cancun', viaIR: true,
  openzeppelin: '5.4.0', lockSha256: sha256(readFileSync('package-lock.json')),
  sourceHashes: Object.fromEntries(Object.entries(sourceHashes).sort()), contracts }, null, 2) + '\n');
console.log(`Built ${Object.keys(contracts).length} offline integration artifacts`);
