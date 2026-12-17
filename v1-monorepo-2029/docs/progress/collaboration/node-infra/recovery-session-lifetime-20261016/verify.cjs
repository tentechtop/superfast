const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/recovery-session-lifetime-20261016',build='.build/collaboration/node-infra/recovery-session-lifetime-20261016';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),save=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');
if(fs.existsSync(base+'/execution.json')||fs.existsSync(base+'/commands.json'))throw Error('execution already recorded');
const baseline=JSON.parse(fs.readFileSync(base+'/baseline.json')),prior=JSON.parse(fs.readFileSync(baseline.toolchainEnvironment)),dependencies=JSON.parse(fs.readFileSync(baseline.toolchainDependencyManifest));
const commands=[];let linux;
function run(name,program,args,options={}){const row={name,program,args,startedAt:new Date().toISOString(),cwd:options.cwd??process.cwd()};const r=cp.spawnSync(program,args,{encoding:null,windowsHide:true,timeout:60000,maxBuffer:12*1024*1024,...options});row.exitCode=r.status;row.endedAt=new Date().toISOString();row.error=r.error?.message??null;row.stdout=base+'/'+name+'.stdout.raw';row.stderr=base+'/'+name+'.stderr.raw';fs.writeFileSync(row.stdout,r.stdout??Buffer.alloc(0));fs.writeFileSync(row.stderr,r.stderr??Buffer.alloc(0));row.stdoutRawSha256=sha(row.stdout);row.stderrRawSha256=sha(row.stderr);commands.push(row);save(base+'/commands.json',commands);console.log(name+': '+r.status);if(r.status!==0||r.error)throw Error(name+' failed');return (r.stdout??Buffer.alloc(0)).toString('utf8');}
function wsl(name,args){return run(name,'wsl.exe',['-d','Ubuntu-22.04','--exec',...args]);}
try{
 const newTest=baseline.newTest;
 if(run('format-new-test','F:/DependencyLibrary/golang/bin/gofmt.exe',['-l',newTest]).trim())throw Error('format required');
 const source=[];function copyTree(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=dir+'/'+e.name;if(e.isDirectory()){if(!['.git','.build','node_modules'].includes(e.name))copyTree(p);}else{const dest=build+'/source/'+p;fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(p,dest);source.push({path:p,staged:dest,bytes:fs.statSync(p).size,rawSha256:sha(p)});}}}
 for(const p of ['native/node-runtime','native/node-storage','superfas-node','tests/protocol/account-signed-journal-candidate','tests/protocol/account-execution-candidate','tests/protocol/account-proof-candidate'])copyTree(p);
 save(base+'/execution-source-manifest.json',{at:new Date().toISOString(),source,fixture:baseline.fixture,sharedAuthorization:baseline.protectedAssociationPath,oldProtectedManifestRefreshed:false});
 linux=wsl('workspace',['mktemp','-d','/tmp/superfast-recovery-session-20261016-XXXXXX']).trim();if(!/^\/tmp\/superfast-recovery-session-20261016-[A-Za-z0-9]+$/.test(linux))throw Error('workspace');
 const toolFiles=dependencies.toolExecutables.filter(r=>r.path.endsWith('/bin/go')||r.path.endsWith('/zig'));
 if(toolFiles.length!==2)throw Error('existing tool metadata');for(const [i,t]of toolFiles.entries())if(!wsl('existing-tool-hash-'+i,['sha256sum',t.path]).startsWith(t.sha256+' '))throw Error('existing tool drift');
 if(sha(prior.ccWrapper.path)!==prior.ccWrapper.sha256)throw Error('CC wrapper drift');
 const mount='/mnt/f/workSpace2029/superfast';
 wsl('stage-source',['cp','-r',mount+'/'+build+'/source',linux+'/source']);
 wsl('copy-module-cache',['cp','-a','--reflink=auto',prior.linux+'/module-cache',linux+'/module-cache']);
 wsl('copy-go-cache',['cp','-a','--reflink=auto',prior.linux+'/go-cache',linux+'/go-cache']);
 wsl('copy-zig-cache',['cp','-a','--reflink=auto',prior.linux+'/zig-global-cache',linux+'/zig-global-cache']);
 wsl('stage-cc',['cp',mount+'/'+prior.ccWrapper.path,linux+'/cc']);wsl('chmod-cc',['chmod','700',linux+'/cc']);wsl('private-dirs',['mkdir','-p',linux+'/tmp',linux+'/bin']);
 const env={...prior.environment,GOMODCACHE:linux+'/module-cache',GOCACHE:linux+'/go-cache',GOPATH:linux+'/gopath',GOTMPDIR:linux+'/tmp',TMPDIR:linux+'/tmp',CC:linux+'/cc',ZIG_GLOBAL_CACHE_DIR:linux+'/zig-global-cache',ZIG_LOCAL_CACHE_DIR:linux+'/zig-local-cache'};
 const go=prior.linux+'/tools/go/bin/go',prefix=['env',...Object.entries(env).map(([k,v])=>k+'='+v)],cwd=linux+'/source/native/node-runtime';
 save(base+'/environment.json',{at:new Date().toISOString(),linux,environment:env,toolsReused:toolFiles,ccWrapper:prior.ccWrapper,sourceOfExistingToolchain:baseline.toolchainEnvironment,toolDownloads:0,oldCachesCopiedNotWritten:true});
 wsl('host-facts',['sh','-c','id; uname -srm; stat -f -c %T "$1"','sh',linux]);wsl('go-version',[go,'version']);wsl('cc-version',[...prefix,linux+'/cc','--version']);
 wsl('go-env',[...prefix,go,'env','-json','GOOS','GOARCH','CGO_ENABLED','CC','GOTOOLCHAIN','GOPROXY','GOFLAGS','GOMODCACHE','GOCACHE']);
 wsl('race-dependencies',[...prefix,'env','-C',cwd,go,'list','-deps','-test','-race','-json','./internal/recovery']);
 wsl('vet-recovery',[...prefix,'env','-C',cwd,go,'vet','./internal/recovery']);
 const binary=linux+'/bin/recovery-session.test';
 wsl('build-new-consumer',[...prefix,'env','-C',cwd,go,'test','-race','-c','-p','2','-o',binary,'./internal/recovery']);
 const info=wsl('consumer-build-info',[go,'version','-m',binary]);if(!info.includes('-race=true')||!info.includes('CGO_ENABLED=1'))throw Error('not instrumented');
 const symbols=wsl('consumer-race-symbols',['sh','-c','file "$1"; readelf -h "$1"; "$2" tool nm "$1" | awk \'/runtime.raceinit|runtime.raceread|__tsan_init/{print;found=1}END{if(!found)exit 2}\'','sh',binary,go]);if(!symbols.includes('runtime.raceinit'))throw Error('race symbol missing');
 const output=wsl('new-lifecycle-race',[...prefix,'env','-C',cwd+'/internal/recovery',binary,'-test.run','^TestRecoverySessionCopiesSnapshotAndClose$','-test.v','-test.count=1','-test.timeout=60s']);
 const stderr=fs.readFileSync(base+'/new-lifecycle-race.stderr.raw','utf8');const counts={topLevel:(output.match(/^--- PASS:/gm)||[]).length,includingSubtests:(output.match(/^\s*--- PASS:/gm)||[]).length,failed:(output.match(/--- FAIL:/g)||[]).length};if(counts.topLevel!==1||counts.includingSubtests!==3||counts.failed||/WARNING: DATA RACE|--- SKIP:/.test(output+stderr))throw Error('unexpected race execution');
 wsl('save-consumer',['cp',binary,mount+'/'+build+'/recovery-session.test']);
 wsl('staged-source-hashes',['sh','-c','find "$1" -type f -exec sha256sum {} +','sh',linux+'/source']);
 const processes=wsl('owned-processes',['sh','-c','ps -eo pid,ppid,args | grep -F "$1" | grep -v grep || true','sh',linux]);if(processes.trim())throw Error('background process');
 for(const r of source)if(sha(r.path)!==r.rawSha256||sha(r.staged)!==r.rawSha256)throw Error('source drift '+r.path);
 for(const r of baseline.node61)if(sha(r.path)!==r.rawSha256)throw Error('original runtime source changed '+r.path);
 for(const r of baseline.protectedFiles)if(sha(r.path)!==r.currentRawSha256)throw Error('protected dependency drift '+r.path);
 save(base+'/execution.json',{at:new Date().toISOString(),result:'passed',counts,commands:commands.length,linux,environment:env,consumer:{path:build+'/recovery-session.test',bytes:fs.statSync(build+'/recovery-session.test').size,rawSha256:sha(build+'/recovery-session.test')},sourceManifest:base+'/execution-source-manifest.json',testSource:{path:newTest,rawSha256:sha(newTest)},originalRuntimeFilesUnchanged:61,runtimeFilesNow:62,implementationChanged:false,oldSuitesRepeated:false,material:'existing public recovery-v1 signed fixture only',backgroundProcesses:0,scope:'Ordinary Go read-only recovery Session lifetime; not wallet/F001/platform/professional verification'});
}catch(e){save(base+'/failure.json',{at:new Date().toISOString(),error:String(e),linux,lastCommand:commands.at(-1),productionFixApplied:false});console.error(String(e));process.exitCode=1;}
