const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../../../..'),moduleDir=path.join(root,'native/node-runtime');
const id=new Date().toISOString().replace(/[:.]/g,'-');
const log=path.join(__dirname,'runs',id),build=path.join(root,'.build/collaboration/node-infra/resource-fault-latch-20261016',id);
fs.mkdirSync(log,{recursive:true});fs.mkdirSync(build,{recursive:true});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function files(p){return fs.statSync(p).isDirectory()?fs.readdirSync(p).sort().flatMap(n=>files(path.join(p,n))):[p]}
function manifest(paths){return paths.flatMap(files).map(p=>{const b=fs.readFileSync(p);return{path:path.relative(root,p).replaceAll('\\','/'),bytes:b.length,rawSha256:hash(b)}})}
const source=manifest([moduleDir,__filename,path.join(__dirname,'process_test.py'),path.join(__dirname,'resource_reference.py')]);
fs.writeFileSync(path.join(log,'execution-source-manifest.json'),JSON.stringify(source,null,2)+'\n');
const env={...process.env,GOOS:'linux',GOARCH:'amd64',CGO_ENABLED:'0',GOWORK:'off',GOPROXY:'off',GOFLAGS:'-mod=readonly',PYTHONDONTWRITEBYTECODE:'1'};
const commands=[];
function run(name,command,args,options={}){
 const r=cp.spawnSync(command,args,{cwd:moduleDir,env,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,...options});
 for(const s of ['stdout','stderr'])fs.writeFileSync(path.join(log,name+'.'+s+'.raw'),r[s]||'');
 commands.push({name,command,args,cwd:options.cwd||moduleDir,exitCode:r.status,error:r.error?.message});
 fs.writeFileSync(path.join(log,'validation.json'),JSON.stringify({id,environment:{GOOS:env.GOOS,GOARCH:env.GOARCH,CGO_ENABLED:env.CGO_ENABLED,GOWORK:env.GOWORK,GOPROXY:env.GOPROXY,GOFLAGS:env.GOFLAGS},commands},null,2)+'\n');
 console.log(name+': exit '+r.status);if(r.status!==0){process.stdout.write(r.stdout||'');process.stderr.write(r.stderr||'');throw Error(name+' failed')}return r.stdout;
}
if(run('format','gofmt',['-l',...files(moduleDir).filter(p=>p.endsWith('.go'))]).trim())throw Error('gofmt required');
run('independent-resource-reference','wsl',['-d','Ubuntu-22.04','--','python3','/mnt/'+root[0].toLowerCase()+root.slice(2).replaceAll('\\','/')+'/docs/progress/collaboration/node-infra/batches/resource-fault-latch-20261016/resource_reference.py']);
run('linux-vet','go',['vet','./...']);
for(const [name,pkg]of [['boot','./internal/boot'],['recovery','./internal/recovery'],['host','.']])run('linux-build-'+name,'go',['test','-c','-o',path.join(build,name+'.test'),pkg]);
run('linux-build-cli','go',['build','-trimpath','-o',path.join(build,'superfast-node-infra'),'./cmd/superfast-node-infra']);
run('linux-build-metadata','go',['version','-m',path.join(build,'superfast-node-infra')]);
const linux=run('linux-workspace','wsl',['-d','Ubuntu-22.04','--','mktemp','-d','/tmp/superfast-resource-fault-latch-20261016-XXXXXX']).trim();
if(!/^\/tmp\/superfast-resource-fault-latch-20261016-[A-Za-z0-9]+$/.test(linux))throw Error('unexpected Linux workspace');
const mount=p=>'/mnt/'+p[0].toLowerCase()+p.slice(2).replaceAll('\\','/');
run('linux-stage','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cp '${mount(build)}/boot.test' '${mount(build)}/recovery.test' '${mount(build)}/host.test' '${mount(build)}/superfast-node-infra' '${linux}/' && chmod 700 '${linux}/boot.test' '${linux}/recovery.test' '${linux}/host.test' '${linux}/superfast-node-infra'`]);
run('linux-environment','wsl',['-d','Ubuntu-22.04','--','sh','-c',`id && uname -srm && stat -f -c '%T' '${linux}'`]);
run('linux-boot-new-and-affected','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cd '${mount(moduleDir)}/internal/boot' && '${linux}/boot.test' -test.run '^Test(ResourceFault|TerminalFaultIndependentCodec|ReplayWriteIntentAck|ReplayWriteFaults|ReplayUnknown|ReplayAnchorEnableFailure|ReplayWriteSuccessfulAckNeedsCleanBoundaryAndHaltWins|HaltUnknownWrite|UnknownWrite|InitializationUnknown)' -test.v -test.timeout=60s`]);
run('linux-recovery-new-and-affected','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cd '${mount(moduleDir)}/internal/recovery' && '${linux}/recovery.test' -test.run '^Test(Halt|RecoveryComplete|RecoveryCatches|RecoveryRefuses|RecoveryEnrollment)' -test.v -test.timeout=60s`]);
run('linux-host-affected','wsl',['-d','Ubuntu-22.04','--','sh','-c',`cd '${mount(moduleDir)}' && '${linux}/host.test' -test.run '^Test' -test.v -test.timeout=60s`]);
run('linux-process-resource-fault','wsl',['-d','Ubuntu-22.04','--','python3',mount(path.join(__dirname,'process_test.py')),linux+'/superfast-node-infra',linux+'/boot.test',linux]);
for(const p of source)if(hash(fs.readFileSync(path.join(root,p.path)))!==p.rawSha256)throw Error('source changed during validation: '+p.path);
fs.writeFileSync(path.join(log,'artifacts.json'),JSON.stringify({linux,binaries:manifest(['boot.test','recovery.test','host.test','superfast-node-infra'].map(n=>path.join(build,n)))},null,2)+'\n');
fs.writeFileSync(path.join(__dirname,'latest-validation.json'),JSON.stringify({id,log:path.relative(root,log).replaceAll('\\','/'),linux,build:path.relative(root,build).replaceAll('\\','/')},null,2)+'\n');
