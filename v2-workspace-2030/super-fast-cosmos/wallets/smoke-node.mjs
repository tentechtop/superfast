import {spawn,spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {createHash,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {Wallet,JsonRpcProvider,getBytes,keccak256,parseEther} from 'ethers';
import {SignDoc} from 'cosmjs-types/cosmos/tx/v1beta1/tx.js';
import {toBase64} from '@cosmjs/encoding';
import {networkConfig,connectKeplr,connectEVM,toCosmos,cosmosMessage,sendKeplr,sendEVM,confirmed,broadcastCosmos,signedCosmosBytes,cosmosSignDoc,evmRPC} from './adapter.mjs';

if(process.platform!=='win32')throw new Error('Native Windows acceptance required');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),binary=resolve(root,'bin/superfastd.exe');
const id=Date.now(),chain=`superfast-testnet-${id}`,stage=resolve(root,`../superfast-node/tmp/superfast-stage-cosmos-wallets-${id}-${randomBytes(3).toString('hex')}`);mkdirSync(stage);
const home=resolve(stage,'node1'),report={result:'RUNNING',platform:process.platform,chain_id:chain,binary_sha256:createHash('sha256').update(readFileSync(binary)).digest('hex').toUpperCase(),browser_extensions_tested:false,signing_provider:'ephemeral in-memory Keplr/EIP-1193 protocol adapters'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let child,exit,logs='',provider,run=0,lastRaw;
function cli(args){const p=spawnSync(binary,[...args,'--home',home],{cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:16<<20});if(p.status!==0)throw new Error(`${args.slice(0,3).join(' ')}: ${p.stderr||p.error}`);return p.stdout.trim();}
async function freePort(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const ports=[];while(ports.length<5){const p=await freePort();if(!ports.includes(p))ports.push(p);}
const [rpc,p2p,grpc,eth,rest]=ports;
const config=networkConfig({chainId:chain,evmRpc:`http://127.0.0.1:${eth}`,rest:`http://127.0.0.1:${rest}`,cometRpc:`http://127.0.0.1:${rpc}`});
async function until(fn,label,seconds=70){const end=Date.now()+seconds*1000;while(Date.now()<end){if(child&&child.exitCode!==null)throw new Error(logs.slice(-5000));const value=await fn();if(value)return value;await sleep(250);}throw new Error(`Timed out: ${label}`);}
const query=args=>JSON.parse(cli(['query',...args,'--node',config.cometRpc,'--output','json']));
async function sdk(args,failure=false){const sent=JSON.parse(cli(['tx',...args,'--from','validator','--keyring-backend','test','--chain-id',chain,'--node',config.cometRpc,'--fees','500000000000000asfast','--gas','500000','--yes','--output','json']));if(sent.code){if(failure)return sent;throw new Error(sent.raw_log);}const result=await until(()=>{try{return query(['tx',sent.txhash]);}catch{return null;}},'SDK receipt');if(failure)assert.notEqual(Number(result.code),0);else assert.equal(Number(result.code),0,result.raw_log);return result;}
async function start(){run++;logs='';child=spawn(binary,['start','--home',home,'--managed','--rpc.laddr',`tcp://127.0.0.1:${rpc}`,'--p2p.laddr',`tcp://127.0.0.1:${p2p}`,'--grpc.address',`127.0.0.1:${grpc}`,'--json-rpc.address',`127.0.0.1:${eth}`,'--json-rpc.public','--json-rpc.vhosts','rpc.superfast.test','--json-rpc.cors','https://wallet.superfast.test','--api.enable','--api.address',`tcp://127.0.0.1:${rest}`,'--log_no_color'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});child.stdout.on('data',d=>{logs+=d});child.stderr.on('data',d=>{logs+=d});exit=new Promise((res,rej)=>{child.once('exit',res);child.once('error',rej)});await until(async()=>{try{const r=await fetch(`${config.rest}/cosmos/base/tendermint/v1beta1/blocks/latest`);const j=await r.json();return r.ok&&Number((j.block??j.sdk_block)?.header.height)>=3;}catch{return false;}},'REST and initial blocks');}
async function stop(){if(!child)return;if(child.exitCode===null)child.stdin.end('shutdown\n');let timer;const code=await Promise.race([exit,new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error('graceful shutdown timed out')),30000)})]).finally(()=>clearTimeout(timer));writeFileSync(resolve(stage,`node-${run}.log`),logs);child=null;assert.equal(code,0,logs.slice(-3000));assert.match(logs,/graceful shutdown requested/);}
const wallet=Wallet.createRandom(),recipient=Wallet.createRandom(),key={pubKey:getBytes(wallet.signingKey.compressedPublicKey),bech32Address:toCosmos(wallet.address)};
const keplr={experimentalSuggestChain:async suggestion=>{assert.ok(suggestion.features.includes('eth-secp256k1-cosmos'));report.keplr_features_verified=true;},enable:async id=>assert.equal(id,chain),getKey:async()=>key,
 signDirect:async(id,address,doc)=>{assert.equal(id,chain);assert.equal(address,key.bech32Address);const sig=wallet.signingKey.sign(keccak256(SignDoc.encode(doc).finish()));const response={signed:doc,signature:{signature:toBase64(getBytes(sig.r+sig.s.slice(2)))}};lastRaw=signedCosmosBytes(doc,response);return response;}};
