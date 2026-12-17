// Public synthetic cross-language vectors. No keys, RPC, signatures or funding.
// Run from superfast-core; uses the adjacent wallet's installed local libraries.
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wallet = resolve(core, '../superfast-wallet');
const requireWallet = createRequire(resolve(wallet, 'package.json'));
const bs58Module = await import(pathToFileURL(requireWallet.resolve('bs58')).href);
const bs58 = bs58Module.default?.default ?? bs58Module.default;
const { keccak_256 } = await import(pathToFileURL(requireWallet.resolve('@noble/hashes/sha3.js')).href);
const { airdropLeaf, verifyAirdropProof } = await import(pathToFileURL(resolve(wallet, 'src/utils/airdrop.js')).href);
const { parseAirdropClaimPayload } = await import(pathToFileURL(resolve(wallet, 'src/utils/airdropRequest.js')).href);
const { nativeToEVMAddress, evmCreateAddress, abiHex, abiBytes } = await import(pathToFileURL(resolve(wallet, 'src/utils/evmAbi.js')).href);
const { concatBytes } = await import(pathToFileURL(resolve(wallet, 'src/utils/byteEncoding.js')).href);
const utf8 = (text) => new TextEncoder().encode(text);
const hashPair = (a, b) => abiHex(keccak_256(concatBytes((a < b ? [a, b] : [b, a]).map(abiBytes))));

if (process.argv[2]) {
  const manifest = JSON.parse(await readFile(process.argv[2], 'utf8'));
  for (const [index, allocation] of manifest.allocations.entries()) {
    const qr = parseAirdropClaimPayload(JSON.stringify(manifest.claimPayloads[index]));
    const leaf = airdropLeaf({ chainId: manifest.chain_id, contract: manifest.contract, campaign: manifest.campaign,
      index: allocation.index, recipient: nativeToEVMAddress(allocation.owner), amountWei: BigInt(allocation.amountLamports) * 1000000000n, expiry: manifest.expiry });
    if (!verifyAirdropProof(leaf, allocation.proof, manifest.merkle_root) || qr.index !== allocation.index || qr.amountLamports !== allocation.amountLamports) throw new Error('Go manifest/wallet proof or QR mismatch');
  }
  console.log(`Wallet verified ${manifest.allocations.length} Go manifest proofs and scanner payloads`);
} else {
  const publicKey = (seed) => bs58.encode(Uint8Array.from({ length: 32 }, (_, index) => (seed + index) & 255));
  const nativeChainID = 'superfast-airdrop-tool-offline-v1';
  const program = publicKey(170), state = publicKey(171), owners = [publicKey(183), publicKey(184), publicKey(185)];
  const factory = evmCreateAddress(nativeToEVMAddress(owners[0]), 0n), contract = evmCreateAddress(factory, 1n);
  const chainId = abiHex(keccak_256(concatBytes([utf8('superfast.evm.chain.v1\0'), utf8(nativeChainID), bs58.decode(program), bs58.decode(state)])));
  const request = { native_chain_id: nativeChainID, program, state, expected_contract: contract, campaign: `0x${'ab'.repeat(32)}`, expiry: '1800000100' };
  const cases = [];
  for (const count of [1, 3]) {
    const inputs = owners.slice(0, count).map((owner, index) => ({ owner: index % 2 ? owner : `T${owner}`, amountLamports: String((index + 1) * 10) }));
    const leaves = inputs.map((input, index) => airdropLeaf({ chainId, contract, campaign: request.campaign, index: String(index), recipient: nativeToEVMAddress(input.owner), amountWei: BigInt(input.amountLamports) * 1000000000n, expiry: request.expiry }));
    const layers = [leaves];
    while (layers.at(-1).length > 1) { const current = layers.at(-1), next = []; for (let i = 0; i < current.length; i += 2) next.push(i + 1 < current.length ? hashPair(current[i], current[i + 1]) : current[i]); layers.push(next); }
    const root = layers.at(-1)[0];
    const allocations = inputs.map((input, index) => {
      const proof = []; let position = index;
      for (const layer of layers.slice(0, -1)) { if ((position ^ 1) < layer.length) proof.push(layer[position ^ 1]); position = Math.floor(position / 2); }
      if (!verifyAirdropProof(leaves[index], proof, root)) throw new Error('wallet proof verification failed');
      const allocation = { index: String(index), owner: `T${owners[index]}`, amountLamports: input.amountLamports, proof };
      parseAirdropClaimPayload(JSON.stringify({ type: 'superfast_airdrop_claim', version: 1, program, state, contract, ...allocation }));
      return allocation;
    });
    cases.push({ name: count === 1 ? 'single' : 'three', request, inputs, expected: { factory, chain_id: chainId, merkle_root: root, leaves, allocations } });
  }
  const destination = resolve(core, 'contracts/airdrop/testdata/wallet-merkle-vectors.json');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify({ schema: 'superfast.wallet.airdrop.cross-language-vectors.v1', cases }, null, 2)}\n`, 'utf8');
  console.log(`Wrote actual wallet.airdropLeaf + verifyAirdropProof vectors: ${destination}`);
}
