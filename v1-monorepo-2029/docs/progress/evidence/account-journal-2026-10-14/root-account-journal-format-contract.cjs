const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
const dir='docs/progress/evidence/account-journal-2026-10-14',path='docs/protocol-freeze/account-journal-candidate.md',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const before=fs.readFileSync(path);fs.writeFileSync(dir+'/contract-before-format.snapshot',before,{flag:'wx'});
const args=['node_modules/prettier/bin/prettier.cjs','--write',path],r=cp.spawnSync(process.execPath,args,{windowsHide:true,timeout:30000});
const streams={};for(const k of ['stdout','stderr']){const p=dir+'/contract-format.'+k+'.raw',b=r[k]??Buffer.alloc(0);fs.writeFileSync(p,b,{flag:'wx'});streams[k]={path:p,bytes:b.length,sha256:sha(b)};}
const after=fs.readFileSync(path);fs.writeFileSync(dir+'/contract-formatted.snapshot',after,{flag:'wx'});
fs.writeFileSync(dir+'/contract-format.json',JSON.stringify({at:new Date().toISOString(),command:process.execPath,args,actualExitCode:r.status,error:r.error?.code??null,source:path,beforeSha256:sha(before),afterSha256:sha(after),...streams},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({exit:r.status,sha256:sha(after)}));if(r.status!==0||r.error)process.exitCode=1;
