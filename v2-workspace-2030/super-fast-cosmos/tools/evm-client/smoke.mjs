import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { request } from 'node:http';
import assert from 'node:assert/strict';
import { Wallet, JsonRpcProvider, ContractFactory, Contract, parseEther, computeAddress, decodeRlp, encodeRlp } from 'ethers';
import solc from 'solc';
import { deployAndVerifyERC20 } from './erc20.mjs';

if (process.platform !== 'win32') throw new Error('Acceptance requires native Windows.');
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const binary = resolve(root, 'bin/superfastd.exe');
const evmID = Date.now();
const chainID = `superfast-local-${evmID}`;
const stage = resolve(root, `../superfast-node/tmp/superfast-stage-cosmos-evm-${evmID}-${randomBytes(3).toString('hex')}`);
mkdirSync(stage); // exclusive creation, never overwrite an existing stage
const home = resolve(stage, 'node1');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const report = { result: 'RUNNING', platform: `${process.platform}/${process.arch}`, chain_name: 'superfast', chain_id: chainID, evm_chain_id: evmID, decimals: 18,
 binary_sha256: createHash('sha256').update(readFileSync(binary)).digest('hex').toUpperCase(), solc: solc.version(), ethers: '6.15.0' };
let child, exit, logs, runs = 0, provider;

