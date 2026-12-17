const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/batches/linux-race-20261016',build='.build/collaboration/node-infra/linux-race-20261016',log=base+'/runs/evidence03';
if(fs.existsSync(log))throw Error('evidence exists');fs.mkdirSync(log,{recursive:true});
const wd=JSON.parse(fs.readFileSync(base+'/workspace.json')).linux,env=JSON.parse(fs.readFileSync(base+'/environment.json')).environment,mount='/mnt/f/workSpace2029/superfast',go=wd+'/tools/go/bin/go',sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const commands=[],prefix=['env',...Object.entries(env).map(([k,v])=>k+'='+v)];
async function run(name,args,allow=false){const row={name,program:'wsl.exe',args:['-d','Ubuntu-22.04','--exec',...args],startedAt:new Date().toISOString(),stdout:log+'/'+name+'.stdout.raw.txt',stderr:log+'/'+name+'.stderr.raw.txt'};
 const o=fs.openSync(row.stdout,'w'),e=fs.openSync(row.stderr,'w');row.exitCode=await new Promise((res,rej)=>{const p=cp.spawn('wsl.exe',row.args,{windowsHide:true,stdio:['ignore',o,e]});p.on('exit',res);p.on('error',rej);});fs.closeSync(o);fs.closeSync(e);row.endedAt=new Date().toISOString();row.stdoutSha256=sha(row.stdout);row.stderrSha256=sha(row.stderr);commands.push(row);fs.writeFileSync(log+'/commands.json',JSON.stringify(commands,null,2)+'\n');console.log(name+': '+row.exitCode);if(row.exitCode!==0&&!allow)throw Error(name);return row;}
(async()=>{
 // Supplement only already cached metadata; do not change any module version or go.mod/sum.
 const cache='F:/DependencyLibrary/golang/workspace/pkg/mod/cache/download',rows=JSON.parse(fs.readFileSync(base+'/module-metadata-supplement.json')).files;
 function copyMetadata(rel){const f=cache+'/'+rel;if(!fs.existsSync(f))throw Error('Exact metadata absent from existing cache '+rel);const dest=build+'/exact-metadata-supplement/cache/download/'+rel;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(f,dest);rows.push({path:f,relative:rel,bytes:fs.statSync(f).size,rawSha256:sha(f)});return dest;}
 let supplement=copyMetadata('github.com/rogpeppe/go-internal/@v/v1.9.0.mod');
 await run('supplement-directory',['mkdir','-p',wd+'/module-cache/cache/download/github.com/rogpeppe/go-internal/@v']);
 await run('supplement-exact-file',['cp',mount+'/'+supplement,wd+'/module-cache/cache/download/github.com/rogpeppe/go-internal/@v/v1.9.0.mod']);
 fs.writeFileSync(base+'/module-metadata-supplement.json',JSON.stringify({reason:'go mod verify explores older lazy dependency graph metadata beyond selected build; offline exact fixed metadata only',files:rows},null,2)+'\n');
 for(const [id,dir,pkg]of [['storage','native/node-storage','.'],['boot','native/node-runtime','./internal/boot'],['signedjournal','tests/protocol/account-signed-journal-candidate','.']]){
  await run('dependencies-race-'+id,[...prefix,'env','-C',wd+'/source/'+dir,go,'list','-deps','-test','-race','-json',pkg]);
  let verified=false;
  for(let attempt=0;attempt<64;++attempt){const row=await run('module-verify-'+id+'-'+attempt,[...prefix,'env','-C',wd+'/source/'+dir,go,'mod','verify'],true);if(row.exitCode===0){verified=true;break;}
   const text=fs.readFileSync(row.stderr,'utf8'),m=text.match(/([a-zA-Z0-9.!_\/-]+)@(v[^\s:]+): module lookup disabled by GOPROXY=off/);if(!m)throw Error('Non-metadata module verification failure');
   const rel=m[1].replace(/[A-Z]/g,x=>'!'+x.toLowerCase())+'/@v/'+m[2]+'.mod';if(rel.includes('..')||!/^[-\w.!/@+]+$/.test(rel))throw Error('Unsafe metadata path');
   const staged=copyMetadata(rel),target=wd+'/module-cache/cache/download/'+rel;
   await run('metadata-dir-'+id+'-'+attempt,['mkdir','-p',path.posix.dirname(target)]);await run('metadata-copy-'+id+'-'+attempt,['cp',mount+'/'+staged,target]);
   fs.writeFileSync(base+'/module-metadata-supplement.json',JSON.stringify({reason:'offline fixed metadata required by go mod verify; no dependency version edits',files:rows},null,2)+'\n');
  }
  if(!verified)throw Error('Bounded metadata attempts exhausted');
 }
 await run('audit-dependency-bytes',['python3',mount+'/'+base+'/audit-deps.py',mount+'/'+log,wd]);
 await run('staged-source-sha256',['sh','-c','find "$1" -type f -exec sha256sum {} +','sh',wd+'/source']);
 await run('owned-process-check',['sh','-c','ps -eo pid,ppid,args | grep -F "$1" | grep -v grep || true','sh',wd]);
 const earlier=JSON.parse(fs.readFileSync(base+'/runs/attempt03/commands.json'));
 const binaries=['storage','boot','signedjournal'].map(id=>{const out=fs.readFileSync(base+'/runs/attempt03/race-execution-'+id+'.stdout.raw.txt','utf8'),err=fs.readFileSync(base+'/runs/attempt03/race-execution-'+id+'.stderr.raw.txt','utf8'),info=fs.readFileSync(base+'/runs/attempt03/build-info-'+id+'.stdout.raw.txt','utf8');const run=earlier.find(r=>r.name==='race-execution-'+id);if(run.exitCode!==0||/WARNING: DATA RACE|--- FAIL:|--- SKIP:/.test(out+err)||!info.includes('-race=true')||!info.includes('CGO_ENABLED=1'))throw Error('instrumentation/execution');return {id,path:build+'/'+id+'.test',linuxPath:wd+'/bin/'+id+'.test',bytes:fs.statSync(build+'/'+id+'.test').size,rawSha256:sha(build+'/'+id+'.test'),passed:(out.match(/^--- PASS:/gm)||[]).length,execution:run};});
 if(binaries.reduce((n,b)=>n+b.passed,0)!==6)throw Error('pass count');
 fs.writeFileSync(base+'/execution-result.json',JSON.stringify({at:new Date().toISOString(),status:'passed',instrumented:true,topLevelPassed:6,raceReports:0,binaries,linux:wd,environment:env,executionCommandLog:base+'/runs/attempt03/commands.json',evidenceCommandLog:log+'/commands.json',priorFailuresRetained:[base+'/execution-failure.json',base+'/runs/attempt02/execution-failure.json',base+'/runs/attempt03/execution-failure.json',base+'/acquisition.json'],moduleVerification:'passed_after_offline_metadata_supplement',oldSuitesRepeated:false},null,2)+'\n');
})().catch(e=>{fs.writeFileSync(log+'/failure.json',JSON.stringify({at:new Date().toISOString(),error:String(e),lastCommand:commands.at(-1)},null,2)+'\n');console.error(String(e));process.exitCode=1;});
