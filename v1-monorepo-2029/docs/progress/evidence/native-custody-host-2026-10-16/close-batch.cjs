const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-custody-host-2026-10-16';
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const bind=p=>({path:p,sha256:hash(p),bytes:fs.statSync(p).size});
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const manifest=read(dir+'/manifest-revisions.json');
const sourcePaths=[...manifest.revisions.map(r=>r.before.path),...manifest.newPaths];
const reusedPaths=['native/wallet-custody/recovery/recovery_full.c','native/wallet-custody/recovery/recovery_full.h',
 'native/wallet-custody/recovery/recovery_provider.c','native/wallet-custody/recovery/recovery_provider.h',
 'native/wallet-custody/recovery/provider-lock.json','native/wallet-custody/payload/recovery_payload.c',
 'native/wallet-custody/payload/recovery_payload.h','native/wallet-custody/payload/profile-v1.txt',
 'native/wallet-custody/store/vault_store.c','native/wallet-custody/store/vault_store.h',
 'native/wallet-task-journal/task_journal.c','native/wallet-task-journal/task_journal.h',
 'tests/native/vault-envelope/vault.c','tests/native/vault-envelope/vault.h',
 'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/AndroidVaultKeys.java'];
const binaries=['x86_64','arm64-v8a'].flatMap(abi=>['libcustody_host.a','libcustody_storage.a',
 'libsuperfast_wallet_custody_host.so','libnh_test_host.a','libnh_public_gcm.a','custody_host_test']
 .map(name=>bind(`.build/native-custody-host-2026-10-16/${abi}/${name}`)));
function walk(p){return fs.readdirSync(p).flatMap(n=>{const q=path.join(p,n);return fs.statSync(q).isDirectory()?walk(q):[q.replaceAll('\\','/')];});}
for(const abi of ['x86_64','arm64-v8a']){
 const archive=fs.readFileSync(`${dir}/${abi}-normal-symbols.raw.txt`,'utf8');
 const shared=fs.readFileSync(`${dir}/${abi}-jni-symbols.raw.txt`,'utf8');
 if(/\b(?:nh_test_|nr_test_|nrf_test_|public_unseal|public_seal|mbedtls_gcm)/.test(archive+shared))throw Error('test/software AEAD symbol leaked');
 const build=read(`${dir}/${abi}-build.json`);if(build.commands.some(c=>c.exitCode!==0))throw Error('build failed');
}
const runtime=read(dir+'/execution.json');
if(runtime.commands.some(c=>c.exitCode!==0))throw Error('runtime failed');
const raw=fs.readFileSync(dir+'/runtime.stdout.raw','utf8');
if(!raw.includes('groups=30 assertions=205'))throw Error('unexpected runtime result');
const closure={batch:'NATIVE-CUSTODY-HOST-20261016',timestamp:new Date().toISOString(),stage:'minimal_native_lifecycle_and_android_host_code_saved',
 sources:sourcePaths.map(bind),reused:reusedPaths.map(bind),binaries,
 javaClasses:walk('.build/native-custody-host-2026-10-16/java').filter(p=>p.endsWith('.class')).map(bind),
 publicJavaClasses:walk('.build/native-custody-host-2026-10-16/java-public').filter(p=>p.endsWith('.class')).map(bind),
 facts:read('.build/native-custody-host-2026-10-16/fixtures/reference.json'),runtime,
 passed:{newNativeGroups:30,assertions:205,observedZeroizedClearCalls:911,
  newJdkSnapshotBindingGroups:9,newJdkChecks:16,androidJavaCompile:'API36 compile only, retains API30+ key gate',
  nativeAbiCompile:['Android API24 x86_64','Android API24 arm64-v8a'],
  normalLibrariesNoTestSeamsOrSoftwareGcm:'passed',registry:'draft only'},
 review:{selfReview:'owned secret lifetimes, no caller entropy/blind, short/EINTR/error entropy, native handle cancellation/publication, actual AEAD and exact bound native snapshot, full profile/index/key/address comparison, fixed Context and directory ownership checked',
  foundAndFixed:'exact AAD/ciphertext binding added before JNI can use authenticated result from another prepared operation; exception cleanup and cancel/expiry precedence checked',
  independentEngineering:'not_run',professional:'not_run',sideChannel:'not_run'},
 firstFailure:'public-test GCM link lacked pinned MbedTLS constant_time.c; both initial build logs preserved, fixed test dependency only; normal native/JNI had compiled',
 preimages:'reconstructed LF for the two added Java methods verified against previous registered hashes; initial Android reconstruction failed on a blank line and was not accepted',
 runtimeScope:'WSL Linux static NDK Bionic, not Android runtime/APP UID/Keystore; known public fixtures and ephemeral test-generated material only',
 fixtureFormatting:'generator formatted after first generation; fixed encrypted bytes/reference retained; no old recovery computation rerun',
 notRepeated:['old 95370/101/24 full-recovery suite','old seed-only72','old AEAD14','old vault-store9','Agent/chat/hold suites','unchanged APK build or device operation'],
 notRun:['Android Context/JNI real execution','real App UID/Keystore per-use authentication','native create/import/backup UI',
  'product registration and owner UI lifecycle wiring','JNI creation/seal bridge and durable new-wallet publication',
  'iOS','independent/professional/side-channel review','new host remote CI'],
 manifest,softwareVersion:'0.0.1',milestoneCompleted:false,productionFundingEnabled:false,
 processResources:'WSL public test exited; private workspace retained, no background process; no phone/credential/PIN/config operation',
 next:['native host real Android/AppUID/auth verification when device available; no lowering lock requirements',
  'protected native creation/import input and confirmed backup/AEAD publication remain gated',
  'exact node enrollment/init delivery review, matching CI and owner-requested read-only identity helper']};
fs.writeFileSync(dir+'/closure.json',JSON.stringify(closure,null,2)+'\n');
fs.writeFileSync(dir+'/handoff.json',JSON.stringify({batch:closure.batch,status:closure.stage,closure:dir+'/closure.json',
 nativeResults:closure.passed,notRun:closure.notRun,next:closure.next,productCreateImportEnabled:false,softwareVersion:'0.0.1',noMilestoneTag:true},null,2)+'\n');
console.log(JSON.stringify({source:closure.sources.length,reused:closure.reused.length,binaries:binaries.length,stage:closure.stage}));
