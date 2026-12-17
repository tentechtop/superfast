const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16';
const workspace=JSON.parse(fs.readFileSync(folder+'/execution.json')).workspace;
if(!/^\/tmp\/superfast-custody-publication-[A-Za-z0-9]+$/.test(workspace))throw Error('workspace');
const commands=[];
function run(name,args){const r=spawnSync('wsl',['-d','Ubuntu-22.04','--',...args],{encoding:null,windowsHide:true,timeout:60000});fs.writeFileSync(`${folder}/${name}.stdout.raw`,r.stdout??Buffer.alloc(0));fs.writeFileSync(`${folder}/${name}.stderr.raw`,r.stderr??Buffer.alloc(0));commands.push({name,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name+' failed');return r.stdout.toString('utf8').trim();}
try{
 run('compatibility-stage',['cp','/mnt/f/workSpace2029/superfast/.build/native-custody-publication-2026-10-16/x86_64/custody_publication_compatibility',workspace+'/compatibility']);
 run('compatibility-mode',['chmod','700',workspace+'/compatibility']);
 console.log(run('compatibility-runtime',[workspace+'/compatibility']));
}finally{fs.writeFileSync(folder+'/compatibility-execution.json',JSON.stringify({commands,workspace,scope:'One changed synchronous generation/open composition linked to normal production archive after asynchronous reaper starts; no old suites rerun; no Android runtime/authentication or funds'},null,2)+'\n');}
