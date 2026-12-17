const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../../../../../..'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
function files(p){return fs.statSync(p).isDirectory()?fs.readdirSync(p).sort().flatMap(n=>files(path.join(p,n))):[p]}
function manifest(paths){return paths.flatMap(files).map(p=>{const b=fs.readFileSync(p);return{path:path.relative(root,p).replaceAll('\\','/'),bytes:b.length,rawSha256:hash(b)}})}
const latest=read(path.join(__dirname,'latest-validation.json')),run=path.join(root,latest.log);
const executed=read(path.join(run,'execution-source-manifest.json'));
for(const f of executed)if(hash(fs.readFileSync(path.join(root,f.path)))!==f.rawSha256)throw Error('executed source drift: '+f.path);
const baseline=read(path.join(__dirname,'baseline-manifest.json'));
for(const f of baseline)if(hash(fs.readFileSync(path.join(__dirname,'source-before',f.path)))!==f.rawSha256)throw Error('archived bytes changed: '+f.path);
const previous=read(path.join(__dirname,'../signed-state-recovery-20261015/source-manifest.json')).current;
const oldRuntime=previous.filter(f=>f.path.startsWith('native/node-runtime/'));
const baselineMatchesPrevious=oldRuntime.every(f=>baseline.some(b=>b.path===f.path&&b.rawSha256===f.rawSha256));
if(!baselineMatchesPrevious)throw Error('baseline does not match previous delivered runtime');
const current=manifest([path.join(root,'native/node-runtime')]);
const changes=current.map(f=>{const old=baseline.find(b=>b.path===f.path);return{...f,oldRawSha256:old?.rawSha256||null,change:old?'modified':'added'}}).filter(f=>f.oldRawSha256!==f.rawSha256);
fs.writeFileSync(path.join(__dirname,'changes.json'),JSON.stringify({baselineMatchesPreviousDeliveredRuntime:baselineMatchesPrevious,previousRuntimeFiles:oldRuntime.length,archivedBaselineFiles:baseline.length,changes},null,2)+'\n');
const original=read(path.join(__dirname,'../signed-state-recovery-20261015/protected-source-check.json'));
const protectedFiles=original.files.map(f=>{const actual=hash(fs.readFileSync(path.resolve(root,f.path)));return{path:f.path,expectedRawSha256:f.expectedRawSha256,actualRawSha256:actual}});
const unchanged=protectedFiles.every(f=>f.actualRawSha256===f.expectedRawSha256);
fs.writeFileSync(path.join(__dirname,'protected-source-check.json'),JSON.stringify({allUnchanged:unchanged,files:protectedFiles},null,2)+'\n');
if(!unchanged)throw Error('protected dependency/reference changed');
const counts={};
for(const [name,file]of [['boot','linux-boot-new-and-affected'],['recovery','linux-recovery-new-and-affected'],['host','linux-host-affected']]){
 const s=fs.readFileSync(path.join(run,file+'.stdout.raw'),'utf8');
 counts[name]={topLevel:(s.match(/^--- PASS:/gm)||[]).length,includingSubtests:(s.match(/^\s*--- PASS:/gm)||[]).length,failed:(s.match(/^\s*--- FAIL:/gm)||[]).length,skipped:(s.match(/^\s*--- SKIP:/gm)||[]).length};
}
const processResult=read(path.join(run,'linux-process-halt-recovery.stdout.raw'));
const actual={startupAcks:processResult.actualStartupAcks,refusals:processResult.actualRefusals,haltAckThenSIGKILL:processResult.haltAckCut.event.event==='halt_durable_ack',normalUncleanRestart:true};
const commands=read(path.join(run,'validation.json')).commands;
if(commands.some(c=>c.exitCode!==0))throw Error('command failure');
const validation={batch:'NODE-INFRA-KNOWN-HALT-20261015',stage:'ready_for_review',at:new Date().toISOString(),run:latest,commandsPassed:commands.length,counts,actualCLI:actual,executedSourcesUnchanged:true,previousDeliveredRuntimeArchivedExactly:baselineMatchesPrevious,protectedOriginalFilesUnchanged:protectedFiles.length,scope:'Acknowledged local known-history HALT only; not complete recovery or production funds',notRun:['race (Linux host has no Go/C toolchain)','physical power loss','disk-full/device fault','Android/iOS node host','independent engineering review','named professional review'],unresolved:['first initialization before boot metadata','unknown writes/failing HALT without a surviving marker','whole-directory rollback/clone/external freshness','other known I/O/internal/resource failures','complete F1-F8 and P2P prerequisites']};
fs.writeFileSync(path.join(__dirname,'validation.json'),JSON.stringify(validation,null,2)+'\n');
const statusFile=path.join(root,'docs/progress/collaboration/node-infra/status.json');
const status=read(statusFile);
Object.assign(status,{stage:'ready_for_review',updatedAt:validation.at,validation:path.relative(root,path.join(__dirname,'validation.json')).replaceAll('\\','/'),sourceManifest:path.relative(root,path.join(__dirname,'source-manifest.json')).replaceAll('\\','/'),changes:path.relative(root,path.join(__dirname,'changes.json')).replaceAll('\\','/'),result:{...counts,actualCLI:actual,originalModulesUnchanged:true},platformRuntimePaths:{linuxRetained:latest.linux,backgroundProcesses:'none'},sharedFileChangeRequests:[{paths:['package.json','scripts/check.mjs','.github/workflows/foundation.yml'],request:'Integrator alone: after exact-version review, run new HALT and changed history-refusal/host consumers plus process ACK-to-SIGKILL case on Linux. Do not reuse old permissive repair-then-start expectation or reopen Windows delivery.'},{paths:['docs/progress/current.json','docs/progress/SESSION_LOG.md','docs/progress/source-snapshot.json','docs/progress/NEXT_TASK.md','docs/progress/MILESTONES.md'],request:'Integrator alone: record limited acknowledged known-history HALT candidate and exact evidence. Preserve first-init/unknown-write/freshness/full-freeze/professional and stage gates.'}]});
fs.writeFileSync(statusFile,JSON.stringify(status,null,2)+'\n');
const check=cp.spawnSync(process.execPath,['scripts/handoff.mjs','check'],{cwd:root,encoding:'utf8'});
for(const stream of ['stdout','stderr'])fs.writeFileSync(path.join(__dirname,'closing-handoff-check.'+stream+'.raw'),check[stream]||'');
fs.writeFileSync(path.join(__dirname,'closing-handoff-check.json'),JSON.stringify({exitCode:check.status,globalSyncPerformed:false},null,2)+'\n');
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify({at:validation.at,current,delivery:manifest(['begin.cjs','plan.md','process_test.py','verify.cjs','finalize.cjs','handoff.md'].map(n=>path.join(__dirname,n)))},null,2)+'\n');
console.log(JSON.stringify({commands:commands.length,counts,actual,protected:protectedFiles.length,previousRuntimeFiles:oldRuntime.length,modified:changes.filter(f=>f.change==='modified').length,added:changes.filter(f=>f.change==='added').length,closingGlobalCheckExit:check.status}));
