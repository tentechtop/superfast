const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const base='docs/progress/collaboration/node-infra/reviews/custody-timer-faults-20261016',build='.build/collaboration/node-infra/custody-timer-faults-20261016',baseline=JSON.parse(fs.readFileSync(base+'/baseline.json'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const log=base+'/runs/attempt02';if(fs.existsSync(log))throw Error('attempt exists');fs.mkdirSync(log,{recursive:true});
if(fs.existsSync(base+'/execution.json'))throw Error('execution exists');
for(const r of baseline.libraries)if(sha(r.path)!==r.rawSha256)throw Error('005 archive drift');for(const r of baseline.sources)if(sha(r.lockedPath)!==r.sha256)throw Error('005 snapshot drift');
const commands=[];let linux;
function run(name,program,args){const row={name,program,args,startedAt:new Date().toISOString()};const r=cp.spawnSync(program,args,{encoding:null,windowsHide:true,timeout:60000,maxBuffer:8*1024*1024});row.exitCode=r.status;row.endedAt=new Date().toISOString();row.error=r.error?.message??null;row.stdout=log+'/'+name+'.stdout.raw';row.stderr=log+'/'+name+'.stderr.raw';fs.writeFileSync(row.stdout,r.stdout??Buffer.alloc(0));fs.writeFileSync(row.stderr,r.stderr??Buffer.alloc(0));row.stdoutRawSha256=sha(row.stdout);row.stderrRawSha256=sha(row.stderr);commands.push(row);fs.writeFileSync(log+'/commands.json',JSON.stringify(commands,null,2)+'\n');console.log(name+': '+r.status);if(r.status!==0||r.error)throw Error(name+' failed');return (r.stdout??Buffer.alloc(0)).toString('utf8');}
try{
 const compiler=baseline.ndk.compiler,ndk='F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/toolchains/llvm/prebuilt/windows-x86_64';
 run('compiler-version',compiler,['--version']);
 const locked=base+'/locked-source',include=['native/wallet-custody/host','native/wallet-custody/recovery','native/wallet-custody/payload','native/wallet-custody/store','native/wallet-task-journal','tests/native/vault-envelope'];
 const exe=build+'/timer-faults';
 const wrappers=['pthread_create','pthread_cond_init','pthread_cond_wait','pthread_cond_timedwait','calloc','free','vr_clear'];
 run('compile-link',compiler,['--target=x86_64-none-linux-android24','--sysroot='+ndk+'/sysroot','-std=c11','-O2','-g','-Wall','-Wextra','-Werror','-fstack-protector-strong','-D_FORTIFY_SOURCE=2','-static',...include.map(p=>'-I'+locked+'/'+p),base+'/timer_faults.c','-Wl,--start-group',...baseline.libraries.map(r=>r.path),'-Wl,--end-group','-latomic','-lm',...wrappers.map(s=>'-Wl,--wrap='+s),'-Wl,-z,max-page-size=16384','-o',exe]);
 run('archive-symbols',ndk+'/bin/llvm-nm.exe',['-g','--defined-only',baseline.libraries[0].path]);
 run('consumer-elf',ndk+'/bin/llvm-readelf.exe',['-h','-l',exe]);
 linux=run('workspace','wsl.exe',['-d','Ubuntu-22.04','--exec','mktemp','-d','/tmp/superfast-custody-timer-20261016-XXXXXX']).trim();
 if(!/^\/tmp\/superfast-custody-timer-20261016-[A-Za-z0-9]+$/.test(linux))throw Error('workspace');
 run('stage','wsl.exe',['-d','Ubuntu-22.04','--exec','cp','/mnt/f/workSpace2029/superfast/'+exe,linux+'/timer-faults']);
 run('chmod','wsl.exe',['-d','Ubuntu-22.04','--exec','chmod','700',linux+'/timer-faults']);
 run('linux-facts','wsl.exe',['-d','Ubuntu-22.04','--exec','sh','-c','id; uname -srm; stat -f -c %T "$1"; sha256sum "$1/timer-faults"','sh',linux]);
 const facts=[];for(const [mode,name]of [[1,'create-init-error'],[2,'condition-init-error'],[3,'idle-wait-error'],[4,'worker-wait-error']]){
  const out=run(name,'wsl.exe',['-d','Ubuntu-22.04','--exec','timeout','30s',linux+'/timer-faults',String(mode),linux+'/worker-data']);if(!out.startsWith('PASS '))throw Error('unexpected output');facts.push({mode,name,passed:true,raw:log+'/'+name+'.stdout.raw'});
 }
 const processes=run('owned-process-check','wsl.exe',['-d','Ubuntu-22.04','--exec','sh','-c','ps -eo pid,ppid,args | grep -F "$1" | grep -v grep || true','sh',linux]);if(processes.trim())throw Error('background process');
 for(const r of baseline.libraries)if(sha(r.path)!==r.rawSha256)throw Error('archive mutated');
 const symbols=fs.readFileSync(log+'/archive-symbols.stdout.raw','utf8');if(/nh_test_|nr_test_|nrf_test_|public_seal|public_unseal/.test(symbols))throw Error('normal archive test seam');
 fs.writeFileSync(base+'/execution.json',JSON.stringify({at:new Date().toISOString(),result:'passed',facts,commands:commands.length,commandLog:log+'/commands.json',linux,consumer:{path:exe,bytes:fs.statSync(exe).size,rawSha256:sha(exe)},source:{path:base+'/timer_faults.c',rawSha256:sha(base+'/timer_faults.c')},linkedLibraries:baseline.libraries,normalHostArchiveUnchanged:true,normalArchiveTestSeams:false,newProcesses:4,wrapperInjection:'pthread creation/cond initialization failures; real cond wait then EINVAL while mutex re-acquired',materials:'ephemeral native RNG/recovery payload only; no secret values logged',oldSuitesRepeated:false,androidAppUidAuth:'not_run',physicalFaults:'not_run',F001:'open; no fix evidence evaluated'},null,2)+'\n');
}catch(e){fs.writeFileSync(log+'/failure.json',JSON.stringify({at:new Date().toISOString(),error:String(e),linux,lastCommand:commands.at(-1),sourceModified:false},null,2)+'\n');console.error(String(e));process.exitCode=1;}
