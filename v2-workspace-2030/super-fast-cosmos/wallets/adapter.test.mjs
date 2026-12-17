import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet,getBytes,keccak256} from 'ethers';
import {toBase64} from '@cosmjs/encoding';
import {SignDoc,AuthInfo,TxRaw} from 'cosmjs-types/cosmos/tx/v1beta1/tx.js';
import {networkConfig,keplrChain,ethereumChain,parseSFAST,toCosmos,toEthereum,cosmosMessage,cosmosSignDoc,signedCosmosBytes,ETH_PUBKEY_TYPE,sendEVM} from './adapter.mjs';
const config=networkConfig({chainId:'superfast-testnet-9000',evmRpc:'http://127.0.0.1:8545',rest:'http://127.0.0.1:1317',cometRpc:'http://127.0.0.1:26657'});
test('chain suggestions preserve Cosmos EVM key type, coin 60 and 18 digits',()=>{const k=keplrChain(config);assert.equal(k.bip44.coinType,60);assert.equal(k.stakeCurrency.coinDecimals,18);assert.ok(k.features.includes('eth-secp256k1-cosmos'));assert.equal(ethereumChain(config).chainId,'0x2328');});
test('amounts and addresses never use floating-point conversion',()=>{assert.equal(parseSFAST('123.456789012345678901'),123456789012345678901n);for(const v of ['1e18','0','-1','0.0000000000000000001',1])assert.throws(()=>parseSFAST(v));const wallet=Wallet.createRandom();assert.equal(toEthereum(toCosmos(wallet.address)),wallet.address);});
test('direct sign encoding binds body, fee, sequence, account and chain',()=>{
 const wallet=Wallet.createRandom(),key={pubKey:getBytes(wallet.signingKey.compressedPublicKey),bech32Address:toCosmos(wallet.address)};
 const msg=cosmosMessage('send',key.bech32Address,toCosmos(Wallet.createRandom().address),'0.000000000000000001');
 const doc=cosmosSignDoc(config,key,{account_number:'9007199254740993',sequence:'9007199254740994'},msg);
 assert.equal(doc.accountNumber,9007199254740993n);const auth=AuthInfo.decode(doc.authInfoBytes);assert.equal(auth.signerInfos[0].publicKey.typeUrl,ETH_PUBKEY_TYPE);assert.equal(auth.signerInfos[0].sequence,9007199254740994n);
 const sig=wallet.signingKey.sign(keccak256(SignDoc.encode(doc).finish()));const signature=toBase64(getBytes(sig.r+sig.s.slice(2)));
 const bytes=signedCosmosBytes(doc,{signed:doc,signature:{signature}});assert.equal(TxRaw.decode(bytes).signatures[0].length,64);
 assert.throws(()=>signedCosmosBytes(doc,{signed:{...doc,chainId:'another-chain'},signature:{signature}}));
 assert.throws(()=>signedCosmosBytes(doc,{signed:{...doc,authInfoBytes:new Uint8Array()},signature:{signature}}));
});
test('wallet provider cannot send after changing its selected chain',async()=>{
 const original=globalThis.fetch;globalThis.fetch=async url=>({ok:true,json:async()=>url===config.evmRpc?{result:config.chainIdHex}:{default_node_info:{network:config.chainId}}});
 try{const p={request:async ({method})=>{assert.equal(method,'eth_chainId');return '0x1';}};const a=Wallet.createRandom().address;await assert.rejects(()=>sendEVM(p,config,a,a,'1'),/网络已切换/);}finally{globalThis.fetch=original;}
});
