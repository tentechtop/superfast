const fs=require('node:fs'),crypto=require('node:crypto');
const dir='docs/progress/evidence/node-enrollment-review-2026-10-16',file='docs/protocol-freeze/manifest.json';
const m=JSON.parse(fs.readFileSync(file,'utf8')),before=JSON.parse(fs.readFileSync(dir+'/manifest-before.json','utf8'));
if(m.candidateVersion!=='0.62.0'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest changed');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replace(/\r\n?/g,'\n')).digest('hex');
const changes=[['scripts/check-node-infra.mjs','0.1.5','check-node-infra.before.snapshot'],
 ['tests/protocol/account-signed-journal-candidate/journal.go','0.2.0','journal.go.before.snapshot'],
 ['docs/protocol-freeze/signed-account-journal-candidate.md','0.1.1','signed-journal-contract.before.snapshot']];
const revisions=[];
for(const [path,version,name]of changes){const a=m.domains.flatMap(d=>d.artifacts).find(a=>a.path===path);const preimage=dir+'/'+name;
 if(!a||hash(preimage)!==a.sha256)throw Error('preimage mismatch '+path);revisions.push({before:{...a},preimage,afterVersion:version});a.version=version;a.sha256=hash(path);}
const additions=[['tests/protocol/account-signed-journal-candidate/identity_linux_test.go','tests/protocol/account-signed-journal-candidate/journal.go'],
 ['scripts/check-infra-pending-enrollment.py','scripts/check-node-infra.mjs']];
for(const [path,parent]of additions){const d=m.domains.find(d=>d.artifacts.some(a=>a.path===parent));if(m.domains.some(d=>d.artifacts.some(a=>a.path===path)))throw Error('already registered');d.artifacts.push({path,version:'0.1.0',status:'draft',sha256:hash(path)});}
const changed=new Set(changes.map(a=>a[0]));let preserved=0;
for(const a of before.domains.flatMap(d=>d.artifacts)){if(changed.has(a.path))continue;const b=m.domains.flatMap(d=>d.artifacts).find(b=>b.path===a.path);if(JSON.stringify(a)!==JSON.stringify(b))throw Error('unrelated change');preserved++;}
m.candidateVersion='0.62.1';m.updatedAt=new Date().toISOString();fs.writeFileSync(file,JSON.stringify(m,null,2)+'\n');
fs.writeFileSync(dir+'/manifest-revisions.json',JSON.stringify({before:'0.62.0',after:'0.62.1',revisions,newPaths:additions.map(a=>a[0]),preserved,total:508,draft:true,softwareVersion:'0.0.1'},null,2)+'\n');
console.log(JSON.stringify({revisions:3,new:2,preserved,total:508}));
