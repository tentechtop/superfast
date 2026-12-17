const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
const mode=process.argv[2];if(!['first','fixed'].includes(mode))throw Error('mode');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',path=dir+'/cancellation-'+mode+'.json';
if(fs.existsSync(path))throw Error('exists');const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const files=['packages/wallet-ui/src/deliveryJournal.ts','tests/wallet-delivery-journal-cancellation.test.cjs','.build/shared/wallet-ui/src/deliveryJournal.js'];
const sources=files.map((p,i)=>{const b=fs.readFileSync(p),snapshot=dir+'/cancel-'+mode+'-'+i+'.snapshot';fs.writeFileSync(snapshot,b,{flag:'wx'});return{path:p,snapshot,bytes:b.length,sha256:sha(b)};});
const r=cp.spawnSync(process.execPath,['--test','tests/wallet-delivery-journal-cancellation.test.cjs'],{windowsHide:true,timeout:30000});
const streams={};for(const key of ['stdout','stderr']){const p=dir+'/cancel-'+mode+'.'+key+'.raw',b=r[key]??Buffer.alloc(0);fs.writeFileSync(p,b,{flag:'wx'});streams[key]={path:p,bytes:b.length,sha256:sha(b)};}
fs.writeFileSync(path,JSON.stringify({at:new Date().toISOString(),command:process.execPath,args:['--test','tests/wallet-delivery-journal-cancellation.test.cjs'],actualExitCode:r.status,error:r.error?.code??null,sources,...streams,expectedExitCode:mode==='first'?1:0,nativeExecuted:false,independentReview:false},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({mode,actualExitCode:r.status}));if(r.status!==(mode==='first'?1:0)||r.error)process.exitCode=1;
