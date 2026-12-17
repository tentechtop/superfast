import { fromBech32, toBech32, fromBase64, toBase64 } from '@cosmjs/encoding';
import { Registry, makeAuthInfoBytes } from '@cosmjs/proto-signing';
import { TxBody, TxRaw, SignDoc } from 'cosmjs-types/cosmos/tx/v1beta1/tx.js';
import { MsgSend } from 'cosmjs-types/cosmos/bank/v1beta1/tx.js';
import { MsgDelegate, MsgUndelegate } from 'cosmjs-types/cosmos/staking/v1beta1/tx.js';
import { MsgWithdrawDelegatorReward } from 'cosmjs-types/cosmos/distribution/v1beta1/tx.js';
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys.js';
import { computeAddress, getAddress, getBytes, hexlify, parseUnits, formatUnits } from 'ethers';

export const DECIMALS=18;
export const ETH_PUBKEY_TYPE='/cosmos.evm.crypto.v1.ethsecp256k1.PubKey';
export const registry=new Registry([
 ['/cosmos.bank.v1beta1.MsgSend',MsgSend],
 ['/cosmos.staking.v1beta1.MsgDelegate',MsgDelegate],
 ['/cosmos.staking.v1beta1.MsgUndelegate',MsgUndelegate],
 ['/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward',MsgWithdrawDelegatorReward],
]);
export function parseSFAST(value) {
 if(typeof value!=='string'||! /^(0|[1-9]\d*)(\.\d{1,18})?$/.test(value))throw new Error('金额必须是普通十进制字符串，最多 18 位小数');
 const n=parseUnits(value,18);if(n<=0n)throw new Error('金额必须大于零');return n;
}
export const formatSFAST=value=>formatUnits(BigInt(value),18);
export function toCosmos(address) {return toBech32('superfast',getBytes(getAddress(address)));}
export function toEthereum(address) {const decoded=fromBech32(address);if(decoded.prefix!=='superfast'||decoded.data.length!==20)throw new Error('需要 superfast 账户地址');return getAddress(hexlify(decoded.data));}
function endpoint(value) {
 const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)throw new Error('接口必须是无凭据的 HTTP(S) 地址');
 return u.href.replace(/\/$/,'');
}
export function networkConfig({chainId,evmRpc,rest,cometRpc}) {
 if(!/^superfast-(?:(?:local|testnet)-)?[1-9][0-9]{0,14}$/.test(chainId))throw new Error('无效的 superfast 链 ID');
 const evmChainId=BigInt(chainId.split('-').at(-1));
 return {chainId,evmChainId,chainIdHex:`0x${evmChainId.toString(16)}`,chainName:'superfast',evmRpc:endpoint(evmRpc),rest:endpoint(rest),cometRpc:endpoint(cometRpc)};
}
export function keplrChain(config) {
 const currency={coinDenom:'SFAST',coinMinimalDenom:'asfast',coinDecimals:18};
 return {chainId:config.chainId,chainName:config.chainName,rpc:config.cometRpc,rest:config.rest,
  bip44:{coinType:60},bech32Config:{bech32PrefixAccAddr:'superfast',bech32PrefixAccPub:'superfastpub',bech32PrefixValAddr:'superfastvaloper',bech32PrefixValPub:'superfastvaloperpub',bech32PrefixConsAddr:'superfastvalcons',bech32PrefixConsPub:'superfastvalconspub'},
  currencies:[currency],stakeCurrency:currency,feeCurrencies:[{...currency,gasPriceStep:{low:1_000_000_000,average:2_000_000_000,high:3_000_000_000}}],
  features:['eth-address-gen','eth-key-sign','eth-secp256k1-cosmos']};
}
export function ethereumChain(config) {return {chainId:config.chainIdHex,chainName:config.chainName,nativeCurrency:{name:'SFAST',symbol:'SFAST',decimals:18},rpcUrls:[config.evmRpc]};}
async function json(url,options={}) {
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(15000)});const body=await r.json();if(!r.ok)throw new Error(body.message??`HTTP ${r.status}`);return body;
}
export async function evmRPC(config,method,params=[]) {
 const r=await json(config.evmRpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});if(r.error)throw new Error(r.error.message);return r.result;
}
export async function verifyNetwork(config) {
 const [evm,node]=await Promise.all([evmRPC(config,'eth_chainId'),json(`${config.rest}/cosmos/base/tendermint/v1beta1/node_info`)]);
 if(BigInt(evm)!==config.evmChainId||node.default_node_info?.network!==config.chainId)throw new Error('Cosmos/EVM 接口的链身份不一致，已停止连接');
 return config;
}
export async function connectEVM(provider,config) {
 await verifyNetwork(config);
 try {await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:config.chainIdHex}]});}
 catch(error){if(error.code!==4902)throw error;await provider.request({method:'wallet_addEthereumChain',params:[ethereumChain(config)]});await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:config.chainIdHex}]});}
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!accounts?.length||BigInt(await provider.request({method:'eth_chainId'}))!==config.evmChainId)throw new Error('钱包未连接到目标网络');
 return getAddress(accounts[0]);
}
export async function connectKeplr(keplr,config) {
 if(!keplr)throw new Error('请先安装 Keplr 浏览器扩展');
 await verifyNetwork(config);await keplr.experimentalSuggestChain(keplrChain(config));await keplr.enable(config.chainId);
 const key=await keplr.getKey(config.chainId);
 if(getAddress(computeAddress(hexlify(key.pubKey)))!==toEthereum(key.bech32Address))throw new Error('Keplr 地址派生不是 Cosmos EVM 类型');
 return key;
}
export function cosmosMessage(kind,from,to,amount) {
 toEthereum(from);
 const coin=amount===undefined?undefined:{denom:'asfast',amount:parseSFAST(amount).toString()};
 if(kind==='send'){toEthereum(to);return {typeUrl:'/cosmos.bank.v1beta1.MsgSend',value:{fromAddress:from,toAddress:to,amount:[coin]}};}
 const val=fromBech32(to);if(val.prefix!=='superfastvaloper'||val.data.length!==20)throw new Error('需要 superfastvaloper 验证者地址');
 const value={delegatorAddress:from,validatorAddress:to};
 if(kind==='rewards')return {typeUrl:'/cosmos.distribution.v1beta1.MsgWithdrawDelegatorReward',value};
 if(!['delegate','undelegate'].includes(kind))throw new Error('不支持的操作');
 return {typeUrl:`/cosmos.staking.v1beta1.Msg${kind==='delegate'?'Delegate':'Undelegate'}`,value:{...value,amount:coin}};
}
export function cosmosSignDoc(config,key,account,message,{gas='300000',gasPrice='2000000000'}={}) {
 if(toEthereum(key.bech32Address)!==getAddress(computeAddress(hexlify(key.pubKey))))throw new Error('公钥与账户地址不符');
 const bodyBytes=TxBody.encode(TxBody.fromPartial({messages:[registry.encodeAsAny(message)],memo:''})).finish();
 const pubkey={typeUrl:ETH_PUBKEY_TYPE,value:PubKey.encode({key:key.pubKey}).finish()};
 const authInfoBytes=makeAuthInfoBytes([{pubkey,sequence:BigInt(account.sequence)}],[{denom:'asfast',amount:(BigInt(gas)*BigInt(gasPrice)).toString()}],Number(gas));
 return SignDoc.fromPartial({bodyBytes,authInfoBytes,chainId:config.chainId,accountNumber:BigInt(account.account_number)});
}
export function signedCosmosBytes(expected,response) {
 const s=response.signed;
 if(s.chainId!==expected.chainId||BigInt(s.accountNumber)!==expected.accountNumber||hexlify(s.bodyBytes)!==hexlify(expected.bodyBytes)||hexlify(s.authInfoBytes)!==hexlify(expected.authInfoBytes))throw new Error('签名返回的交易内容或费用发生变化，请重新确认');
 return TxRaw.encode(TxRaw.fromPartial({bodyBytes:s.bodyBytes,authInfoBytes:s.authInfoBytes,signatures:[fromBase64(response.signature.signature)]})).finish();
}
export async function broadcastCosmos(config,bytes) {
 const r=await json(`${config.rest}/cosmos/tx/v1beta1/txs`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({tx_bytes:toBase64(bytes),mode:'BROADCAST_MODE_SYNC'})});
 if(Number(r.tx_response.code)!==0)throw new Error(r.tx_response.raw_log);return r.tx_response.txhash;
}
export async function sendKeplr(keplr,config,key,message) {
 await verifyNetwork(config);const current=await keplr.getKey(config.chainId);
 if(current.bech32Address!==key.bech32Address)throw new Error('Keplr 账户已切换，请重新连接');
 const r=await json(`${config.rest}/cosmos/auth/v1beta1/accounts/${encodeURIComponent(key.bech32Address)}`);
 const account=r.account?.base_account??r.account;if(!account?.account_number||account.sequence===undefined)throw new Error('账户尚未获得链上余额或账户类型不受支持');
 const doc=cosmosSignDoc(config,key,account,message);
 const response=await keplr.signDirect(config.chainId,key.bech32Address,doc,{preferNoSetFee:true,preferNoSetMemo:true});
 return broadcastCosmos(config,signedCosmosBytes(doc,response));
}
export async function sendEVM(provider,config,from,to,amount) {
 await verifyNetwork(config);
 if(BigInt(await provider.request({method:'eth_chainId'}))!==config.evmChainId)throw new Error('钱包网络已切换，请重新连接');
 const accounts=await provider.request({method:'eth_accounts'});if(!accounts.some(a=>getAddress(a)===getAddress(from)))throw new Error('钱包账户已切换');
 return provider.request({method:'eth_sendTransaction',params:[{chainId:config.chainIdHex,from:getAddress(from),to:getAddress(to),value:`0x${parseSFAST(amount).toString(16)}`}]});
}
export async function confirmed(config,hash,cosmos=false,timeout=90000) {
 const end=Date.now()+timeout;
 while(Date.now()<end){
  let result;
  if(cosmos){try{result=(await json(`${config.rest}/cosmos/tx/v1beta1/txs/${hash}`)).tx_response;}catch{}}
  else result=await evmRPC(config,'eth_getTransactionReceipt',[hash]);
  if(result){if(cosmos?Number(result.code)!==0:BigInt(result.status)!==1n)throw new Error(cosmos?result.raw_log:'EVM 交易执行失败');return result;}
  await new Promise(r=>setTimeout(r,500));
 }
 throw new Error(`交易尚未确认，请使用哈希查询：${hash}`);
}
