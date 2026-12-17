const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/signed-account-execution-2026-10-13',hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const prior=JSON.parse(fs.readFileSync('docs/progress/evidence/account-envelope-client-2026-10-13/formal-validation.json'));
const oldSources=['packages/wallet-ui/src/accountEnvelope.ts','packages/wallet-ui/src/accountIntent.ts'];
for(const source of oldSources){const old=prior.sourceBindings.find(x=>x.path===source);assert(old);assert.equal(hash(fs.readFileSync(source,'utf8').replaceAll('\r\n','\n')),old.sha256LF,source);}
for(const c of prior.compiled)assert.equal(hash(fs.readFileSync(c.path)),c.rawSha256,c.path);
const startedAt=new Date().toISOString(),p=spawnSync(process.execPath,['tests/protocol/account-execution-client/run.cjs'],{encoding:null,windowsHide:true,timeout:30000,maxBuffer:1000000});
const r={startedAt,finishedAt:new Date().toISOString(),command:[process.execPath,'tests/protocol/account-execution-client/run.cjs'],actualExitCode:p.status,error:p.error?.code??null,priorValidatedCompiledArtifact:'docs/progress/evidence/account-envelope-client-2026-10-13/formal-validation.json',priorSharedSourceAndCompiledHashesUnchanged:true,repeatedCompiler:false,repeatedOldTests:false};
for(const k of ['stdout','stderr']){const b=p[k]??Buffer.alloc(0),path=`${dir}/client-${k}.raw`;fs.writeFileSync(path,b,{flag:'wx'});r[k]={path,bytes:b.length,rawSha256:hash(b)};}
if(!p.error&&p.status===0){const j=JSON.parse(p.stdout);assert.equal(j.result,'passed');assert.equal(j.packets.length,6);fs.writeFileSync(`${dir}/client-packets.json`,p.stdout,{flag:'wx'});r.result='passed';r.counts=j.counts;r.sourceBindings=j.sourceBindings;}
else r.result='failed';
fs.writeFileSync(`${dir}/client-validation.json`,JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({result:r.result,actualExitCode:r.actualExitCode,counts:r.counts,compiledUnchanged:true}));process.exitCode=r.actualExitCode===0?0:1;
