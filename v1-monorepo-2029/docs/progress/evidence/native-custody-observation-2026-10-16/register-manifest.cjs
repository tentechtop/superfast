const fs=require('node:fs'),crypto=require('node:crypto');
const folder='docs/progress/evidence/native-custody-observation-2026-10-16',path='docs/protocol-freeze/manifest.json';
const m=JSON.parse(fs.readFileSync(path)),before=JSON.parse(fs.readFileSync(folder+'/manifest-before.json'));
if(m.candidateVersion!=='0.64.0'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest moved');
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex');
let preserved=0;for(const d of m.domains)for(const a of d.artifacts){if(digest(a.path)!==a.sha256)throw Error('old artifact drift '+a.path);++preserved;}
if(preserved!==525)throw Error('baseline count');
const paths=[
 'native/wallet-custody/observation/creation_observation.h','native/wallet-custody/observation/creation_observation.c',
 'native/wallet-custody/observation/observation_directory.c','native/wallet-custody/observation/observation_jni.c','native/wallet-custody/observation/CMakeLists.txt',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/CustodyObservation.java',
 'tests/native/custody-observation/observation_test.c',
 'docs/protocol-freeze/native-custody-observation-candidate.md','.github/workflows/android-custody-observation.yml'
];
const existing=new Set(m.domains.flatMap(d=>d.artifacts.map(a=>a.path)));
const added=paths.map(path=>{if(existing.has(path))throw Error('duplicate');return{path,version:'0.1.0',status:'draft',sha256:digest(path)};});
m.domains.find(d=>d.id==='F8').artifacts.push(...added);m.candidateVersion='0.65.0';m.updatedAt=new Date().toISOString();
m.scope='All F1-F8 remain draft. Independent public creation responsibility/write-ahead CAS/observation module,9 new artifacts,534 total,525 prior objects/LF unchanged;006 core/product paths not connected or changed. New native23groups279checks/eightSIGKILL/reopen plus both ABI/JNI/Java compile. Fixed per-app slot, PID-bound one-use native tickets, unknown/partial/orphans block/no cleanup or auto retry; no authentication/completion authority. Payload-read-only observation uses existing guard sync, not zero write syscalls. Old005 timer four facts separately associated.006 F001 remains open, Q2 source-quality issue/Q1Q3 ordering concerns retained; independent execution platform-blocked per manager, not retried or promoted. Current independent/professional/Android/AEAD/physical/remote/full-freeze/funds unfinished; no product restart-fencing claim. Software0.0.1,no milestone completion,Windows canceled.';
m.checks.artifactConsistency.report='docs/progress/evidence/native-custody-observation-2026-10-16.md';
fs.writeFileSync(path,JSON.stringify(m,null,2)+'\n');fs.writeFileSync(folder+'/manifest-revisions.json',JSON.stringify({before:'0.64.0',after:'0.65.0',revisions:[],newArtifacts:added,preserved,total:534,allDraft:true,softwareVersion:'0.0.1',milestoneCompleted:false},null,2)+'\n');
console.log(JSON.stringify({candidate:m.candidateVersion,added:added.length,preserved,total:534,oldRevisions:0}));
