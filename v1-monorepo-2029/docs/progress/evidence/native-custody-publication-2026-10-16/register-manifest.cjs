const fs=require('node:fs'),crypto=require('node:crypto');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16';
const file='docs/protocol-freeze/manifest.json';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const digest=p=>sha(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n'));
const before=JSON.parse(fs.readFileSync(folder+'/manifest-before.json'));
const m=JSON.parse(fs.readFileSync(file));
if(m.candidateVersion!=='0.62.1'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest moved');
const versions={
 'native/wallet-custody/host/custody_host.h':'0.2.0',
 'native/wallet-custody/host/custody_host.c':'0.2.0',
 'native/wallet-custody/host/CMakeLists.txt':'0.2.0',
 'native/wallet-custody/android/jni/custody_host_jni.c':'0.2.0',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/NativeVaultHost.java':'0.2.0',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/AndroidVaultKeys.java':'0.3.0',
 'scripts/check-node-infra.mjs':'0.1.6'
};
const newPaths=[
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/VaultPublicationResult.java',
 'tests/native/custody-publication/publication_test.c',
 'tests/native/custody-publication/PublicationPublicTest.java',
 'tests/native/custody-publication/compatibility_test.c',
 'docs/protocol-freeze/native-custody-publication-candidate.md',
 '.github/workflows/android-custody-publication.yml'
];
const revisions=[],preserved=[];
for(const domain of m.domains)for(const a of domain.artifacts){
 if(versions[a.path]){
   const snapshot=folder+'/source-before/'+a.path;
   if(digest(snapshot)!==a.sha256)throw Error('preimage mismatch '+a.path);
   const entry={...a,version:versions[a.path],sha256:digest(a.path)};
   if(entry.sha256===a.sha256)throw Error('revision not changed '+a.path);
   revisions.push({domain:domain.id,before:{...a},after:entry,preimage:snapshot,preimageRawSha256:sha(fs.readFileSync(snapshot)),preimageKind:'original raw bytes saved before this batch change; LF checked against prior registration'});
   Object.assign(a,entry);
 }else{
   if(digest(a.path)!==a.sha256)throw Error('unclassified artifact drift '+a.path);
   preserved.push({...a});
 }
}
if(revisions.length!==7||preserved.length!==501)throw Error('revision count');
const all=new Set(m.domains.flatMap(d=>d.artifacts.map(a=>a.path)));
const additions=newPaths.map(path=>{if(all.has(path))throw Error('duplicate '+path);return{path,version:'0.1.0',status:'draft',sha256:digest(path)};});
m.domains.find(d=>d.id==='F8').artifacts.push(...additions);
m.candidateVersion='0.63.0';m.updatedAt=new Date().toISOString();
m.scope='All F1-F8 remain draft. Native-only asynchronous creation draft, real AuthenticationResult/CryptoObject adapter and create-only ciphertext publication precursor; 7 explicit revisions and 6 additions,514 artifacts,501 prior objects/LF preserved. New WSL23/268,JDK14 and one affected synchronous composition; both ABI/JNI and Java compile. Real Android/AppUID/authentication, protected owner/backup/import, signing, trusted node/funds, independent current-version/professional/side-channel and complete freeze unfinished. Locked older recovery/host reviews separately associated. Software0.0.1, no completed milestone; Windows delivery canceled.';
fs.writeFileSync(file,JSON.stringify(m,null,2)+'\n');
fs.writeFileSync(folder+'/manifest-revisions.json',JSON.stringify({before:'0.62.1',after:m.candidateVersion,revisions,newArtifacts:additions,preserved:preserved.length,total:514,allDraft:true,softwareVersion:'0.0.1',milestoneCompleted:false},null,2)+'\n');
console.log(JSON.stringify({candidate:m.candidateVersion,revisions:revisions.length,new:additions.length,preserved:preserved.length,total:514}));
