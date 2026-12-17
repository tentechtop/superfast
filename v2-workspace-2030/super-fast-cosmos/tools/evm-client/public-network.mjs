import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { Wallet, JsonRpcProvider, ContractFactory, Contract, parseEther } from 'ethers';
import solc from 'solc';

if (process.platform !== 'win32') throw new Error('Native Windows acceptance only');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const binary=resolve(root,'bin/superfastd.exe');
const evmID=Date.now(), chainID=`superfast-testnet-${evmID}`;
const stage=resolve(root,`../superfast-node/tmp/superfast-stage-cosmos-public-${evmID}-${randomBytes(3).toString('hex')}`);
mkdirSync(stage);
const report={result:'RUNNING',platform:`${process.platform}/${process.arch}`,chain_id:chainID,evm_chain_id:evmID,
 binary_sha256:createHash('sha256').update(readFileSync(binary)).digest('hex').toUpperCase(),
 fixture_overrides:{downtime_jail_duration:'60s',production_default:'10m0s',timeout_commit:'300ms'},nodes:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const nodes=[], ports=new Set();
const wallet=Wallet.createRandom(), recipient=Wallet.createRandom().address;
let provider, artifact, tokenAddress;
function cli(n,args) {
 const p=spawnSync(binary,[...args,'--home',n.home],{cwd:root,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:8<<20});
 if(p.status!==0) throw new Error(`CLI ${args.slice(0,3).join(' ')}: ${p.stderr||p.error}`);
 return p.stdout.trim();
}
async function port() {
 for (;;) {const s=createServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});const p=s.address().port;await new Promise(r=>s.close(r));if(!ports.has(p)){ports.add(p);return p;}}
}
async function until(fn,label,seconds=90) {
 const end=Date.now()+seconds*1000;
 while(Date.now()<end){
  for(const n of nodes) if(n.child && n.child.exitCode!==null) throw new Error(`node${n.i+1} exited: ${n.logs.slice(-6000)}`);
  const v=await fn();if(v)return v;await sleep(250);
 }
 throw new Error(`Timed out: ${label}`);
}
async function comet(n,method,params={}) {
 const r=await fetch(n.comet,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(5000)});
 const data=await r.json();if(data.error)throw new Error(JSON.stringify(data.error));return data.result;
}
async function height(n=nodes[0]) {return Number((await comet(n,'status')).sync_info.latest_block_height);}
function query(args,n=nodes[0]) {return JSON.parse(cli(n,['query',...args,'--node',nodes[0].comet,'--output','json']));}
function validator(n) {return query(['staking','validator',n.operator]).validator;}
async function tx(n,args,{failure=false}={}) {
 const sent=JSON.parse(cli(n,['tx',...args,'--from','validator','--keyring-backend','test','--chain-id',chainID,'--node',nodes[0].comet,'--fees','250000000000000asfast','--gas','250000','--yes','--output','json']));
 if(sent.code){if(failure)return sent;throw new Error(JSON.stringify(sent));}
 const result=await until(async()=>{try{return await comet(nodes[0],'tx',{hash:Buffer.from(sent.txhash,'hex').toString('base64')});}catch{return null;}},'Cosmos transaction');
 if(failure)assert.notEqual(Number(result.tx_result.code),0);else assert.equal(Number(result.tx_result.code),0,JSON.stringify(result));
 return {hash:sent.txhash,...result};
}
function spawnNode(n) {
 n.runs++;n.logs='';
 n.child=spawn(binary,['start','--home',n.home,'--managed','--rpc.laddr',`tcp://127.0.0.1:${n.rpc}`,'--p2p.laddr',`tcp://127.0.0.1:${n.p2p}`,'--grpc.address',`127.0.0.1:${n.grpc}`,'--json-rpc.address',`127.0.0.1:${n.eth}`,'--log_no_color'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
 n.child.stdout.on('data',d=>{n.logs+=d;});n.child.stderr.on('data',d=>{n.logs+=d;});
 n.exit=new Promise((res,rej)=>{n.child.once('exit',res);n.child.once('error',rej);});
}
async function ready(n,min=2) {await until(async()=>{try{return await height(n)>=min;}catch{return false;}},`node${n.i+1} readiness`,150);}
async function stop(n) {
 if(!n.child)return;
 if(n.child.exitCode===null)n.child.stdin.end('shutdown\n');
 let timer;
 const code=await Promise.race([n.exit,new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error(`node${n.i+1} graceful shutdown timed out`)),30000);})]).finally(()=>clearTimeout(timer));
 writeFileSync(resolve(stage,`node${n.i+1}-run${n.runs}.log`),n.logs);
 n.child=null;
 assert.equal(code,0,n.logs.slice(-4000));assert.match(n.logs,/graceful shutdown requested/);
}
function configure(n) {
 const p=resolve(n.home,'config/config.toml');let cfg=readFileSync(p,'utf8');
 const peers=nodes.filter(x=>x!==n && x.i<4).map(x=>`${x.id}@127.0.0.1:${x.p2p}`).join(',');
 cfg=cfg.replace(/^persistent_peers = .*$/m,`persistent_peers = "${peers}"`).replace(/^timeout_commit = .*$/m,'timeout_commit = "300ms"');
 writeFileSync(p,cfg);
 const a=resolve(n.home,'config/app.toml');writeFileSync(a,readFileSync(a,'utf8').replace(/^snapshot-interval = .*$/m,'snapshot-interval = 10').replace(/^snapshot-keep-recent = .*$/m,'snapshot-keep-recent = 3'));
}
async function committed(response) {const receipt=await until(()=>provider.getTransactionReceipt(response.hash),'EVM receipt');assert.equal(receipt.status,1);return receipt;}
try {
 console.log(`Stage: ${stage}\nInitializing four validators and two independent full nodes...`);
 for(let i=0;i<6;i++) {
  const n={i,home:resolve(stage,`node${i+1}`),rpc:await port(),p2p:await port(),grpc:await port(),eth:await port(),runs:0};
  n.comet=`http://127.0.0.1:${n.rpc}`;n.endpoint=`http://127.0.0.1:${n.eth}`;nodes.push(n);
  cli(n,['init',`superfast-${i+1}`,'--chain-id',chainID]);
  n.id=cli(n,['comet','show-node-id']);
  if(i<4) {
   cli(n,['keys','add','validator','--algo','eth_secp256k1','--no-backup','--keyring-backend','test']);
   n.account=cli(n,['keys','show','validator','--address','--keyring-backend','test']);
   n.operator=cli(n,['keys','show','validator','--address','--bech','val','--keyring-backend','test']);
   n.consensus=cli(n,['comet','show-address']);
  }
 }
 assert.equal(new Set(nodes.map(n=>n.id)).size,6);
 assert.equal(new Set(nodes.slice(0,4).map(n=>n.consensus)).size,4);
 for(const n of nodes.slice(0,4))cli(nodes[0],['genesis','add-genesis-account',n.account,`${parseEther('1000000')}asfast`]);
 cli(nodes[0],['genesis','add-genesis-account',wallet.address,`${parseEther('100')}asfast`]);
 const gp=resolve(nodes[0].home,'config/genesis.json');const initial=JSON.parse(readFileSync(gp,'utf8'));
 // Only shorten the temporary jail wait, never the seven-day unbonding period or voting quorum.
 initial.app_state.slashing.params.downtime_jail_duration='60s';writeFileSync(gp,JSON.stringify(initial));
 for(const n of nodes.slice(1))copyFileSync(gp,resolve(n.home,'config/genesis.json'));
 for(const n of nodes.slice(0,4)) {
  cli(n,['genesis','gentx','validator',`${parseEther('100000')}asfast`,'--chain-id',chainID,'--keyring-backend','test']);
  if(n.i)for(const f of readdirSync(resolve(n.home,'config/gentx')))copyFileSync(resolve(n.home,'config/gentx',f),resolve(nodes[0].home,'config/gentx',f));
 }
 cli(nodes[0],['genesis','collect-gentxs']);cli(nodes[0],['genesis','validate-genesis']);
 for(const n of nodes.slice(1))copyFileSync(gp,resolve(n.home,'config/genesis.json'));
 report.genesis_sha256=createHash('sha256').update(readFileSync(gp)).digest('hex');
 for(const n of nodes)configure(n);
 nodes.slice(0,4).forEach(spawnNode);await Promise.all(nodes.slice(0,4).map(n=>ready(n,4)));
 const vals=(await comet(nodes[0],'validators',{per_page:'100'})).validators;
 assert.equal(vals.length,4);for(const v of vals)assert.equal(v.voting_power,'100000');
 report.four_distinct_validators=true;
 console.log('Four validators committed blocks. Testing cross-node EVM state...');
 provider=new JsonRpcProvider(nodes[0].endpoint,undefined,{cacheTimeout:-1,batchMaxCount:1});provider.pollingInterval=250;
 const sender=wallet.connect(provider);
 const sent=await sender.sendTransaction({to:recipient,value:1234567890123456789n});await committed(sent);
 const source=readFileSync(resolve(root,'contracts/SuperfastTestToken.sol'),'utf8');
 const oz=resolve(root,'tools/evm-client/node_modules/@openzeppelin/contracts');
 const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'SuperfastTestToken.sol':{content:source}},settings:{evmVersion:'prague',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}}),{import:path=>{
  if(!path.startsWith('@openzeppelin/contracts/')||path.includes('..'))return {error:'Forbidden import'};
  return {contents:readFileSync(resolve(oz,path.slice('@openzeppelin/contracts/'.length)),'utf8')};
 }}));
 assert.equal((compiled.errors??[]).filter(e=>e.severity==='error').length,0);
 artifact=compiled.contracts['SuperfastTestToken.sol'].SuperfastTestToken;
 const token=await new ContractFactory(artifact.abi,artifact.evm.bytecode.object,sender).deploy(wallet.address);
 const deployment=await committed(token.deploymentTransaction());tokenAddress=await token.getAddress();
 const moved=await committed(await token.transfer(recipient,parseEther('12.345678901234567891')));
 for(const n of nodes.slice(1,4)) {
  await ready(n,moved.blockNumber);const p=new JsonRpcProvider(n.endpoint,undefined,{cacheTimeout:-1,batchMaxCount:1});
  try{assert.equal(await p.getBalance(recipient),1234567890123456789n);assert.equal(await new Contract(tokenAddress,artifact.abi,p).balanceOf(recipient),parseEther('12.345678901234567891'));}finally{p.destroy();}
 }
 report.erc20={contract:tokenAddress,deploy_tx:deployment.hash,transfer_tx:moved.hash,cross_node_balance:true};
 console.log('Testing one-validator loss, quorum halt, and catch-up...');
 await stop(nodes[3]);const h=await height();await until(async()=>await height()>=h+4,'three of four continue');
 report.one_validator_offline_continues=true;
 await stop(nodes[2]);await sleep(3000);const halted=await height();await sleep(6000);assert.equal(await height(),halted);
 report.two_of_four_halt_height=halted;
 spawnNode(nodes[2]);await ready(nodes[2],halted+3);await until(async()=>await height()>halted+3,'quorum restored');
 spawnNode(nodes[3]);await ready(nodes[3],halted+5);report.quorum_recovery=true;
 spawnNode(nodes[4]);await ready(nodes[4],await height());report.full_node_block_sync=true;
 // Same historical block hash and app hash across all independent stores.
 const commonHeight=Math.min(...await Promise.all(nodes.slice(0,5).map(n=>height(n))))-2;const headers=await Promise.all(nodes.slice(0,5).map(n=>comet(n,'block',{height:String(commonHeight)})));
 assert.equal(new Set(headers.map(b=>b.block_id.hash)).size,1);assert.equal(new Set(headers.map(b=>b.block.header.app_hash)).size,1);
 report.same_block_and_app_hash={height:commonHeight,block_hash:headers[0].block_id.hash,app_hash:headers[0].block.header.app_hash};
 console.log('Testing state sync from verified trust anchors...');
 await until(async()=>await height()>=30,'snapshot height');
 const trustHeight=await height()-2, trust=(await comet(nodes[0],'block',{height:String(trustHeight)})).block_id.hash;
 const ssp=resolve(nodes[5].home,'config/config.toml');let ss=readFileSync(ssp,'utf8');
 ss=ss.replace(/(\[statesync\][\s\S]*?enable = )false/,'$1true').replace(/^rpc_servers = .*$/m,`rpc_servers = "${nodes[0].comet},${nodes[1].comet}"`).replace(/^trust_height = .*$/m,`trust_height = ${trustHeight}`).replace(/^trust_hash = .*$/m,`trust_hash = "${trust}"`).replace(/^trust_period = .*$/m,'trust_period = "24h0m0s"').replace(/^discovery_time = .*$/m,'discovery_time = "5s"');
 writeFileSync(ssp,ss);spawnNode(nodes[5]);await ready(nodes[5],trustHeight+2);
 assert.match(nodes[5].logs,/Applied snapshot|Snapshot restored|State sync complete/i);
 const sp=new JsonRpcProvider(nodes[5].endpoint,undefined,{cacheTimeout:-1,batchMaxCount:1});
 try{assert.equal(await new Contract(tokenAddress,artifact.abi,sp).balanceOf(recipient),parseEther('12.345678901234567891'));}finally{sp.destroy();}
 report.state_sync={trust_height:trustHeight,trust_hash:trust,erc20_state_restored:true};
 console.log('Testing downtime slashing and signed unjail...');
 await until(async()=>await height()>110,'initial signing window');
 await stop(nodes[3]);const before=BigInt(validator(nodes[3]).tokens);
 await until(()=>validator(nodes[3]).jailed,'downtime jail',120);
 const after=BigInt(validator(nodes[3]).tokens);assert.equal(before-after,parseEther('1000'));assert.equal(after,parseEther('99000'));
 report.downtime={slash_asfast:(before-after).toString(),jailed:true};
 spawnNode(nodes[3]);await ready(nodes[3],await height());
 const jailInfo=query(['slashing','signing-infos']).info.find(info=>info.address===nodes[3].consensus);
 assert.ok(jailInfo);await until(()=>Date.now()>Date.parse(jailInfo.jailed_until)+1000,'temporary jail expiry',75);
 report.downtime.unjail_tx=(await tx(nodes[3],['slashing','unjail'])).hash;
 await until(()=>validator(nodes[3]).status==='BOND_STATUS_BONDED' && !validator(nodes[3]).jailed,'bonded again');
 const signedFrom=await height();await until(async()=>await height()>signedFrom+5,'validator signing resumed');
 console.log('Testing forged-evidence rejection and actual double-sign punishment...');
 const evidenceHeight=await height()-2;await stop(nodes[3]);
 const fixture=spawnSync(resolve(root,'bin/evidence-fixture.exe'),['--home',nodes[3].home,'--rpc',nodes[0].comet,'--height',String(evidenceHeight)],{cwd:root,encoding:'utf8',windowsHide:true,timeout:30000});
 assert.equal(fixture.status,0,fixture.stderr);report.double_sign=JSON.parse(fixture.stdout);
 await until(()=>validator(nodes[3]).jailed,'double-sign jail');
 const doubleAfter=BigInt(validator(nodes[3]).tokens);assert.equal(doubleAfter,parseEther('94050'));
 const infos=query(['slashing','signing-infos']).info;
 assert.ok(infos.some(info=>info.tombstoned));
 report.double_sign.tombstoned=true;report.double_sign.slash_asfast=(after-doubleAfter).toString();
 const denied=await tx(nodes[3],['slashing','unjail'],{failure:true});assert.match(JSON.stringify(denied),/tombstoned|still jailed/i);report.double_sign.unjail_rejected=true;
 const duplicate=await fetch(nodes[0].comet,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:2,method:'broadcast_evidence',params:{evidence:report.double_sign.evidence}})});
 const duplicateResult=await duplicate.json();const duplicateHash=duplicateResult.result?.hash;
 assert.ok(duplicateResult.error||duplicateHash===report.double_sign.evidence_hash||Buffer.from(duplicateHash??'','base64').toString('hex').toUpperCase()===report.double_sign.evidence_hash,JSON.stringify(duplicateResult));
 await sleep(1000);assert.equal(BigInt(validator(nodes[3]).tokens),doubleAfter);report.double_sign.duplicate_does_not_reslash=true;
 const supply=query(['bank','total']).supply.find(c=>c.denom==='asfast').amount;
 assert.equal(BigInt(supply),parseEther('4000100')-parseEther('5950'));report.supply_after_slashing_asfast=supply;
 const restartHeight=await height();provider.destroy();provider=undefined;
 await Promise.all(nodes.map(stop));nodes.slice(0,3).forEach(spawnNode);await Promise.all(nodes.slice(0,3).map(n=>ready(n,restartHeight+2)));
 assert.ok(validator(nodes[3]).jailed);assert.equal(BigInt(validator(nodes[3]).tokens),doubleAfter);
 assert.ok(query(['slashing','signing-infos']).info.some(info=>info.tombstoned));
 report.restart_preserves_tombstone_and_stake=true;report.final_height=await height();
 report.result='PASS';
} catch(error) {report.result='FAIL';report.error=String(error?.stack??error);throw error;}
finally {
 provider?.destroy();const cleanup=await Promise.allSettled(nodes.map(stop));
 const failures=cleanup.filter(r=>r.status==='rejected');if(failures.length){report.result='FAIL';report.cleanup_errors=failures.map(r=>String(r.reason));}
 report.nodes=nodes.map(n=>({node:n.i+1,home:n.home,node_id:n.id,operator:n.operator,consensus:n.consensus,runs:n.runs,ports:{rpc:n.rpc,p2p:n.p2p,grpc:n.grpc,eth:n.eth}}));
 if(!failures.length){
  try{for(const p of ports){const s=createServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(p,'127.0.0.1',res);});await new Promise(r=>s.close(r));}report.ports_released=true;}catch(e){report.result='FAIL';report.port_error=String(e);}
 }
 writeFileSync(resolve(stage,'verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));if(report.result!=='PASS')process.exitCode=1;
}
