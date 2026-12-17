const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/native-custody-observation-2026-10-16',commands=[];let workspace;
const fixture='.build/native-custody-host-2026-10-16/fixtures/valid.bin';
const fixtureHash=crypto.createHash('sha256').update(fs.readFileSync(fixture)).digest('hex');if(fixtureHash!=='106b1740521d301d89e3c073071804952880faff63f0d1a1a3508b0dd1fd47f0')throw Error('old public fixture drift');
function run(name,args){const r=spawnSync('wsl',['-d','Ubuntu-22.04','--exec',...args],{encoding:null,windowsHide:true,timeout:60000});for(const k of ['stdout','stderr'])fs.writeFileSync(`${dir}/${name}.${k}.raw`,r[k]??Buffer.alloc(0));commands.push({name,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name+' failed; raw retained');return r.stdout.toString('utf8').trim();}
try{
 workspace=run('workspace',['mktemp','-d','/tmp/superfast-custody-observation-XXXXXX']);if(!/^\/tmp\/superfast-custody-observation-[A-Za-z0-9]+$/.test(workspace))throw Error('workspace');
 run('filesystem',['stat','-f','-c','%t',workspace]);
 run('stage-test',['cp','/mnt/f/workSpace2029/superfast/.build/native-custody-observation-2026-10-16/x86_64/custody_observation_test',workspace+'/test']);
 run('stage-fixture',['cp','/mnt/f/workSpace2029/superfast/'+fixture,workspace+'/valid.bin']);
 run('chmod',['chmod','700',workspace+'/test']);
 console.log(run('runtime',[workspace+'/test',workspace+'/data',workspace+'/valid.bin']));
}finally{fs.writeFileSync(dir+'/native-execution.json',JSON.stringify({commands,workspace,fixture:{path:fixture,sha256:fixtureHash},scope:'New public responsibility/observation and eight real child SIGKILL/reopen cases only; WSL static NDK Bionic/ext, software key-existence fixture, not Android/AppUID/Keystore/auth or power-loss proof'},null,2)+'\n');}
