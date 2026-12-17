const fs=require('node:fs'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const folder='docs/progress/evidence/node-enrollment-review-2026-10-16';
const where=JSON.parse(fs.readFileSync('docs/progress/evidence/native-custody-host-2026-10-16/execution.json')).workspace;
if(!/^\/tmp\/superfast-custody-host-[A-Za-z0-9]+$/.test(where))throw Error('workspace');
const commands=[];
function run(name,args){const r=spawnSync('wsl',['-d','Ubuntu-22.04','--',...args],{encoding:null,windowsHide:true,timeout:60000});fs.writeFileSync(`${folder}/${name}.stdout.raw`,r.stdout??Buffer.alloc(0));fs.writeFileSync(`${folder}/${name}.stderr.raw`,r.stderr??Buffer.alloc(0));commands.push({name,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name+' failed');return r.stdout.toString('utf8');}
let stdout;
try{
 run('identity-stage',['cp','/mnt/f/workSpace2029/superfast/.build/native-custody-host-2026-10-16/development-identity.test',where+'/identity.test']);
 run('identity-chmod',['chmod','700',where+'/identity.test']);
 stdout=run('identity-runtime',['env','SUPERFAST_SIGNED_JOURNAL_VECTORS=/mnt/f/workSpace2029/superfast/tests/vectors/transactions/signed-journal-v0.1.json',where+'/identity.test','-test.run=^TestDevelopmentIdentityReadOnly$','-test.v']);
}finally{
 const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
 fs.writeFileSync(`${folder}/identity-execution.json`,JSON.stringify({commands,workspace:where,
  binary:{path:'.build/native-custody-host-2026-10-16/development-identity.test',sha256:hash('.build/native-custody-host-2026-10-16/development-identity.test')},
  sources:['tests/protocol/account-signed-journal-candidate/journal.go','tests/protocol/account-signed-journal-candidate/identity_linux_test.go','tests/vectors/transactions/signed-journal-v0.1.json'].map(path=>({path,sha256:hash(path)})),
  scope:'new read-only identity wrapper only; old signed journal/crypto/ledger suites not run; Linux amd64 CGO0, race not_run'},null,2)+'\n');
}
process.stdout.write(stdout);
