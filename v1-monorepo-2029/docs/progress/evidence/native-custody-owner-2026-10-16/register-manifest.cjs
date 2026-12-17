const fs=require('node:fs'),crypto=require('node:crypto');
const folder='docs/progress/evidence/native-custody-owner-2026-10-16',file='docs/protocol-freeze/manifest.json';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n'));
const m=JSON.parse(fs.readFileSync(file)),before=JSON.parse(fs.readFileSync(folder+'/manifest-before.json'));
if(m.candidateVersion!=='0.63.0'||JSON.stringify(m)!==JSON.stringify(before))throw Error('manifest moved');
const versions={
 'native/wallet-custody/host/custody_host.c':'0.3.0','native/wallet-custody/host/custody_host.h':'0.3.0','native/wallet-custody/host/CMakeLists.txt':'0.3.0',
 'native/wallet-custody/recovery/recovery_full.c':'0.2.0','native/wallet-custody/recovery/recovery_full.h':'0.2.0',
 'native/wallet-custody/android/jni/custody_host_jni.c':'0.3.0',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/NativeVaultHost.java':'0.3.0',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/VaultPublicationResult.java':'0.2.0',
 '.github/workflows/foundation.yml':'0.4.1'
};
const added=[
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/SecretBuffer.java',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/CustodyOwnerState.java',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/NativeCustodyOwner.java',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/ProtectedCustodyActivity.java',
 'native/wallet-custody/android/src/main/AndroidManifest.xml',
 'tests/native/custody-owner/fixtures.mjs','tests/native/custody-owner/owner_test.c','tests/native/custody-owner/OwnerPublicTest.java','tests/native/custody-owner/Boundary.java','tests/native/custody-owner/PublicationStopTest.java',
 'docs/protocol-freeze/native-custody-owner-candidate.md'
];
const revisions=[];let preserved=0;
for(const d of m.domains)for(const a of d.artifacts){
 if(versions[a.path]){const snapshot=folder+'/source-before/'+a.path;if(hash(snapshot)!==a.sha256)throw Error('preimage '+a.path);const next={...a,sha256:hash(a.path),version:versions[a.path]};if(next.sha256===a.sha256)throw Error('not changed '+a.path);revisions.push({domain:d.id,before:{...a},after:next,preimage:snapshot,preimageRawSha256:sha(fs.readFileSync(snapshot)),kind:'exact original raw preimage, LF checked against previous registry'});Object.assign(a,next);}
 else{if(hash(a.path)!==a.sha256)throw Error('unexpected artifact drift '+a.path);++preserved;}
}
if(revisions.length!==9||preserved!==505)throw Error('counts');
const paths=new Set(m.domains.flatMap(d=>d.artifacts.map(a=>a.path)));
const additions=added.map(path=>{if(paths.has(path))throw Error('duplicate');return{path,version:'0.1.0',status:'draft',sha256:hash(path)};});
m.domains.find(d=>d.id==='F8').artifacts.push(...additions);
m.candidateVersion='0.64.0';m.updatedAt=new Date().toISOString();
m.scope='All F1-F8 remain draft. Protected native owner/backup gate/import UI/controller internal code; no product bridge/enablement.9 explicit revisions,11 additions,525 artifacts,505 prior objects/LF preserved. New WSL18/226,JDK26 and F001 actual-controller4/18,dual ABI/JNI/Java compile. Prior0.63.0 independent review retained needs_changes F001; new0.64.0 self-tested repair awaits independent re-review. Node Linux six selected race consumers exactly associated, only requested signed-journal CI step added; remote CI not_run. Android real UI/AppUID/authentication/human backup, crash reconciliation, iOS/professional/side-channel/full protocol/funds unfinished. Software0.0.1,no completed milestone;Windows canceled.';
m.checks.artifactConsistency.report='docs/progress/evidence/native-custody-owner-2026-10-16.md';
fs.writeFileSync(file,JSON.stringify(m,null,2)+'\n');
fs.writeFileSync(folder+'/manifest-revisions.json',JSON.stringify({before:'0.63.0',after:'0.64.0',revisions,newArtifacts:additions,preserved,total:525,allDraft:true,softwareVersion:'0.0.1',milestoneCompleted:false},null,2)+'\n');
console.log(JSON.stringify({candidate:m.candidateVersion,revisions:revisions.length,added:additions.length,preserved,total:525}));
