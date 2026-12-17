const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16',build='.build/native-custody-publication-2026-10-16';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
const bind=p=>{const b=fs.readFileSync(p);return{path:p,sha256:sha(b),bytes:b.length};};
const revision=read(folder+'/manifest-revisions.json');
const sources=[...revision.revisions.map(x=>x.after.path),...revision.newArtifacts.map(x=>x.path)].map(bind);
const old=read('docs/progress/evidence/native-custody-host-2026-10-16/closure.json');
const revised=new Set(revision.revisions.map(x=>x.after.path));
const reused=[...old.sources,...old.reused].filter(x=>!revised.has(x.path)).map(x=>{const current=bind(x.path);if(current.sha256!==x.sha256)throw Error('reused drift '+x.path);return current;});
const preimages=read(folder+'/preimages.json').map(x=>{const snapshot=bind(x.snapshot);if(snapshot.sha256!==x.sha256)throw Error('preimage drift '+x.path);return {...x,verified:true};});
const walk=p=>fs.readdirSync(p).sort().flatMap(n=>{const q=p+'/'+n;return fs.statSync(q).isDirectory()?walk(q):[q];});
const binaries=['x86_64','arm64-v8a'].flatMap(abi=>[
 'libcustody_host.a','libcustody_storage.a','libsuperfast_wallet_custody_host.so',
 'libnh_test_host.a','libnh_public_gcm.a','custody_publication_test','custody_publication_compatibility',
 'recovery/libsuperfast_recovery_provider.a','recovery/libnr_primitives.a'
].map(n=>bind(build+'/'+abi+'/'+n)));
const javaClasses=walk(build+'/java').filter(p=>p.endsWith('.class')).map(bind);
const publicJavaClasses=walk(build+'/java-public').filter(p=>p.endsWith('.class')).map(bind);
for(const abi of ['x86_64','arm64-v8a']){
 const record=read(folder+'/'+abi+'-build.json');if(record.commands.length!==2||record.commands.some(x=>x.exitCode!==0))throw Error('ABI commands');
 for(const part of ['normal','jni']){const symbols=fs.readFileSync(`${folder}/${abi}-${part}-symbols.raw.txt`,'utf8');if(/nh_test_|nr_test_|nrf_test_|public_seal|public_unseal|mbedtls_gcm/.test(symbols))throw Error('test symbol in normal library');}
 if(!fs.readFileSync(folder+'/'+abi+'-compat-build.raw.txt','utf8').includes('Linking C executable custody_publication_compatibility'))throw Error('compat build missing');
}
const runtime=read(folder+'/execution.json'),compatibility=read(folder+'/compatibility-execution.json');
if([...runtime.commands,...compatibility.commands].some(x=>x.exitCode!==0))throw Error('runtime status');
if(!fs.readFileSync(folder+'/runtime.stdout.raw','utf8').includes('groups=23 assertions=268 zeroized_calls=1658'))throw Error('runtime facts');
if(!fs.readFileSync(folder+'/java-public.raw.txt','utf8').includes('checks=14'))throw Error('JDK result');
if(!fs.readFileSync(folder+'/compatibility-runtime.stdout.raw','utf8').includes('PASS changed synchronous-host compatibility'))throw Error('compat result');
const external=read(folder+'/external-review-association.json');
const producer=external.node61.validation.execution.run;
const producerRaw=walk(producer).map(bind);
const stdout=fs.readFileSync(producer+'/linux-identity-consumer.stdout.raw','utf8');
if((stdout.match(/^--- PASS:/gm)||[]).length!==4||(stdout.match(/--- PASS:/g)||[]).length!==10||stdout.includes('FAIL'))throw Error('node producer raw counts');
const current=read('docs/progress/current.json');
const sourceSnapshot=read(folder+'/source-snapshot-before.json');
const context=new Set(['AI_HANDOFF.md','docs/development-plan.md','docs/milestone-versioning.md','docs/module-map.md','docs/protocol-v1.md','docs/engineering-standards.md','docs/consensus-baseline.md','docs/execution-baseline.md','docs/p2p-baseline.md','docs/sol-reuse-review.md','docs/wallet-agent-design.md','docs/node-panel-design.md','docs/studio-design-direction.md','docs/button-material-design.md','superfast-wallet/DESIGN.md','superfast-admin/DESIGN.md']);
const g=spawnSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8',windowsHide:true});if(g.status!==0)throw Error('git listing');
const selected=[...new Set(g.stdout.split('\0').filter(Boolean))].filter(p=>{
 if(context.has(p)||p.startsWith('docs/protocol-freeze/'))return true;
 if(/^(docs|node_modules|\.build|\.runtime|work)\//.test(p))return false;
 if(/(^|\/)(design|\.gradle|Pods|DerivedData|build|Generated Files)\//.test(p))return false;
 if(/\.md$/i.test(p)&&!/(^|\/)AGENTS\.md$/.test(p))return false;
 return true;
}).sort();
const hash=p=>{if(!fs.existsSync(p))return'deleted';const b=fs.readFileSync(p),s=b.toString('utf8');return sha(!b.includes(0)&&Buffer.from(s).equals(b)?s.replaceAll('\r\n','\n'):b);};
const before=new Map(sourceSnapshot.entries.map(x=>[x.path,x.sha256]));
const own=new Set([...sources.map(x=>x.path),'docs/protocol-freeze/manifest.json']);
const nodeOwned=new Set(['native/node-runtime/internal/recovery/enrollment.go','native/node-runtime/internal/recovery/development_identity_consumer_linux_test.go']);
const changes=selected.filter(p=>before.get(p)!==hash(p)).map(p=>({path:p,kind:before.has(p)?'changed':'added',owner:own.has(p)?'wallet_current_batch':nodeOwned.has(p)?'node010_reviewed_preserved':'UNCLASSIFIED',before:before.get(p)??null,after:hash(p)}));
const removed=[...before.keys()].filter(p=>!selected.includes(p));
if(changes.some(x=>x.owner==='UNCLASSIFIED')||removed.length)throw Error('ownership drift '+JSON.stringify({changes:changes.filter(x=>x.owner==='UNCLASSIFIED'),removed}));
const audit={at:new Date().toISOString(),beforeDigest:sourceSnapshot.sourceDigest,beforeCount:before.size,afterCount:selected.length,changes,removed,unknown:0,unrelatedDirtyPreserved:true};
fs.writeFileSync(folder+'/ownership-audit.json',JSON.stringify(audit,null,2)+'\n');
const closure={batch:'NATIVE-CUSTODY-PUBLICATION-20261016',dispatch:'MANAGER-WALLET-005',at:new Date().toISOString(),stage:'native_async_creation_and_create_only_ciphertext_publication_precursor_saved',sources,reused,preimages,binaries,javaClasses,publicJavaClasses,
 passed:{nativeGroups:23,assertions:268,observedZeroizedCalls:1658,zeroizationObservationIsIndependentBusinessCases:false,newJdkChecks:14,affectedOldSynchronousCompatibilityCompositions:1,abiCompile:['Android API24 x86_64','Android API24 arm64-v8a'],javaCompile:'API36 declarations,JDK21 --release17',normalLibraryTestSeamsOrSoftwareGcm:false,ciSyntaxFormatPlan:'passed',registry:'passed; ready=false,514draft only'},
 runtime,compatibility,producerRaw,
 review:{selfReview:'complete; cancellation/expiry/no-refresh/cleanup/AAD/publication/unknown fact paths read',independentThisVersion:'not_run',olderReviewAssociation:folder+'/external-review-association.json',olderApprovalDoesNotCoverThisVersion:true,professional:'not_run',sideChannel:'not_run'},
 setupNotes:'Initial shell-quoted build runner creation failed and following command found no runner; saved build.cjs then both ABI builds succeeded. Original setup errors remain tool-history only; no fabricated raw. WSL startup stderr is UTF16 separate, not a test failure.',
 notRepeated:['old host-v1 30 groups/9 JDK groups','old minimum/full recovery suites','old AEAD/store/crypto/ledger suites','old node producer/kill suites','old APK build or Android UI checks'],
 notRun:['Android Context/JNI/AppUID execution','real Keystore create/authentication/original CryptoObject callback','protected native owner lifecycle/background/suspend/backup/import UI','actual Android/Ios secret creation/import or transaction signing','trusted account/simulation/node production submission/final receipt','current-version independent review and named professional/side-channel review','remote CI','physical IO faults/power loss'],
 explicitLimitations:['Fixed256-bit/index0/empty optional passphrase subset','No plaintext getter/backup boolean/JS entropy or secret bridging','Provider function pointers are internal trust, not hostile same-process isolation','Owner lifecycle must close; running provider/KDF/IO worker cannot be forcibly interrupted','Java elapsedRealtime and native CLOCK_MONOTONIC are separate clocks; only native recovery/registry/reaper share nr_monotonic_ms','Cancelled key creation/preparation may leave orphan wrapping alias, not deleted or silently reused','No production/RN UI enablement; current source is not installed APK'],
 manifest:revision,ownershipAudit:folder+'/ownership-audit.json',softwareVersion:'0.0.1',head:sourceSnapshot.gitHead,milestoneCompleted:false,productionFundingEnabled:false,
 deviceObservation:{serial:'11785d69',state:'offline',source:'read-only adb devices -l tool output in this batch; no duplicate probe/raw invented',installedApkUnchanged:true,configurationDataPreserved:true},
 processResources:'Both WSL public consumers exited; /tmp/superfast-custody-publication-bTn0Jj retained, no background test process. No APK build/install, key/PIN/credential/data operation or system/Windows toolchain installation.',
 next:['protected native owner/UI and backup-confirmation/import prerequisite implementation','real Android Context/JNI/AppUID/Keystore per-use authentication when device available and legitimate authentication prerequisites met','only after full protocol/stage/security prerequisites integrate trusted accounts/simulation/transaction-specific signing/node submission and real receipts']};
fs.writeFileSync(folder+'/closure.json',JSON.stringify(closure,null,2)+'\n');
fs.writeFileSync(folder+'/handoff.json',JSON.stringify({batch:closure.batch,dispatch:closure.dispatch,stage:'ready_for_scoped_review',closure:folder+'/closure.json',candidate:'0.63.0',artifacts:514,software:'0.0.1',passed:closure.passed,review:closure.review,next:closure.next,notRun:closure.notRun,milestoneCompleted:false,productionFundingEnabled:false},null,2)+'\n');
console.log(JSON.stringify({source: sources.length,reused:reused.length,binaries:binaries.length,java:javaClasses.length,publicJava:publicJavaClasses.length,producerRaw:producerRaw.length,ownership:{before:audit.beforeCount,after:audit.afterCount,changes:audit.changes.length,removed:audit.removed.length,unknown:0}}));
