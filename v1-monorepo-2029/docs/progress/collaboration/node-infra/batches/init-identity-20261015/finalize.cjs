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
const previous=read(path.join(__dirname,'../known-halt-20261015/source-manifest.json')).current;
if(!previous.every(f=>baseline.some(b=>b.path===f.path&&b.rawSha256===f.rawSha256)))throw Error('previous delivered runtime mismatch');
const current=manifest([path.join(root,'native/node-runtime')]);
const changes=current.map(f=>{const old=baseline.find(b=>b.path===f.path);return{...f,oldRawSha256:old?.rawSha256||null,change:old?'modified':'added'}}).filter(f=>f.oldRawSha256!==f.rawSha256);
for(const f of previous)if(!current.some(c=>c.path===f.path))changes.push({path:f.path,oldRawSha256:f.rawSha256,rawSha256:null,change:'deleted'});
fs.writeFileSync(path.join(__dirname,'changes.json'),JSON.stringify({baselineMatchesPreviousDeliveredRuntime:true,previousRuntimeFiles:previous.length,archivedBaselineFiles:baseline.length,changes},null,2)+'\n');
const original=read(path.join(__dirname,'../known-halt-20261015/protected-source-check.json'));
const protectedFiles=original.files.map(f=>({path:f.path,expectedRawSha256:f.expectedRawSha256,actualRawSha256:hash(fs.readFileSync(path.resolve(root,f.path)))}));
if(!protectedFiles.every(f=>f.actualRawSha256===f.expectedRawSha256))throw Error('protected dependency/reference changed');
fs.writeFileSync(path.join(__dirname,'protected-source-check.json'),JSON.stringify({allUnchanged:true,files:protectedFiles},null,2)+'\n');
const counts={};
for(const [name,file]of [['boot','linux-boot-new-and-affected'],['recovery','linux-recovery-new-and-affected'],['host','linux-host-affected']]){
 const s=fs.readFileSync(path.join(run,file+'.stdout.raw'),'utf8');
 counts[name]={topLevel:(s.match(/^--- PASS:/gm)||[]).length,includingSubtests:(s.match(/^\s*--- PASS:/gm)||[]).length,failed:(s.match(/^\s*--- FAIL:/gm)||[]).length,skipped:(s.match(/^\s*--- SKIP:/gm)||[]).length};
 if(counts[name].failed)throw Error('failed consumer');
}
const processResult=read(path.join(run,'linux-process-init-recovery.stdout.raw'));
const actual={startupAcks:processResult.actualStartupAcks,refusals:processResult.actualRefusals,actualSIGKILLs:processResult.actualSIGKILLs,initializationCutPoints:processResult.cuts.length,sameIdentityRecoveries:processResult.cuts.filter(c=>c.result==='same_identity').length,uncertainCutRefusals:processResult.cuts.filter(c=>c.result==='refused').length,haltAckThenSIGKILL:processResult.haltAck.event==='halt_durable_ack'};
const commands=read(path.join(run,'validation.json')).commands;if(commands.some(c=>c.exitCode!==0))throw Error('command failure');
const validation={batch:'NODE-INFRA-INIT-IDENTITY-20261015',stage:'ready_for_review',at:new Date().toISOString(),run:latest,commandsPassed:commands.length,counts,actualCLI:actual,executedSourcesUnchanged:true,previousDeliveredRuntimeArchivedExactly:true,protectedOriginalFilesUnchanged:protectedFiles.length,scope:'Local initialization identity and conservative process recovery only; no production chain or complete recovery',notRun:['legacy format migration','race (existing Linux host lacks Go/C toolchain)','physical power loss','disk-full/device faults','Android/iOS node host','independent engineering review','named professional review'],unresolved:['pre-intent/partial/engine-without-first-record images remain refused','first development enrollment interrupted after completed boot','durable memory of failed/unknown I/O','all-local-anchor rollback/deletion/clone and external freshness','complete F1-F8/security/stage dependencies/P2P']};
fs.writeFileSync(path.join(__dirname,'validation.json'),JSON.stringify(validation,null,2)+'\n');
const statusFile=path.join(root,'docs/progress/collaboration/node-infra/status.json'),status=read(statusFile);
Object.assign(status,{stage:'ready_for_review',updatedAt:validation.at,validation:path.relative(root,path.join(__dirname,'validation.json')).replaceAll('\\','/'),sourceManifest:path.relative(root,path.join(__dirname,'source-manifest.json')).replaceAll('\\','/'),changes:path.relative(root,path.join(__dirname,'changes.json')).replaceAll('\\','/'),result:{...counts,actualCLI:actual,originalModulesUnchanged:true},platformRuntimePaths:{linuxRetained:latest.linux,backgroundProcesses:'none'},sharedFileChangeRequests:[{paths:['package.json','scripts/check.mjs','.github/workflows/foundation.yml'],request:'Integrator alone: after exact-version review, add current Linux init-identity lifecycle/cut-point/HALT and affected recovery/host checks; keep old batch scripts paired with archived source. No Windows delivery.'},{paths:['docs/progress/current.json','docs/progress/SESSION_LOG.md','docs/progress/source-snapshot.json','docs/progress/NEXT_TASK.md','docs/progress/MILESTONES.md'],request:'Integrator alone: record limited local identity candidate and actual evidence, preserve legacy migration, unknown-write/freshness/professional/full-freeze/stage gates.'}]});
fs.writeFileSync(statusFile,JSON.stringify(status,null,2)+'\n');
const check=cp.spawnSync(process.execPath,['scripts/handoff.mjs','check'],{cwd:root,encoding:'utf8'});
for(const stream of ['stdout','stderr'])fs.writeFileSync(path.join(__dirname,'closing-handoff-check.'+stream+'.raw'),check[stream]||'');
fs.writeFileSync(path.join(__dirname,'closing-handoff-check.json'),JSON.stringify({exitCode:check.status,globalSyncPerformed:false},null,2)+'\n');
const delivery=manifest(['begin.cjs','contract.md','failures.md','prepare-verifier.cjs','process_test.py','verify.cjs','finalize.cjs','handoff.md'].map(n=>path.join(__dirname,n)));
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify({at:validation.at,current,delivery},null,2)+'\n');
fs.copyFileSync(path.join(__dirname,'handoff.md'),path.join(root,'docs/progress/collaboration/node-infra/handoff.md'));
console.log(JSON.stringify({commands:commands.length,counts,actual,previousRuntimeFiles:previous.length,currentRuntimeFiles:current.length,protected:protectedFiles.length,modified:changes.filter(f=>f.change==='modified').length,added:changes.filter(f=>f.change==='added').length,deleted:changes.filter(f=>f.change==='deleted').length,closingGlobalCheckExit:check.status}));
