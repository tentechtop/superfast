// Explicit compiler/fork pins make fixtures and developer builds reproducible.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [sourcePath, outputPath] = process.argv.slice(2);
const viaIR = process.argv.slice(4).includes('--via-ir');
if (!sourcePath || !outputPath) throw new Error('Usage: node tools/compile_solidity.mjs source.sol output.json');
const input = {
  language: 'Solidity',
  sources: { 'Contract.sol': { content: readFileSync(sourcePath, 'utf8') } },
  settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 }, ...(viaIR ? { viaIR: true } : {}), outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences'] } } },
};
// No user-supplied value enters the command line. Source travels over stdin.
const windows = process.platform === 'win32';
const result = spawnSync(windows ? (process.env.ComSpec || 'cmd.exe') : 'npx', windows
  ? ['/d', '/s', '/c', 'npx --yes solc@0.8.37 --standard-json']
  : ['--yes', 'solc@0.8.37', '--standard-json'], {
  input: JSON.stringify(input), encoding: 'utf8', shell: false, maxBuffer: 16 * 1024 * 1024,
});
if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr);
const output = JSON.parse(result.stdout.slice(result.stdout.indexOf('{')));
const failures = output.errors?.filter(item => item.severity === 'error') ?? [];
if (failures.length) throw new Error(failures.map(item => item.formattedMessage).join('\n'));
writeFileSync(outputPath, JSON.stringify({ compiler: 'solc 0.8.37', evmVersion: 'cancun', viaIR, contracts: output.contracts['Contract.sol'] }, null, 2) + '\n');
console.log(`Compiled ${Object.keys(output.contracts['Contract.sol']).join(', ')} for Cancun -> ${outputPath}`);