try{
 console.log(`Stage: ${stage}\nInitializing fixed economic policy and wallet API acceptance...`);
 cli(['init','superfast-wallet-verification','--chain-id',chain,'--fixed-economy']);cli(['keys','add','validator','--algo','eth_secp256k1','--keyring-backend','test','--no-backup']);
 const owner=cli(['keys','show','validator','--address','--keyring-backend','test']),operator=cli(['keys','show','validator','--address','--bech','val','--keyring-backend','test']);
 cli(['genesis','fund-validator',owner,parseEther('100000').toString()]);cli(['genesis','gentx','validator',`${parseEther('100000')}asfast`,'--chain-id',chain,'--keyring-backend','test']);cli(['genesis','collect-gentxs']);cli(['genesis','validate-genesis']);
 const genesis=JSON.parse(readFileSync(resolve(home,'config/genesis.json'),'utf8'));
 assert.equal(genesis.app_state.bank.supply[0].amount,parseEther('10000000000').toString());report.initial_supply_asfast=genesis.app_state.bank.supply[0].amount;
 await start();provider=new JsonRpcProvider(config.evmRpc,undefined,{cacheTimeout:-1,batchMaxCount:1});provider.pollingInterval=250;
 const state=()=>query(['economy','state']);await until(()=>BigInt(query(['bank','total']).supply[0].amount)>parseEther('10000000000'),'time-based issuance');
 let policy=state();assert.equal(policy.enabled,true);assert.equal(policy.funds.length,8);assert.equal(policy.threshold??0,0);assert.equal(policy.governors?.length??0,0);
 report.economy={authority:policy.authority,eight_budgets_locked:true,initial_governance_unconfigured:true,network_spent_asfast:policy.funds[3].spent};
 assert.equal(policy.funds[3].spent,parseEther('100000.01').toString());
 report.economy.reward_withdraw_tx=(await sdk(['distribution','withdraw-rewards',operator,'--commission'])).txhash;
 const rewardBalance=BigInt(query(['bank','balances',owner]).balances[0].amount);assert.ok(rewardBalance>parseEther('0.1'));report.economy.authenticated_validator_earned_rewards=true;
 await sdk(['bank','send',owner,wallet.address,`${parseEther('0.1')}asfast`]);
 const fake=resolve(stage,'unauthorized-governance.json');writeFileSync(fake,JSON.stringify({signers:[owner],action:'configure-governance',governors:[owner,toCosmos(recipient.address)],threshold:2}));
 const rejected=await sdk(['economy','execute',fake],true);assert.match(rejected.raw_log,/original authority/);assert.equal(state().threshold??0,0);report.economy.unauthorized_governance_rejected=true;
 await connectKeplr(keplr,config);
 const send=await sendKeplr(keplr,config,key,cosmosMessage('send',key.bech32Address,toCosmos(recipient.address),'0.000000000000000001'));await confirmed(config,send,true);
 assert.equal(await provider.getBalance(recipient.address),1n);report.cosmos_direct_transfer_tx=send;
 await assert.rejects(()=>broadcastCosmos(config,lastRaw));report.cosmos_replay_rejected=true;
 const injected={request:async({method,params})=>{if(method==='wallet_switchEthereumChain'){assert.equal(params[0].chainId,config.chainIdHex);return null;}if(method==='eth_requestAccounts'||method==='eth_accounts')return [wallet.address];if(method==='eth_chainId')return config.chainIdHex;if(method==='eth_sendTransaction'){const {from,chainId,...tx}=params[0];assert.equal(from,wallet.address);assert.equal(chainId,config.chainIdHex);return (await wallet.connect(provider).sendTransaction({...tx,chainId:id})).hash;}throw new Error(`Unexpected wallet method ${method}`);}};
 const connected=await connectEVM(injected,config);const evm=await sendEVM(injected,config,connected,recipient.address,'0.000000000000000001');await confirmed(config,evm);assert.equal(await provider.getBalance(recipient.address),2n);report.eip1193_transfer_tx=evm;
 const delegate=await sendKeplr(keplr,config,key,cosmosMessage('delegate',key.bech32Address,operator,'0.001'));await confirmed(config,delegate,true);report.keplr_direct_delegate_tx=delegate;
 const rewards=await sendKeplr(keplr,config,key,cosmosMessage('rewards',key.bech32Address,operator));await confirmed(config,rewards,true);report.keplr_direct_rewards_tx=rewards;
 const unbond=await sendKeplr(keplr,config,key,cosmosMessage('undelegate',key.bech32Address,operator,'0.0001'));const unbondReceipt=await confirmed(config,unbond,true);report.keplr_direct_undelegate_tx=unbond;
 const u=query(['staking','unbonding-delegation',key.bech32Address,operator]).unbond.entries[0];assert.equal(u.balance,parseEther('0.0001').toString());report.unbonding_completion_time=u.completion_time;
 const block=await (await fetch(`${config.rest}/cosmos/base/tendermint/v1beta1/blocks/${unbondReceipt.height}`)).json();assert.ok(Date.parse(u.completion_time)-Date.parse((block.block??block.sdk_block).header.time)>=604800000);report.seven_day_unbonding_verified=true;
 const preflight=await fetch(config.evmRpc,{method:'OPTIONS',headers:{Origin:'https://wallet.superfast.test','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://wallet.superfast.test');
 const blocked=await fetch(config.evmRpc,{method:'POST',headers:{Origin:'https://evil.test','content-type':'application/json'},body:'{}'});assert.equal(blocked.status,403);report.rpc_cors_enforced=true;
 for(const method of ['eth_sign','eth_sendTransaction','personal_unlockAccount']){const r=await (await fetch(config.evmRpc,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:[]})})).json();assert.equal(r.error.code,-32601);}report.rpc_never_signs=true;
 const savedBalance=await provider.getBalance(recipient.address),oldHeight=await provider.getBlockNumber();provider.destroy();provider=null;await stop();
 const exported=resolve(stage,'exported-genesis.json');cli(['export','--output-document',exported]);const exp=JSON.parse(readFileSync(exported,'utf8'));assert.equal(exp.app_state.economy.enabled,true);assert.ok(exp.app_state.economy.clock.last_height>0);assert.ok(Number(exp.initial_height)>oldHeight);report.export_preserves_economic_clock=true;
 await start();await until(async()=>Number(await evmRPC(config,'eth_blockNumber'))>oldHeight,'restart blocks');assert.equal(BigInt(await evmRPC(config,'eth_getBalance',[recipient.address,'latest'])),savedBalance);
 policy=state();report.economy.final_clock=policy.clock;report.economy.final_supply_asfast=query(['bank','total']).supply[0].amount;report.restart_persistence=true;report.result='PASS';
}catch(error){report.result='FAIL';report.error=String(error.stack??error);throw error;}
finally{provider?.destroy();try{await stop();for(const port of ports){const s=createServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(port,'127.0.0.1',res)});await new Promise(r=>s.close(r));}report.ports_released=true;}catch(e){report.result='FAIL';report.cleanup_error=String(e);}writeFileSync(resolve(stage,'verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(report.result!=='PASS')process.exitCode=1;}
