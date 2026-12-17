const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-host-2026-10-16',commands=[];
let directory;
function run(name,args){const r=spawnSync('wsl',['-d','Ubuntu-22.04','--',...args],{encoding:null,windowsHide:true,timeout:60000});fs.writeFileSync(folder+'/'+name+'.stdout.raw',r.stdout??Buffer.alloc(0));fs.writeFileSync(folder+'/'+name+'.stderr.raw',r.stderr??Buffer.alloc(0));commands.push({name,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name+' failed');return r.stdout.toString('utf8').trim();}
try {
 directory=run('workspace',['mktemp','-d','/tmp/superfast-custody-host-XXXXXX']);
 if(!/^\/tmp\/superfast-custody-host-[A-Za-z0-9]+$/.test(directory))throw Error('workspace path');
 run('stage-test',['cp','/mnt/f/workSpace2029/superfast/.build/native-custody-host-2026-10-16/x86_64/custody_host_test',directory+'/test']);
 run('stage-fixtures',['cp','-r','/mnt/f/workSpace2029/superfast/.build/native-custody-host-2026-10-16/fixtures',directory+'/fixtures']);
 run('chmod',['chmod','700',directory+'/test']);
 const text=run('runtime',[directory+'/test',directory+'/fixtures',directory+'/appdata']);
 console.log(text);
} finally {
 fs.writeFileSync(folder+'/execution.json',JSON.stringify({commands,workspace:directory,
  scope:'static Android NDK Bionic consumer on WSL Linux kernel, public fixtures/ephemeral test-generated material; not Android runtime, KeyStore/auth or APP UID'},null,2)+'\n');
}
