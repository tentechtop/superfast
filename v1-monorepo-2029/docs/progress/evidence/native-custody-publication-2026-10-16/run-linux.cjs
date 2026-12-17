const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16',commands=[];
let workspace;
function run(name,args){const r=spawnSync('wsl',['-d','Ubuntu-22.04','--',...args],{encoding:null,windowsHide:true,timeout:60000});fs.writeFileSync(`${folder}/${name}.stdout.raw`,r.stdout??Buffer.alloc(0));fs.writeFileSync(`${folder}/${name}.stderr.raw`,r.stderr??Buffer.alloc(0));commands.push({name,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name+' failed');return r.stdout.toString('utf8').trim();}
try{
 workspace=run('workspace',['mktemp','-d','/tmp/superfast-custody-publication-XXXXXX']);
 if(!/^\/tmp\/superfast-custody-publication-[A-Za-z0-9]+$/.test(workspace))throw Error('workspace');
 run('stage-test',['cp','/mnt/f/workSpace2029/superfast/.build/native-custody-publication-2026-10-16/x86_64/custody_publication_test',workspace+'/test']);
 run('chmod',['chmod','700',workspace+'/test']);
 console.log(run('runtime',[workspace+'/test',workspace+'/data']));
}finally{fs.writeFileSync(folder+'/execution.json',JSON.stringify({commands,workspace,scope:'new async publication composition only; static NDK Bionic on WSL Linux, public/ephemeral test material, not Android AppUID/auth or user backup'},null,2)+'\n');}