function cli(args) {
 const p = spawnSync(binary, [...args, '--home', home], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 8 << 20 });
 if (p.status !== 0) throw new Error(`CLI ${args[0]} failed: ${p.stderr || p.error}`);
 return p.stdout.trim();
}
async function freePort() {
 const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r));
 const p = s.address().port; await new Promise(r => s.close(r)); return p;
}
const ports = [];
while (ports.length < 4) { const p = await freePort(); if (!ports.includes(p)) ports.push(p); }
const [cometPort, p2pPort, grpcPort, ethPort] = ports;
const comet = `http://127.0.0.1:${cometPort}`;
const endpoint = `http://127.0.0.1:${ethPort}`;
const nodeArgs = ['start','--home',home,'--managed','--rpc.laddr',`tcp://127.0.0.1:${cometPort}`,'--p2p.laddr',`tcp://127.0.0.1:${p2pPort}`,'--grpc.address',`127.0.0.1:${grpcPort}`,'--json-rpc.address',`127.0.0.1:${ethPort}`,'--log_no_color'];
const query = args => JSON.parse(cli(['query', ...args, '--node', comet, '--output', 'json']));
const balance = address => BigInt(query(['bank', 'balances', address]).balances.find(c => c.denom === 'asfast')?.amount ?? 0);
async function until(test, label, seconds = 60) {
 const end = Date.now() + seconds * 1000;
 while (Date.now() < end) {
  if (child && child.exitCode !== null) throw new Error(`Node exited: ${logs}`);
  const value = await test(); if (value) return value;
  await sleep(300);
 }
 throw new Error(`Timed out: ${label}`);
}
async function rpc(method, params = [], headers = {}) {
 const response = await fetch(endpoint, { method: 'POST', headers: {'content-type':'application/json', ...headers}, body: JSON.stringify({jsonrpc:'2.0',id:1,method,params}), signal: AbortSignal.timeout(10000) });
 assert.equal(response.status, 200); return response.json();
}
async function start() {
 runs++; logs = '';
 child = spawn(binary, nodeArgs, {cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
 child.stdout.on('data', d => { logs += d; }); child.stderr.on('data', d => { logs += d; });
 exit = new Promise((res,rej) => { child.once('exit', code => res(code)); child.once('error',rej); });
 await until(async () => { try { const s = await (await fetch(`${comet}/status`, {signal:AbortSignal.timeout(1000)})).json(); return Number(s.result.sync_info.latest_block_height) >= 2; } catch { return false; } }, 'initial blocks');
 // On restart Comet exposes the existing height before Ethereum HTTP is bound.
 await until(async () => { try { return BigInt((await rpc('eth_chainId')).result) === BigInt(evmID); } catch { return false; } }, 'Ethereum RPC readiness');
 provider = new JsonRpcProvider(endpoint, undefined, { cacheTimeout: -1, batchMaxCount: 1 }); provider.pollingInterval = 300;
 assert.equal((await provider.getNetwork()).chainId, BigInt(evmID));
}
async function verifyFailedStartupCleanup() {
 const blocker=createServer();await new Promise((res,rej)=>{blocker.once('error',rej);blocker.listen(ethPort,'127.0.0.1',res);});
 const attempted=spawn(binary,nodeArgs,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
 let output='',timer;
 attempted.stdout.on('data',d=>{output+=d;});attempted.stderr.on('data',d=>{output+=d;});
 const exited=new Promise((res,rej)=>{attempted.once('exit',res);attempted.once('error',rej);});
 try {
  const code=await Promise.race([exited,new Promise((_,rej)=>{timer=setTimeout(()=>rej(new Error('Occupied RPC port did not terminate startup')),20000);})]);
  assert.notEqual(code,0);assert.match(output,/bind:|address already in use|Only one usage/i);
 } finally {
  clearTimeout(timer);
  if(attempted.exitCode===null){attempted.stdin.end('shutdown\n');await exited;}
  writeFileSync(resolve(stage,'failed-startup.log'),output);
  await new Promise(res=>blocker.close(res));
 }
 report.startup_failure_cleanup = true;
}
async function stop() {
 if (!child) return;
 if (child.exitCode === null) { child.stdin.end('shutdown\n'); }
 let timer;
 const code = await Promise.race([exit, new Promise((_,rej) => { timer = setTimeout(() => rej(new Error('Graceful shutdown timed out; owned node remains running')),30000); })]).finally(() => clearTimeout(timer));
 writeFileSync(resolve(stage,`node-${runs}.log`),logs);
 child = undefined;
 provider?.destroy(); provider = undefined;
 assert.equal(code,0,`Node failure: ${logs}`);
 assert.match(logs,/graceful shutdown requested/);
}
async function committed(tx) {
 const receipt = await until(() => provider.getTransactionReceipt(tx.hash), 'Ethereum receipt');
 assert.equal(receipt.status,1); return receipt;
}
async function sdkSend(from, to, amount) {
 const sent = JSON.parse(cli(['tx','bank','send',from,to,`${amount}asfast`,'--from','validator','--keyring-backend','test','--chain-id',chainID,'--node',comet,'--fees','250000000000000asfast','--gas','250000','--yes','--output','json']));
 assert.equal(sent.code,0,sent.raw_log);
 const result = await until(async () => { try { return query(['tx',sent.txhash]); } catch { return null; } }, 'Cosmos transfer');
 assert.equal(result.code,0,result.raw_log); return sent.txhash;
}

// Wallets exist in memory only. The CLI validator is also a fresh test-only key.
const wallet = Wallet.createRandom();
const recipient = Wallet.createRandom().address;
try {
 console.log(`Stage: ${stage}`);
 cli(['init','superfast-evm-windows','--chain-id',chainID]);
 cli(['keys','add','validator','--algo','eth_secp256k1','--no-backup','--keyring-backend','test','--output','json']);
 const validator = cli(['keys','show','validator','--address','--keyring-backend','test']);
 const publicRecord = JSON.parse(cli(['keys','show','validator','--keyring-backend','test','--output','json']));
 const publicKey = typeof publicRecord.pubkey === 'string' ? JSON.parse(publicRecord.pubkey) : publicRecord.pubkey;
 const validatorHex = computeAddress(`0x${Buffer.from(publicKey.key,'base64').toString('hex')}`);
 cli(['genesis','add-genesis-account',validator,`${parseEther('1000000')}asfast`]);
 cli(['genesis','add-genesis-account',wallet.address,`${parseEther('100')}asfast`]);
 cli(['genesis','gentx','validator',`${parseEther('100000')}asfast`,'--chain-id',chainID,'--keyring-backend','test']);
 cli(['genesis','collect-gentxs']); cli(['genesis','validate-genesis']);
 // Fail early if local config attempts to change the signed replay domain.
 const appPath = resolve(home,'config/app.toml'); const originalConfig = readFileSync(appPath,'utf8');
 writeFileSync(appPath,originalConfig.replace(/evm-chain-id\s*=\s*\d+/,`evm-chain-id = ${evmID+1}`));
 const mismatched = spawnSync(binary,['start','--home',home,'--managed'],{encoding:'utf8',windowsHide:true,timeout:10000});
 assert.notEqual(mismatched.status,0); assert.match(mismatched.stderr,/must match genesis/);
 writeFileSync(appPath,originalConfig); report.chain_id_mismatch_rejected = true;
 await start();
 const stakingParams=query(['staking','params']).params;
 const slashingParams=query(['slashing','params']).params;
 const operators=query(['staking','validators']).validators;
 const initialOperator=operators.find(v=>v.description.moniker==='superfast-evm-windows');
 assert.ok(initialOperator);assert.equal(initialOperator.status,'BOND_STATUS_BONDED');
 assert.equal(stakingParams.bond_denom,'asfast');assert.equal(stakingParams.max_validators,100);
 report.validator_parameters={staking:stakingParams,slashing:slashingParams,
  initial_validator:initialOperator,consensus_power_reduction_asfast:'1000000000000000000',
  test_self_delegation_is_admission_minimum:false,double_sign_evidence_module_enabled:true};
 const blockFilter = (await rpc('eth_newBlockFilter')).result;
 const pendingFilter = (await rpc('eth_newPendingTransactionFilter')).result;
 assert.ok(blockFilter); assert.ok(pendingFilter);
 const sender = wallet.connect(provider);
 assert.equal(await provider.getBalance(wallet.address),parseEther('100'));
 assert.equal(balance(wallet.address),parseEther('100'));
 assert.deepEqual((await rpc('eth_accounts')).result,[]);
 assert.match((await rpc('web3_clientVersion')).result,/^superfast\/0\.3\.0-dev\//);
 assert.equal((await rpc('web3_sha3',['0x'])).result,'0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
 report.web3_name_hash_verified = true;
 for (const method of ['eth_sign','eth_sendTransaction','eth_signTransaction','personal_unlockAccount','debug_traceTransaction']) {
  assert.equal((await rpc(method,[])).error.code,-32601);
 }
 for (const headers of [{host:'evil.example'},{origin:'https://evil.example'}]) {
	  const status = await new Promise((res,rej) => {
	   const req=request(endpoint,{method:'POST',headers:{'content-type':'application/json',...headers}},response=>{response.resume();res(response.statusCode);});
	   req.on('error',rej);req.end('{}');
	  }); assert.equal(status,403);
 }
 report.rpc_wallet_methods_disabled = true; report.host_origin_rejected = true;
 const tiny = 1n; const startBalance = await provider.getBalance(wallet.address);
 const legacy = await sender.sendTransaction({to:recipient,value:tiny,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 const legacyReceipt = await committed(legacy);
 assert.ok((await rpc('eth_getFilterChanges',[pendingFilter])).result.includes(legacy.hash));
 assert.ok((await rpc('eth_getFilterChanges',[blockFilter])).result.length > 0);
 assert.equal(await provider.getBalance(recipient),tiny); assert.equal(balance(recipient),tiny);
 assert.equal(startBalance - await provider.getBalance(wallet.address),tiny + legacyReceipt.gasUsed * legacyReceipt.gasPrice);
 report.one_asfast_transfer = legacy.hash; report.exact_fee_deduction = true;
 const dynamic = await sender.sendTransaction({to:recipient,value:parseEther('1'),type:2,gasLimit:21000,maxFeePerGas:3_000_000_000n,maxPriorityFeePerGas:1_000_000_000n});
 await committed(dynamic); report.eip1559_transfer = dynamic.hash;
 const nonce = await provider.getTransactionCount(wallet.address);
 const wrongChain = await wallet.signTransaction({to:recipient,value:1n,nonce,chainId:evmID+1,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 assert.ok((await rpc('eth_sendRawTransaction',[wrongChain])).error);
 const unprotected = await wallet.signTransaction({to:recipient,value:1n,nonce,chainId:0,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 assert.ok((await rpc('eth_sendRawTransaction',[unprotected])).error);
 const zeroFee = await wallet.signTransaction({to:recipient,value:1n,nonce,chainId:evmID,type:0,gasLimit:21000,gasPrice:0});
 assert.ok((await rpc('eth_sendRawTransaction',[zeroFee])).error);
 const validNext = await wallet.signTransaction({to:recipient,value:1n,nonce,chainId:evmID,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 const corrupted = decodeRlp(validNext); corrupted[7] = '0x'; // invalid ECDSA r = 0
 const badSignature = await rpc('eth_sendRawTransaction',[encodeRlp(corrupted)]);
 assert.match(JSON.stringify(badSignature.error),/signature|sender|recover|invalid transaction/i);
 const tooMuch = await wallet.signTransaction({to:recipient,value:parseEther('10000'),nonce,chainId:evmID,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 assert.match(JSON.stringify((await rpc('eth_sendRawTransaction',[tooMuch])).error),/insufficient|balance|funds/i);
 const replay = await wallet.signTransaction({to:recipient,value:tiny,nonce:0,chainId:evmID,type:0,gasLimit:21000,gasPrice:2_000_000_000n});
 assert.ok((await rpc('eth_sendRawTransaction',[replay])).error);
 assert.equal(await provider.getTransactionCount(wallet.address),nonce);
 report.wrong_chain_rejected = true; report.unprotected_rejected = true; report.zero_evm_fee_rejected = true; report.replay_rejected = true;
 report.invalid_signature_rejected = true; report.insufficient_funds_rejected = true;
 const source = readFileSync(resolve(here,'Counter.sol'),'utf8');
 const compiled = JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources:{'Counter.sol':{content:source}},settings:{evmVersion:'prague',optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
 assert.equal((compiled.errors ?? []).filter(e => e.severity === 'error').length,0,JSON.stringify(compiled.errors));
 const artifact = compiled.contracts['Counter.sol'].Counter;
 writeFileSync(resolve(stage,'Counter.json'),JSON.stringify(artifact,null,2));
 const factory = new ContractFactory(artifact.abi,artifact.evm.bytecode.object,sender);
 const contract = await factory.deploy(7n);
 await committed(contract.deploymentTransaction());
 const address = await contract.getAddress(); assert.notEqual(await provider.getCode(address),'0x');
 assert.equal(await contract.value(),7n);
 const huge = (1n<<200n) + 123456789n;
 const logFilter = (await rpc('eth_newFilter',[{address,fromBlock:'latest'}])).result;
 assert.ok(logFilter);
 const update = await contract.set(huge); const updated = await committed(update);
 assert.equal(await contract.value(),huge); assert.equal(BigInt(await provider.getStorage(address,0)),huge);
 const eventLogs = await provider.getLogs({address,fromBlock:updated.blockNumber,toBlock:updated.blockNumber});
 assert.equal(eventLogs.length,1); assert.equal(contract.interface.parseLog(eventLogs[0]).args[1],huge);
 assert.equal((await rpc('eth_getFilterChanges',[logFilter])).result.length,1);
 assert.equal((await rpc('eth_uninstallFilter',[pendingFilter])).result,true);
 report.block_pending_log_filters = true;
 await assert.rejects(() => contract.fail());
 const revertTx = await sender.sendTransaction({to:address,data:contract.interface.encodeFunctionData('fail'),gasLimit:100000});
 const reverted = await until(() => provider.getTransactionReceipt(revertTx.hash),'revert receipt');
 assert.equal(reverted.status,0); assert.equal(await contract.value(),huge);
 const beforeFailure = await provider.getBalance(wallet.address);
 const beforeFailureNonce = await provider.getTransactionCount(wallet.address);
 const outOfGasTx = await sender.sendTransaction({to:address,data:contract.interface.encodeFunctionData('set',[999n]),gasLimit:22000});
 const exhausted = await until(() => provider.getTransactionReceipt(outOfGasTx.hash),'out-of-gas receipt');
 assert.equal(exhausted.status,0); assert.equal(await contract.value(),huge);
 assert.equal(beforeFailure - await provider.getBalance(wallet.address),exhausted.gasUsed * exhausted.gasPrice);
 assert.equal(await provider.getTransactionCount(wallet.address),beforeFailureNonce + 1);
 report.out_of_gas_atomicity = true; report.failed_tx_fee_nonce_verified = true;
 report.contract = address; report.deploy_tx = contract.deploymentTransaction().hash; report.storage_update_tx = update.hash;
 report.event_logs = true; report.revert_receipt = revertTx.hash; report.stored_uint256 = huge.toString();
 const beforeNative = await provider.getBalance(wallet.address);
 const nativeNonce = await provider.getTransactionCount(validatorHex);
 report.cosmos_to_evm_tx = await sdkSend(validator,wallet.address,1234567890123456789n);
 assert.equal(await provider.getTransactionCount(validatorHex),nativeNonce+1);
 report.shared_cosmos_evm_nonce = true;
 assert.equal(await provider.getBalance(wallet.address),beforeNative + 1234567890123456789n);
 assert.equal(balance(wallet.address),await provider.getBalance(wallet.address));
 console.log('Deploying and exercising OpenZeppelin ERC20 on the Windows node...');
 const erc20=await deployAndVerifyERC20({provider,sender,recipient,stage,committed,until});
 report.erc20=erc20.report;
 const finalRecipient = await provider.getBalance(recipient);
 const finalSender = await provider.getBalance(wallet.address);
 const finalNonce = await provider.getTransactionCount(wallet.address);
 const supply = query(['bank','total']).supply;
 assert.equal(supply.length,1); assert.equal(supply[0].denom,'asfast'); assert.equal(BigInt(supply[0].amount),parseEther('1000100'));
 report.total_supply_asfast = supply[0].amount;
 const stopHeight = await provider.getBlockNumber(); await stop();
 // Changing both files must not let an existing database acquire a new replay domain.
 const genesisPath=resolve(home,'config/genesis.json'); const originalGenesis=readFileSync(genesisPath,'utf8');
 try {
  writeFileSync(appPath,originalConfig.replace(/evm-chain-id\s*=\s*\d+/,`evm-chain-id = ${evmID+1}`));
  const altered=JSON.parse(originalGenesis);altered.chain_id=`superfast-local-${evmID+1}`;
  writeFileSync(genesisPath,JSON.stringify(altered));
  const rejected=spawnSync(binary,['start','--home',home,'--managed'],{encoding:'utf8',windowsHide:true,timeout:10000});
  assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/stored in node database/);
 } finally {writeFileSync(appPath,originalConfig);writeFileSync(genesisPath,originalGenesis);}
 report.persisted_chain_identity_enforced = true;
 await verifyFailedStartupCleanup();
 await start();
 await until(async () => (await provider.getBlockNumber()) > stopHeight,'continued blocks');
 const restored = new Contract(address,artifact.abi,provider);
 await erc20.verifyAfterRestart(provider);
 assert.equal(await restored.value(),huge);
 assert.equal(await provider.getBalance(recipient),finalRecipient); assert.equal(await provider.getBalance(wallet.address),finalSender);
 assert.equal(await provider.getTransactionCount(wallet.address),finalNonce);
 assert.equal((await provider.getTransactionReceipt(update.hash)).status,1);
 assert.equal((await provider.getLogs({address,fromBlock:updated.blockNumber,toBlock:updated.blockNumber})).length,1);
 const restartedReplay=await rpc('eth_sendRawTransaction',[replay]);
 assert.match(JSON.stringify(restartedReplay.error),/nonce|sequence/i);
 assert.equal(await provider.getTransactionCount(wallet.address),finalNonce);
 assert.equal(await provider.getBalance(wallet.address),finalSender);
 assert.equal(await provider.getBalance(recipient),finalRecipient);
 report.replay_after_restart_rejected = true;
 report.restart_height = await provider.getBlockNumber(); report.restart_persistence = true;
 await stop();
 for (const port of ports) { const s=createServer(); await new Promise((res,rej)=>{s.once('error',rej);s.listen(port,'127.0.0.1',res);}); await new Promise(r=>s.close(r)); }
 report.ports_released = true; report.graceful_shutdowns = runs; report.result = 'PASS';
 writeFileSync(resolve(stage,'verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
} finally { await stop(); }
