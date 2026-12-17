const fs=require('fs'),path=require('path'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/reviews/custody-publication-cross-author-20261016',build='.build/collaboration/node-infra/custody-publication-cross-author-20261016';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),save=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');};
const closure='docs/progress/evidence/native-custody-publication-2026-10-16/closure.json',expected='281c957d7562403004621cc9187a254325c2a7a412318fd24dad07245a0b6b7a';
if(sha(closure)!==expected||fs.existsSync(base+'/source-lock.json'))throw Error('closure/lock');
for(const p of ['status.json','handoff.md'])fs.copyFileSync('docs/progress/collaboration/node-infra/'+p,base+'/previous-'+p);
const c=JSON.parse(fs.readFileSync(closure)),source=[];
for(const [group,rows]of [['sources',c.sources],['reused',c.reused]])for(const r of rows){
 const candidates=[r.path,...(c.preimages??[]).filter(p=>p.path===r.path&&p.sha256===r.sha256).map(p=>p.snapshot),'docs/progress/collaboration/node-infra/reviews/custody-host-cross-author-20261016/locked-source/'+r.path];
 const from=candidates.find(p=>p&&fs.existsSync(p)&&sha(p)===r.sha256);
 if(!from){source.push({...r,group,status:'excluded_missing_exact_bytes'});continue;}
 const dest=base+'/locked-source/'+r.path;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(from,dest);source.push({...r,group,from,lockedPath:dest,status:'locked',currentMatches:fs.existsSync(r.path)&&sha(r.path)===r.sha256});
}
fs.copyFileSync(closure,base+'/closure.lock.json');
const artifacts=[];for(const group of ['binaries','javaClasses','publicJavaClasses'])for(const r of c[group]??[])artifacts.push({...r,group,matches:fs.existsSync(r.path)&&sha(r.path)===r.sha256});
save(base+'/source-lock.json',{at:new Date().toISOString(),closure,closureRawSha256:expected,source,artifacts});
const n=JSON.parse(fs.readFileSync('docs/progress/collaboration/node-infra/batches/development-identity-consumer-20261016/source-manifest.json')).current;
if(n.length!==61||n.some(r=>sha(r.path)!==r.rawSha256))throw Error('node61 drift');
const p='docs/progress/collaboration/node-infra/batches/development-identity-consumer-20261016/shared-dependency-association.json',a=JSON.parse(fs.readFileSync(p));
if(a.protectedFiles.some(r=>sha(r.path)!==r.currentRawSha256))throw Error('protected shared drift');
save(base+'/baseline.json',{at:new Date().toISOString(),node61:n,protectedAssociationPath:p,protectedAssociationRawSha256:sha(p),protectedFiles:a.protectedFiles,authorizedShared:a.files,oldProtectedManifestRefreshed:false});
fs.mkdirSync(build,{recursive:true});
save('docs/progress/collaboration/node-infra/status.json',{schemaVersion:1,batch:'NODE-REVIEW-CUSTODY-PUBLICATION-CROSS-AUTHOR-20261016',dispatch:'MANAGER-NODE-013',previousBatch:'NODE-INFRA-LINUX-RACE-20261016',ownerRole:'node_infrastructure',coordinator:false,stage:'in_progress',updatedAt:new Date().toISOString(),writePaths:[base+'/','docs/progress/collaboration/node-infra/status.json','docs/progress/collaboration/node-infra/handoff.md',build+'/'],runtimeWritable:false,globalFilesWritable:false,milestoneCompleted:false,fullProtocolFrozen:false,productionFundingEnabled:false,sourceLock:base+'/source-lock.json',delivery:base+'/handoff.md',scope:'Exact wallet005 publication closure independent source review, not future006'});
fs.writeFileSync('docs/progress/collaboration/node-infra/handoff.md','# Custody publication v005 复核进行中\n\nMANAGER-NODE-013：锁定closure原始字节，节点61保持冻结；仅在专属review/构建目录审定时清理、一次性认证和密文create-only结果边界。旧v1审阅与Linux-race不重复执行，不改wallet/CI/global/设备。\n');
console.log(JSON.stringify({locked:source.filter(x=>x.status==='locked').length,excluded:source.filter(x=>x.status!=='locked').map(x=>x.path),currentDrift:source.filter(x=>!x.currentMatches).map(x=>x.path),artifacts:artifacts.length,artifactsExact:artifacts.filter(x=>x.matches).length,node61:61}));
