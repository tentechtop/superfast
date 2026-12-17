const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',out=dir+'/incremental-validation.json';assert(!fs.existsSync(out));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const paths=['packages/wallet-ui/src/deliveryJournal.ts','tests/wallet-delivery-journal-cancellation.test.cjs','docs/protocol-freeze/delivery-journal-adapter-candidate.md'];
const bind=()=>paths.map(path=>{const b=fs.readFileSync(path);return{path,bytes:b.length,sha256:sha(b),sha256LF:sha(b.toString('utf8').replaceAll('\r\n','\n'))};});
const report={at:new Date().toISOString(),commands:[],result:'running',nativeExecuted:false,old61Replayed:false,independentReview:false};const save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
function run(id,args){const r=cp.spawnSync(process.execPath,args,{windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});const c={id,command:process.execPath,args,actualExitCode:r.status,error:r.error?.code??null};for(const key of ['stdout','stderr']){const path=dir+'/incremental-'+id+'.'+key+'.raw',b=r[key]??Buffer.alloc(0);fs.writeFileSync(path,b,{flag:'wx'});c[key]={path,bytes:b.length,sha256:sha(b)};}report.commands.push(c);save();console.log(JSON.stringify({id,exit:r.status}));assert(!r.error);assert.equal(r.status,0,id);}
save();run('format',['node_modules/prettier/bin/prettier.cjs','--write',...paths]);report.bindings=bind();save();
run('compile',['node_modules/typescript/bin/tsc','-p','tsconfig.shared.json']);
report.compiledBeforeNewRegression={path:'.build/shared/wallet-ui/src/deliveryJournal.js',sha256:sha(fs.readFileSync('.build/shared/wallet-ui/src/deliveryJournal.js'))};save();
run('lint',['node_modules/eslint/bin/eslint.js','packages/wallet-ui/src/deliveryJournal.ts']);
run('new-regression',['.build/journal-adapter-cancel-check.cjs','fixed']);
report.sourceAfter=bind();assert.deepEqual(report.sourceAfter,report.bindings);report.result='passed';save();console.log(JSON.stringify({result:'passed',newRegression:1,old61Replayed:false}));
