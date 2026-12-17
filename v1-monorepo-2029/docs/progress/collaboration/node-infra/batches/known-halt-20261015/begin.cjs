const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../../../../../..');
const snapshot=path.join(__dirname,'source-before');
if(fs.existsSync(snapshot))throw Error('baseline already exists; do not overwrite');
function files(p){return fs.statSync(p).isDirectory()?fs.readdirSync(p).sort().flatMap(n=>files(path.join(p,n))):[p]}
const paths=[...files(path.join(root,'native/node-runtime')), ...['status.json','handoff.md'].map(n=>path.join(root,'docs/progress/collaboration/node-infra',n))];
const manifest=paths.map(p=>{const b=fs.readFileSync(p),rel=path.relative(root,p);const dst=path.join(snapshot,rel);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,b);return{path:rel.replaceAll('\\','/'),bytes:b.length,rawSha256:crypto.createHash('sha256').update(b).digest('hex')}});
fs.writeFileSync(path.join(__dirname,'baseline-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
for(const [name,args]of [['handoff-status',['scripts/handoff.mjs','status']],['handoff-check',['scripts/handoff.mjs','check']]]){
 const r=cp.spawnSync(process.execPath,args,{cwd:root,encoding:'utf8'});
 for(const s of ['stdout','stderr'])fs.writeFileSync(path.join(__dirname,'opening-'+name+'.'+s+'.raw'),r[s]||'');
 fs.writeFileSync(path.join(__dirname,'opening-'+name+'.json'),JSON.stringify({args,exitCode:r.status},null,2)+'\n');
}
const git=cp.spawnSync('git',['status','--short'],{cwd:root,encoding:'utf8'});
fs.writeFileSync(path.join(__dirname,'opening-git-status.raw'),git.stdout||'');
const statusPath=path.join(root,'docs/progress/collaboration/node-infra/status.json');
const old=JSON.parse(fs.readFileSync(statusPath));
fs.writeFileSync(statusPath,JSON.stringify({schemaVersion:1,batch:'NODE-INFRA-KNOWN-HALT-20261015',ownerRole:'node_infrastructure',coordinator:false,stage:'in_progress',updatedAt:new Date().toISOString(),previousBatch:old.batch,baselineHead:cp.spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim(),writePaths:['native/node-runtime/internal/boot/','native/node-runtime/internal/recovery/','native/node-runtime/recovery_host_linux_test.go','native/node-runtime/README.md','docs/progress/collaboration/node-infra/','.build/collaboration/node-infra/known-halt-20261015/'],scope:'Persist successfully acknowledged known development-journal history hazards in the owned Pebble; refuse all later opens before boot writes. Preserve unknown-write and first-init gaps explicitly.',globalFilesWritable:false,fullProtocolFrozen:false,milestoneCompleted:false,productionFundingEnabled:false,baselineSnapshot:path.relative(root,snapshot).replaceAll('\\','/'),delivery:'docs/progress/collaboration/node-infra/batches/known-halt-20261015/handoff.md'},null,2)+'\n');
console.log('baseline saved: '+manifest.length+' files; node-only scope declared');
