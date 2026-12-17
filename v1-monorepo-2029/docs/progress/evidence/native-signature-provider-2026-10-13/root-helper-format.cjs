const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/native-signature-provider-2026-10-13',fp='tests/vectors/wallet/native-signature-provider-v0.1.json',hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const before=fs.readFileSync(fp);fs.writeFileSync(`${dir}/pre-format-facts.json.snapshot`,before,{flag:'wx'});
const args=['node_modules/prettier/bin/prettier.cjs','--write','--ignore-path','.build/empty-prettier-ignore','docs/protocol-freeze/native-signature-provider-candidate.md','tests/native/secp256k1-provider/provider-lock.json','tests/native/secp256k1-provider/interop.cjs',fp];
const r={startedAt:new Date().toISOString(),command:[process.execPath,...args],result:'failed'};
const p=spawnSync(process.execPath,args,{encoding:null,windowsHide:true});r.actualExitCode=p.status;r.finishedAt=new Date().toISOString();
for(const k of ['stdout','stderr']){const b=p[k]??Buffer.alloc(0),file=`${dir}/pre-format.${k}.raw`;fs.writeFileSync(file,b,{flag:'wx'});r[k]={path:file,bytes:b.length,rawSha256:hash(b)};}
try{assert.equal(p.status,0);const after=fs.readFileSync(fp);assert.deepEqual(JSON.parse(after),JSON.parse(before));r.factsFormattingOnly={beforeRawSha256:hash(before),afterRawSha256:hash(after),completeParsedEquality:true,mathOrOldSuiteReplay:false};r.result='passed';}catch(e){r.error=e.stack;}
fs.writeFileSync(`${dir}/pre-format.json`,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({result:r.result,factsFormattingOnly:r.factsFormattingOnly}));process.exitCode=r.result==='passed'?0:1;
