const fs=require('fs'),path=require('path'),crypto=require('crypto');
const root='docs/progress/collaboration/node-infra/reviews/custody-host-cross-author-20261016';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const save=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');};
const closurePath='docs/progress/evidence/native-custody-host-2026-10-16/closure.json';
const closureBytes=fs.readFileSync(closurePath);
if(sha(closureBytes)!=='336913b311144b053a81a50988b38a0698ae926346a49d05e8bcf8b1f569845c')throw Error('closure drift');
const closure=JSON.parse(closureBytes),preimagePath='docs/progress/evidence/native-custody-publication-2026-10-16/preimages.json';
const preimages=JSON.parse(fs.readFileSync(preimagePath,'utf8'));
if(fs.existsSync(root+'/source-lock.json'))throw Error('lock already exists; do not replace');
for(const file of ['status.json','handoff.md'])fs.copyFileSync('docs/progress/collaboration/node-infra/'+file,root+'/previous-'+file);
const source=[];
for(const [group,rows] of [['sources',closure.sources],['reused',closure.reused]])for(const row of rows){
 const candidates=[...preimages.filter(x=>x.path===row.path&&x.sha256===row.sha256).map(x=>x.snapshot),row.path];
 const from=candidates.find(p=>fs.existsSync(p)&&sha(fs.readFileSync(p))===row.sha256);
 if(!from){source.push({...row,group,status:'excluded_missing_exact_bytes'});continue;}
 const dest=root+'/locked-source/'+row.path;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(from,dest);
 source.push({...row,group,status:'locked',from,lockedPath:dest,currentMatches:fs.existsSync(row.path)&&sha(fs.readFileSync(row.path))===row.sha256});
}
fs.copyFileSync(closurePath,root+'/closure.lock.json');fs.copyFileSync(preimagePath,root+'/preimages.lock.json');
const baseline=JSON.parse(fs.readFileSync('docs/progress/collaboration/node-infra/batches/development-identity-consumer-20261016/source-manifest.json','utf8'));
const node=baseline.current.map(r=>({...r,observedSha256:sha(fs.readFileSync(r.path))}));
if(node.length!==61||node.some(r=>r.rawSha256!==r.observedSha256))throw Error('node61 drift');
save(root+'/node61-before.json',{at:new Date().toISOString(),files:node});
const artifacts=[];for(const key of ['binaries','javaClasses','publicJavaClasses'])for(const r of closure[key]??[])artifacts.push({...r,group:key,matches:fs.existsSync(r.path)&&sha(fs.readFileSync(r.path))===r.sha256});
save(root+'/source-lock.json',{at:new Date().toISOString(),closurePath,closureSha256:sha(closureBytes),source,artifacts});
fs.mkdirSync('.build/collaboration/node-infra/custody-host-cross-author-20261016',{recursive:true});
save('docs/progress/collaboration/node-infra/status.json',{schemaVersion:1,batch:'NODE-REVIEW-CUSTODY-HOST-CROSS-AUTHOR-20261016',previousBatch:'NODE-INFRA-DEVELOPMENT-IDENTITY-CONSUMER-20261016',ownerRole:'node_infrastructure',coordinator:false,stage:'in_progress',updatedAt:new Date().toISOString(),writePaths:[root+'/', 'docs/progress/collaboration/node-infra/status.json','docs/progress/collaboration/node-infra/handoff.md','.build/collaboration/node-infra/custody-host-cross-author-20261016/'],globalFilesWritable:false,runtimeWritable:false,fullProtocolFrozen:false,milestoneCompleted:false,productionFundingEnabled:false,scope:'Exact host v1 closure cross-author audit; no wallet WIP or runtime changes',sourceLock:root+'/source-lock.json'});
console.log(JSON.stringify({locked:source.filter(r=>r.status==='locked').length,excluded:source.filter(r=>r.status!=='locked').map(r=>r.path),currentDrift:source.filter(r=>!r.currentMatches).map(r=>r.path),node:node.length,artifacts:artifacts.length,artifactsExact:artifacts.filter(x=>x.matches).length}));
