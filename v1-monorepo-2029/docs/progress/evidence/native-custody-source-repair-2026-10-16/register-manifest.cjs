const fs=require('node:fs'),crypto=require('node:crypto');
const folder='docs/progress/evidence/native-custody-source-repair-2026-10-16',file='docs/protocol-freeze/manifest.json',m=JSON.parse(fs.readFileSync(file)),before=JSON.parse(fs.readFileSync(folder+'/manifest-before.json'));
if(m.candidateVersion!=='0.65.0'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest moved');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex');
const preimages=JSON.parse(fs.readFileSync(folder+'/preimages.json')),versions={
 'NativeVaultHost.java':'0.3.1','NativeCustodyOwner.java':'0.1.1','ProtectedCustodyActivity.java':'0.1.1','custody_host_jni.c':'0.3.1'
};let preserved=0;const revisions=[];
for(const d of m.domains)for(const a of d.artifacts){const p=preimages.find(x=>x.path===a.path);if(p){if(hash(p.snapshot)!==a.sha256)throw Error('preimage');const next={...a,version:versions[a.path.split('/').at(-1)],sha256:hash(a.path)};if(next.sha256===a.sha256)throw Error('unchanged repair');revisions.push({domain:d.id,before:{...a},after:next,preimage:p.snapshot,preimageRawSha256:p.sha256});Object.assign(a,next);}else{if(hash(a.path)!==a.sha256)throw Error('unclassified drift '+a.path);++preserved;}}
if(revisions.length!==4||preserved!==530)throw Error('count');
const path='docs/protocol-freeze/native-custody-source-repair-candidate.md',entry={path,version:'0.1.0',status:'draft',sha256:hash(path)};
m.domains.find(d=>d.id==='F8').artifacts.push(entry);m.candidateVersion='0.65.1';m.updatedAt=new Date().toISOString();
m.scope='All F1-F8 draft. Post006 source-only FIX013: Q2 rejection feedback,Q1 shared-stop result finalization,Q3 owned WRITING handle-consumption versus fixed elapsed/native deadlines,JNI pending-exception cleanup.4 explicit revisions+1 new contract,535 total,530 prior objects/LF preserved. Ordinary API36 Java and API24 dual-ABI JNI compilation only; exact old006 archives reused, no repaired component/runtime/consumer/binding transformation or blocked015 execution.007 module nine sources and artifacts preserved, still not integrated. F001 remains open,Q1/Q3/JNI/Android/independent/professional/side-channel/full-freeze/funds not_run. Software0.0.1,no milestone;Windows canceled.';
m.checks.artifactConsistency.report='docs/progress/evidence/native-custody-source-repair-2026-10-16.md';
fs.writeFileSync(file,JSON.stringify(m,null,2)+'\n');fs.writeFileSync(folder+'/manifest-revisions.json',JSON.stringify({before:'0.65.0',after:'0.65.1',revisions,newArtifacts:[entry],preserved,total:535,allDraft:true,softwareVersion:'0.0.1',milestoneCompleted:false},null,2)+'\n');console.log(JSON.stringify({candidate:m.candidateVersion,revisions:4,added:1,preserved,total:535}));
