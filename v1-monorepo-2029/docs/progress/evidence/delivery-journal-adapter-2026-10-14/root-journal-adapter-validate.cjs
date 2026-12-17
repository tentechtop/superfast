const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',out=dir+'/validation-first.json';
assert(!fs.existsSync(out));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const paths=['packages/wallet-ui/src/deliveryJournal.ts','packages/wallet-ui/src/transactionDelivery.ts','packages/wallet-ui/src/index.ts','tsconfig.shared.json','tests/wallet-delivery-journal.test.cjs','docs/protocol-freeze/delivery-journal-adapter-candidate.md','docs/protocol-freeze/transaction-delivery-candidate.md'];
const bindings=()=>paths.map(path=>{const b=fs.readFileSync(path);return {path,bytes:b.length,sha256:sha(b),sha256LF:sha(b.toString('utf8').replaceAll('\r\n','\n'))};});
const report={at:new Date().toISOString(),result:'running',commands:[],sourceBeforeFormat:bindings(),independentReviewer:false,professionalApproval:false,nativeExecuted:false,oldSuitesReplayed:false};
function save(){fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');}
function run(id,args){const r=cp.spawnSync(process.execPath,args,{windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});const row={id,command:process.execPath,args,actualExitCode:r.status,error:r.error?.code??null};for(const key of ['stdout','stderr']){const path=dir+'/'+id+'.'+key+'.raw',b=r[key]??Buffer.alloc(0);fs.writeFileSync(path,b,{flag:'wx'});row[key]={path,bytes:b.length,sha256:sha(b)};}report.commands.push(row);save();console.log(JSON.stringify({id,exit:r.status}));if(r.error||r.status!==0){report.result='failed';report.failedCommand=id;report.bindings=bindings();save();process.exitCode=1;return false;}return true;}
save();
if(!run('format',['node_modules/prettier/bin/prettier.cjs','--write',...paths]))return;
report.bindings=bindings();save();
if(!run('shared-compile',['node_modules/typescript/bin/tsc','-p','tsconfig.shared.json']))return;
if(!run('workspace-types',['node_modules/typescript/bin/tsc','--noEmit']))return;
if(!run('changed-source-lint',['node_modules/eslint/bin/eslint.js','packages/wallet-ui/src/deliveryJournal.ts','packages/wallet-ui/src/transactionDelivery.ts']))return;
if(!run('consumer',['--test','tests/wallet-delivery-journal.test.cjs']))return;
report.result='passed';report.sourceAfter=bindings();assert.deepEqual(report.sourceAfter,report.bindings);
report.loadedCompiledFiles=['.build/shared/wallet-ui/src/deliveryJournal.js','.build/shared/wallet-ui/src/transactionDelivery.js','.build/shared/wallet-ui/src/accountEnvelope.js','.build/shared/wallet-ui/src/accountIntent.js'].map(path=>({path,bytes:fs.statSync(path).size,sha256:sha(fs.readFileSync(path))}));
report.modulePathOverride='none: test has literal require paths and no env module override';save();console.log(JSON.stringify({result:report.result,commands:report.commands.length}));
