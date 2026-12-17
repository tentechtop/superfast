// Regenerate public, non-funded test vectors with the desktop wallet's codecs.
// Usage: node generate-direct-vectors.cjs <superfast-admin-directory>
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { writeFileSync } = require('node:fs');

if (!process.argv[2]) throw new Error('Provide the superfast-admin directory.');
const desktopRequire = createRequire(resolve(process.argv[2], 'package.json'));
const { HDNodeWallet, getBytes, hexlify, keccak256, sha256 } = desktopRequire('ethers');
const { toBech32 } = desktopRequire('@cosmjs/encoding');
const { TxBody, AuthInfo, SignDoc, TxRaw } = desktopRequire('cosmjs-types/cosmos/tx/v1beta1/tx.js');
const { PubKey } = desktopRequire('cosmjs-types/cosmos/crypto/secp256k1/keys.js');
const { MsgSend } = desktopRequire('cosmjs-types/cosmos/bank/v1beta1/tx.js');
const { MsgDelegate, MsgUndelegate, MsgCreateValidator } = desktopRequire('cosmjs-types/cosmos/staking/v1beta1/tx.js');
const { MsgWithdrawDelegatorReward, MsgWithdrawValidatorCommission } = desktopRequire('cosmjs-types/cosmos/distribution/v1beta1/tx.js');

// Standard public test mnemonic: never use this key for real assets.
const wallet = HDNodeWallet.fromPhrase('test test test test test test test test test test test junk', '', "m/44'/60'/0'/0/0");
const sender = toBech32('superfast', getBytes(wallet.address));
const validator = toBech32('superfastvaloper', getBytes(wallet.address));
const recipient = toBech32('superfast', getBytes('0x0000000000000000000000000000000000000001'));
const coin = { denom: 'asfast', amount: '1000000000000000001' };
const consensusKey = new Uint8Array(32).fill(1);
const common = { chainId: 'superfast-local-900001', sender: wallet.address, publicKey: wallet.signingKey.compressedPublicKey, sequence: '2', accountNumber: '7', timeoutHeight: '1000', fee: '1000000000000000', gasLimit: '1000000' };
const intents = [
  { kind: 'send', recipient, amount: coin.amount },
  { kind: 'delegate', validator, amount: coin.amount },
  { kind: 'self', validator, amount: coin.amount },
  { kind: 'undelegate', validator, amount: coin.amount },
  { kind: 'rewards', validator },
  { kind: 'commission' },
  { kind: 'validator', moniker: 'Test validator', consensusPublicKey: hexlify(consensusKey), rate: '100000000000000000', maxRate: '200000000000000000', maxChangeRate: '10000000000000000', minSelfDelegation: '1000000000000000000', amount: coin.amount },
];

function authInfo(sequence, gasLimit) {
  return AuthInfo.encode(AuthInfo.fromPartial({
    signerInfos: [{ publicKey: { typeUrl: '/cosmos.evm.crypto.v1.ethsecp256k1.PubKey', value: PubKey.encode({ key: getBytes(common.publicKey) }).finish() }, modeInfo: { single: { mode: 1 } }, sequence: BigInt(sequence) }],
    fee: { amount: [{ denom: 'asfast', amount: common.fee }], gasLimit: BigInt(gasLimit) },
  })).finish();
}

function encodeIntent(intent) {
  let codec, value;
  if (intent.kind === 'send') { codec = MsgSend; value = { fromAddress: sender, toAddress: recipient, amount: [coin] }; }
  if (intent.kind === 'delegate' || intent.kind === 'self') { codec = MsgDelegate; value = { delegatorAddress: sender, validatorAddress: validator, amount: coin }; }
  if (intent.kind === 'undelegate') { codec = MsgUndelegate; value = { delegatorAddress: sender, validatorAddress: validator, amount: coin }; }
  if (intent.kind === 'rewards') { codec = MsgWithdrawDelegatorReward; value = { delegatorAddress: sender, validatorAddress: validator }; }
  if (intent.kind === 'commission') { codec = MsgWithdrawValidatorCommission; value = { validatorAddress: validator }; }
  if (intent.kind === 'validator') {
    codec = MsgCreateValidator;
    value = { description: { moniker: intent.moniker, identity: '', website: '', securityContact: '', details: '' }, commission: { rate: intent.rate, maxRate: intent.maxRate, maxChangeRate: intent.maxChangeRate }, minSelfDelegation: intent.minSelfDelegation, delegatorAddress: sender, validatorAddress: validator, pubkey: { typeUrl: '/cosmos.crypto.ed25519.PubKey', value: PubKey.encode({ key: consensusKey }).finish() }, value: coin };
  }
  const body = TxBody.encode(TxBody.fromPartial({ messages: [{ typeUrl: codec.typeUrl, value: codec.encode(value).finish() }], timeoutHeight: 1000n })).finish();
  const auth = authInfo(common.sequence, common.gasLimit);
  const doc = SignDoc.encode({ bodyBytes: body, authInfoBytes: auth, chainId: common.chainId, accountNumber: BigInt(common.accountNumber) }).finish();
  const digest = keccak256(doc), signed = wallet.signingKey.sign(digest);
  const signature = signed.r + signed.s.slice(2);
  const txRaw = TxRaw.encode({ bodyBytes: body, authInfoBytes: auth, signatures: [getBytes(signature)] }).finish();
  return { body: hexlify(body), authInfo: hexlify(auth), signDoc: hexlify(doc), digest, signature, txRaw: hexlify(txRaw), txHash: sha256(txRaw).slice(2).toUpperCase() };
}

const vectors = intents.map((intent) => ({ intent, expected: encodeIntent(intent) }));
const sequence = '18446744073709551615', accountNumber = '18446744073709551614', gasLimit = '18446744073709551613';
const auth = authInfo(sequence, gasLimit);
const doc = SignDoc.encode({ bodyBytes: getBytes(vectors[0].expected.body), authInfoBytes: auth, chainId: common.chainId, accountNumber: BigInt(accountNumber) }).finish();
const limits = { sequence, accountNumber, gasLimit, authInfo: hexlify(auth), signDoc: hexlify(doc), digest: keccak256(doc) };
const output = resolve(__dirname, '../metamask-mobile/app/util/superfast/__fixtures__/cosmos-direct.json');
writeFileSync(output, JSON.stringify({ common, vectors, limits }, null, 2) + '\n');
console.log(`Wrote public test vectors to ${output}`);
