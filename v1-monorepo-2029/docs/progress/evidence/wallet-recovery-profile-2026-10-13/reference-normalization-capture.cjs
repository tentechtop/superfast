/** Actual incremental public normalization facts; prior cases are not replayed. */
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/wallet-recovery-profile-2026-10-13';
const python='C:/Users/hcg/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';
const script='tests/vectors/wallet/wallet_recovery_reference.py',corpus='tests/vectors/wallet/wallet-recovery-v0.1.json';
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const paths=[script,'docs/protocol-freeze/wallet-recovery-profile-candidate.md','tests/vectors/wallet/official-bip39-english-v0.1.json','tests/protocol/wallet-recovery-candidate/english.txt','tests/vectors/transactions/account_proof_reference.py'];
const sourceBindings=paths.map(path=>({path,bytes:fs.statSync(path).size,rawSha256:hash(fs.readFileSync(path))}));
assert.equal(sourceBindings[1].rawSha256,'d623a10f561e595fba643061b9bea48e568598892f720c9fe3c4fccba8958a1c');
const before=JSON.parse(fs.readFileSync(corpus,'utf8'));assert.equal(before.cases.length,88);assert.equal(before.relations.length,6);assert.equal(before.officialAnchors.length,24);
const command=[python,'-B',script,'--extend-normalization'],startedAt=new Date().toISOString();
const p=spawnSync(python,command.slice(1),{cwd:process.cwd(),encoding:null,windowsHide:true,timeout:120000,maxBuffer:2000000});
const report={format:'superfast.f8.wallet-recovery-normalization-command.v1',command,startedAt,finishedAt:new Date().toISOString(),actualExitCode:p.status,error:p.error?.message??null,sourceBindings,helper:{path:__filename,rawSha256:hash(fs.readFileSync(__filename))}};
for(const stream of ['stdout','stderr']){const raw=p[stream]??Buffer.alloc(0),path=`${dir}/reference-normalization.${stream}.raw`;fs.writeFileSync(path,raw,{flag:'wx'});report[stream]={path,bytes:raw.length,rawSha256:hash(raw)};}
try{report.result=JSON.parse(p.stdout?.toString()??'');}catch{report.result=null;}
report.sourceStable=sourceBindings.every(b=>hash(fs.readFileSync(b.path))===b.rawSha256);
if(p.status===0){const after=JSON.parse(fs.readFileSync(corpus,'utf8'));report.oldObjectsPreserved=JSON.stringify(after.cases.slice(0,88))===JSON.stringify(before.cases)&&JSON.stringify(after.relations.slice(0,6))===JSON.stringify(before.relations)&&JSON.stringify(after.officialAnchors)===JSON.stringify(before.officialAnchors);const snapshot=`${dir}/corpus-normalization-generated.snapshot`;fs.writeFileSync(snapshot,fs.readFileSync(corpus),{flag:'wx'});report.generatedCorpusSnapshot={path:snapshot,bytes:fs.statSync(snapshot).size,rawSha256:hash(fs.readFileSync(snapshot))};}
fs.writeFileSync(`${dir}/reference-normalization.json`,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({actualExitCode:report.actualExitCode,result:report.result?.result,counts:report.result?.counts,sourceStable:report.sourceStable,oldObjectsPreserved:report.oldObjectsPreserved}));
assert.equal(p.error,undefined);assert.equal(p.status,0);assert.equal(report.result?.result,'passed');assert(report.sourceStable);assert(report.oldObjectsPreserved);
