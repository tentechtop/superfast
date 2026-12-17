import './style.css';
import { Interface, getAddress } from 'ethers';
import { networkConfig,verifyNetwork,connectEVM,connectKeplr,toCosmos,toEthereum,evmRPC,formatSFAST,cosmosMessage,sendKeplr,sendEVM,confirmed } from './adapter.mjs';

const $=id=>document.getElementById(id),providers=new Map();
let session=null,cleanup=()=>{};
const config=()=>networkConfig({chainId:$('chain').value.trim(),evmRpc:$('evm').value.trim(),rest:$('rest').value.trim(),cometRpc:$('comet').value.trim()});
const log=text=>{$('status').textContent=text;};
function reset(){cleanup();cleanup=()=>{};session=null;$('ethAddress').textContent='—';$('cosmosAddress').textContent='—';$('balance').textContent='—';}
function busy(id,fn){$(id).addEventListener('click',async()=>{const buttons=[...document.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){log(e.code===4001?'已取消钱包请求。':e.message??String(e));}finally{buttons.forEach(b=>b.disabled=false);}});}
function addProvider(id,name,provider){if(!provider?.request||providers.has(id))return;providers.set(id,provider);if(providers.size===1)$('providers').replaceChildren();const option=document.createElement('option');option.value=id;option.textContent=name;$('providers').append(option);}
window.addEventListener('eip6963:announceProvider',event=>{const {info,provider}=event.detail??{};if(typeof info?.uuid==='string' && typeof info?.name==='string')addProvider(info.uuid,info.name.slice(0,80),provider);});
window.dispatchEvent(new Event('eip6963:requestProvider'));
if(window.ethereum)addProvider('legacy','浏览器 Ethereum 钱包',window.ethereum);
if(window.keplr?.ethereum)addProvider('keplr-evm','Keplr · Ethereum',window.keplr.ethereum);
for(const id of ['chain','evm','rest','comet'])$(id).addEventListener('input',()=>{reset();$('networkState').textContent='参数已更改，请重新核对';});
async function refresh(){if(!session)throw new Error('请先连接钱包');await verifyNetwork(session.config);const balance=await evmRPC(session.config,'eth_getBalance',[session.address,'latest']);$('balance').textContent=formatSFAST(balance);}
function show(){ $('ethAddress').textContent=session.address;$('cosmosAddress').textContent=toCosmos(session.address);}
busy('verify',async()=>{const c=config();await verifyNetwork(c);$('networkState').textContent=`已核对 · EVM ${c.evmChainId}`;log(`已核对网络 ${c.chainId}。`);});
busy('keplr',async()=>{reset();const c=config(),key=await connectKeplr(window.keplr,c);session={kind:'cosmos',config:c,key,address:toEthereum(key.bech32Address)};const changed=()=>{reset();log('Keplr 账户已切换，请重新连接。');};window.addEventListener('keplr_keystorechange',changed);cleanup=()=>window.removeEventListener('keplr_keystorechange',changed);show();await refresh();log('Keplr 已连接，可转账、委托、解绑和领取委托奖励。');});
busy('ethereum',async()=>{reset();const p=providers.get($('providers').value);if(!p)throw new Error('未发现 Ethereum 钱包扩展');const c=config(),address=await connectEVM(p,c);session={kind:'evm',config:c,address,provider:p};const changed=()=>{reset();log('钱包账户或网络已改变，请重新连接。');};p.on?.('accountsChanged',changed);p.on?.('chainChanged',changed);cleanup=()=>{p.removeListener?.('accountsChanged',changed);p.removeListener?.('chainChanged',changed);};show();await refresh();log('Ethereum 钱包已连接。');});
busy('refresh',refresh);
busy('send',async()=>{
 if(!session)throw new Error('请先连接钱包');const s=session,kind=$('kind').value,amount=$('amount').value.trim(),target=$('recipient').value.trim();
 let hash;if(s.kind==='cosmos'){const recipient=kind==='send' && target.startsWith('0x')?toCosmos(target):target;hash=await sendKeplr(window.keplr,s.config,s.key,cosmosMessage(kind,s.key.bech32Address,recipient,kind==='rewards'?undefined:amount));}
 else {if(kind!=='send')throw new Error('质押操作请使用 Keplr Cosmos 连接');hash=await sendEVM(s.provider,s.config,s.address,target.startsWith('superfast1')?toEthereum(target):target,amount);}
 log(`交易已提交，等待区块确认：\n${hash}`);const result=await confirmed(s.config,hash,s.kind==='cosmos');log(`交易已确认\n哈希：${hash}\n区块：${result.height??BigInt(result.blockNumber).toString()}`);if(session===s)await refresh();
});
busy('watch',async()=>{
 if(!session)throw new Error('请先连接钱包');await verifyNetwork(session.config);const address=getAddress($('token').value.trim());
 const abi=new Interface(['function symbol() view returns(string)','function decimals() view returns(uint8)']);
 async function read(name){return abi.decodeFunctionResult(name,await evmRPC(session.config,'eth_call',[{to:address,data:abi.encodeFunctionData(name)},'latest']))[0];}
 const symbol=await read('symbol'),decimals=Number(await read('decimals'));
 if(session.kind==='cosmos')await window.keplr.suggestERC20(session.config.chainId,address);
 else await session.provider.request({method:'wallet_watchAsset',params:{type:'ERC20',options:{address,symbol,decimals}}});
 log(`已向钱包请求添加 ${symbol}（${decimals} 位）\n${address}`);
});
