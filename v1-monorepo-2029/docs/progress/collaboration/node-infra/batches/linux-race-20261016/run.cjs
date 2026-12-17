const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/batches/linux-race-20261016',build='.build/collaboration/node-infra/linux-race-20261016';
const wd=JSON.parse(fs.readFileSync(base+'/workspace.json')).linux,lock=JSON.parse(fs.readFileSync(base+'/toolchain-lock.json'));
const attempt=process.argv.find(x=>x.startsWith('--attempt='))?.split('=')[1]??'attempt03';if(!/^attempt\d+$/.test(attempt))throw Error('attempt');
const log=base+'/runs/'+attempt;if(fs.existsSync(log))throw Error('attempt exists');fs.mkdirSync(log,{recursive:true});
const mount='/mnt/f/workSpace2029/superfast',at=new Date().toISOString(),commands=[];
if(!/^\/tmp\/superfast-linux-race-20261016-[A-Za-z0-9]+$/.test(wd))throw Error('workspace');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const t of lock.tools){const p=build+'/downloads/'+t.filename+(t.name==='zig'?'.wsl-verified':'');if(fs.statSync(p).size!==t.bytes||sha(p)!==t.sha256)throw Error('unverified tool '+t.name);}
const go=wd+'/tools/go/bin/go',zig=wd+'/tools/zig-x86_64-linux-0.14.1/zig';
const env={GOTOOLCHAIN:'local',GOWORK:'off',GOPROXY:'off',GOSUMDB:'off',GOFLAGS:'-mod=readonly -buildvcs=false',GOOS:'linux',GOARCH:'amd64',CGO_ENABLED:'1',GOMAXPROCS:'4',GOMODCACHE:wd+'/module-cache',GOCACHE:wd+'/go-cache',GOPATH:wd+'/gopath',GOTMPDIR:wd+'/tmp',TMPDIR:wd+'/tmp',CC:wd+'/cc',ZIG_GLOBAL_CACHE_DIR:wd+'/zig-global-cache',ZIG_LOCAL_CACHE_DIR:wd+'/zig-local-cache',GORACE:'exitcode=66 halt_on_error=1 history_size=2'};
async function run(name,args,{allowFailure=false}={}){
 const out=log+'/'+name+'.stdout.raw.txt',err=log+'/'+name+'.stderr.raw.txt',fdo=fs.openSync(out,'w'),fde=fs.openSync(err,'w');
 const row={name,program:'wsl.exe',args:['-d','Ubuntu-22.04','--exec',...args],startedAt:new Date().toISOString(),stdout:out,stderr:err};commands.push(row);
 const status=await new Promise((resolve,reject)=>{const p=cp.spawn('wsl.exe',row.args,{windowsHide:true,stdio:['ignore',fdo,fde]});p.on('exit',resolve);p.on('error',reject);});fs.closeSync(fdo);fs.closeSync(fde);
 Object.assign(row,{exitCode:status,endedAt:new Date().toISOString(),stdoutRawSha256:sha(out),stderrRawSha256:sha(err)});fs.writeFileSync(log+'/commands.json',JSON.stringify(commands,null,2)+'\n');console.log(name+': '+status);if(status!==0&&!allowFailure)throw Error(name+' failed; inspect raw');return fs.readFileSync(out,'utf8');
}
const prefix=['env',...Object.entries(env).map(([k,v])=>k+'='+v)];
async function inDir(name,dir,args,options){return run(name,[...prefix,'sh','-c','cd "$1" && shift && exec "$@"','sh',dir,...args],options);}
(async()=>{
 if(!process.argv.includes('--resume')){
 await run('mkdir',['mkdir','-p',wd+'/tools',wd+'/tmp',wd+'/bin']);
 for(const t of lock.tools){const f=mount+'/'+build+'/downloads/'+t.filename+(t.name==='zig'?'.wsl-verified':'');const h=await run('linux-checksum-'+t.name,['sha256sum',f]);if(!h.startsWith(t.sha256+' '))throw Error('Linux tool hash');await run('extract-'+t.name,['tar',t.name==='go'?'-xzf':'-xJf',f,'-C',wd+'/tools']);}
 await run('stage-source',['cp','-r',mount+'/'+build+'/source',wd+'/source']);
 await run('stage-module-cache',['cp','-r',mount+'/'+build+'/module-cache',wd+'/module-cache']);
 }
 const wrapper='#!/bin/sh\nexec "'+zig+'" cc -target x86_64-linux-gnu "$@"\n';fs.writeFileSync(build+'/cc',wrapper);
 await run('stage-cc',['cp',mount+'/'+build+'/cc',wd+'/cc']);await run('chmod-cc',['chmod','700',wd+'/cc']);
 fs.writeFileSync(base+'/environment.json',JSON.stringify({at,linux:wd,environment:env,ccWrapper:{path:build+'/cc',sha256:sha(build+'/cc')},toolchainLock:base+'/toolchain-lock.json'},null,2)+'\n');
 await run('host-facts',['sh','-c','id; uname -srm; getconf GNU_LIBC_VERSION; stat -f -c %T "$1"; file "$2" "$3"; sha256sum "$4" "$5"; cat "$4"','sh',wd,go,zig,wd+'/tools/go/LICENSE',wd+'/tools/zig-x86_64-linux-0.14.1/LICENSE']);
 await run('go-version',[go,'version']);await run('zig-version',[zig,'version']);await run('cc-version',[...prefix,wd+'/cc','--version']);
 await run('go-environment',[...prefix,go,'env','-json','GOOS','GOARCH','CGO_ENABLED','CC','GOTOOLCHAIN','GOMODCACHE','GOCACHE','GOVERSION','GOFLAGS','GOPROXY']);
 const cases=[
  {id:'storage',dir:'native/node-storage',pkg:'.',tests:['TestConcurrentUseAndClose']},
  {id:'boot',dir:'native/node-runtime',pkg:'./internal/boot',tests:['TestSessionCopiesShareConcurrentCloseAndSnapshots','TestTerminalFaultConcurrentCopiesAndRepeatedRelease','TestEnrollmentResumeOnlySealedImageAndOwnedCAS']},
  {id:'signedjournal',dir:'tests/protocol/account-signed-journal-candidate',pkg:'.',tests:['TestSignedSameNonceCompetitionAndSharedClose','TestSignedGuardFailurePoisonsCopiesWithoutASecondWrite']}
 ];
 const binaries=[];
 for(const c of cases){const cwd=wd+'/source/'+c.dir,bin=wd+'/bin/'+c.id+'.test';
  await inDir('dependencies-'+c.id,cwd,[go,'list','-deps','-test','-json',c.pkg]);
  await inDir('race-build-'+c.id,cwd,[go,'test','-race','-c','-p','2','-o',bin,c.pkg]);
  const metadata=await run('build-info-'+c.id,[go,'version','-m',bin]);if(!metadata.includes('-race=true')||!metadata.includes('CGO_ENABLED=1'))throw Error('missing race/CGO build info');
  await run('elf-'+c.id,['sh','-c','file "$1"; readelf -h "$1"; readelf -l "$1"; "$2" tool nm "$1" | awk \'/runtime.raceinit|runtime.raceread|__tsan_init/{print;found=1}END{if(!found)exit 2}\'','sh',bin,go]);
  const execDir=c.id==='boot'?cwd+'/internal/boot':cwd;
  const out=await inDir('race-execution-'+c.id,execDir,[bin,'-test.run','^('+c.tests.join('|')+')$','-test.v','-test.count=1','-test.timeout=120s']);
  const pass=(out.match(/^--- PASS:/gm)||[]).length;if(pass!==c.tests.length||/--- FAIL:|--- SKIP:|WARNING: DATA RACE/.test(out))throw Error('unexpected test results');
  await run('save-elf-'+c.id,['cp',bin,mount+'/'+build+'/'+c.id+'.test']);binaries.push({id:c.id,path:build+'/'+c.id+'.test',linuxPath:bin,sha256:sha(build+'/'+c.id+'.test'),tests:c.tests,topLevelPassed:pass});
 }
 await run('module-verify-runtime',[...prefix,'sh','-c','cd "$1" && exec "$2" mod verify','sh',wd+'/source/native/node-runtime',go]);
 await run('module-verify-signed',[...prefix,'sh','-c','cd "$1" && exec "$2" mod verify','sh',wd+'/source/tests/protocol/account-signed-journal-candidate',go]);
 await run('process-check',['sh','-c','ps -eo pid,ppid,args | grep -F "$1" | grep -v grep || true','sh',wd]);
 fs.writeFileSync(base+'/execution-result.json',JSON.stringify({at,finishedAt:new Date().toISOString(),status:'passed',instrumented:true,tests:6,commands:commands.length,commandLog:log+'/commands.json',binaries,environment:env,linux:wd,oldSuitesRepeated:false,scope:'Only named concurrent consumers and sequential poison regression; no claim all paths or schedules are race-free.'},null,2)+'\n');
})().catch(e=>{fs.writeFileSync(log+'/execution-failure.json',JSON.stringify({at:new Date().toISOString(),error:String(e),lastCommand:commands.at(-1),sourceModified:false},null,2)+'\n');console.error(String(e));process.exitCode=1;});
