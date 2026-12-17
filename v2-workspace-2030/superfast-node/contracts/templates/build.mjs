import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const directory = dirname(fileURLToPath(import.meta.url));
const repository = resolve(directory, '../..');
const compiled = spawnSync(process.execPath, [resolve(repository, 'tools/compile_solidity.mjs'), resolve(directory, 'SuperfastTemplates.sol'), resolve(directory, 'artifacts.json'), '--via-ir'], { stdio: 'inherit', shell: false });
if (compiled.error || compiled.status !== 0) throw compiled.error ?? new Error('Solidity compiler failed');
const artifacts = JSON.parse(readFileSync(resolve(directory, 'artifacts.json'), 'utf8'));
const definitions = [
  ['factory', 'SuperfastFactory', 'infrastructure', 'zero'],
  ['token', 'SuperfastToken', 'token', 'zero'],
  ['nft', 'SuperfastNFT', 'token', 'zero'],
  ['fundraiser', 'SuperfastFundraiser', 'fundraiser', 'zero'],
  ['stablecoin', 'SuperfastStablecoin', 'stablecoin', 'zero'],
  ['rwa_share', 'SuperfastRWAShare', 'rwa', 'zero'],
  ['rwa_nft', 'SuperfastRWANFT', 'rwa', 'zero'],
  ['reward', 'SuperfastRewardToken', 'reward', 'zero'],
  ['market', 'SuperfastMarket', 'market', 'zero'],
  ['native_airdrop', 'SuperfastNativeAirdrop', 'native_distribution', 'exact_budget'],
  ['native_vesting', 'SuperfastNativeVesting', 'native_distribution', 'allocation'],
];
const templates = definitions.map(([id, contract, family, valueRequirement]) => {
  const artifact = artifacts.contracts[contract];
  const bytecode = Buffer.from(artifact.evm.bytecode.object, 'hex');
  if (bytecode.length === 0 || bytecode.length > 49152) throw new Error(`Invalid creation code: ${contract}`);
  return {
    id, version: 1, family, contract,
    kind: `0x${Buffer.from(id, 'utf8').toString('hex').padEnd(64, '0')}`,
    value_requirement: valueRequirement,
    constraints: { ...(id === 'nft' || id === 'rwa_nft' ? { name_max_utf8_bytes: 31 } : ['token', 'rwa_share', 'stablecoin', 'reward', 'fundraiser'].includes(id) ? { name_max_utf8_bytes: 96 } : {}), ...(['token', 'nft', 'rwa_share', 'rwa_nft', 'stablecoin', 'reward'].includes(id) ? { symbol_max_utf8_bytes: 16 } : {}) },
    constructor: artifact.abi.find(item => item.type === 'constructor')?.inputs ?? [],
    abi: artifact.abi,
    creation_bytecode: `0x${artifact.evm.bytecode.object}`,
    creation_sha256: createHash('sha256').update(bytecode).digest('hex'),
    runtime_bytecode: `0x${artifact.evm.deployedBytecode.object}`,
    immutable_references: Object.values(artifact.evm.deployedBytecode.immutableReferences ?? {}).flat().sort((left, right) => left.start - right.start),
    deployed_size_bytes: artifact.evm.deployedBytecode.object.length / 2,
  };
});
const manifest = {
  schema: 'superfast.evm.templates.v1', compiler: artifacts.compiler, evm_version: artifacts.evmVersion,
  source_sha256: createHash('sha256').update(readFileSync(resolve(directory, 'SuperfastTemplates.sol'))).digest('hex'),
  optimizer: { enabled: true, runs: 200 }, via_ir: artifacts.viaIR, native_wei_per_lamport: '1000000000',
  factory_deploy_method: 'deployTemplate(bytes32,bytes)',
  factory_owner: 'immutable initial native-mapped realm deployer; only this address may create factory children',
  airdrop_deploy_method: 'deployTemplateAt(bytes32,bytes,address)',
  expected_child_address: 'CREATE(factory, deploymentCount()+1); expected mismatch atomically reverts creation and value',
  receipt: { native_create_address_bytes: 20, factory_deploy_abi_address_bytes: 32, enumeration: 'deploymentAt(uint256)' },
  airdrop_leaf: 'keccak256(bytes.concat(keccak256(abi.encode(keccak256("superfast.native.airdrop.leaf.v1"),block.chainid,address(this),campaignId,index,recipient,amount,expiry))))',
  airdrop_nodes: 'sorted keccak256(left || right); bytes32 comparison, no odd-leaf duplication requirement',
  vesting: 'zero until start+cliff, then allocation*(timestamp-start-cliff)/duration, capped at allocation',
  reward_authorization: 'on-chain native-mapped grant authority; claim UTC day and action 1 signin / 2 video; old Ed25519 voucher format unsupported',
  templates,
};
writeFileSync(resolve(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${templates.length} EVM template registry entries`);
