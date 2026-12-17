const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/wallet-observation-integration-2026-10-16',lib='native/wallet-observation/android',read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),commands=[];
if(fs.existsSync(dir+'/metadata.json'))throw Error('already inspected');
function walk(p){return fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(p+'/'+e.name):[p+'/'+e.name]);}
function fact(p){return {path:p,sha256:sha(p),bytes:fs.statSync(p).size};}
const buildLog=fs.readFileSync(dir+'/gradle-offline.raw.txt','utf8');if(!buildLog.includes('BUILD SUCCESSFUL')||!buildLog.includes(':app:compilePreviewKotlin')||!buildLog.includes(':superfast-wallet-observation:mergeReleaseNativeLibs'))throw Error('Gradle incomplete');
if(/^> Task .*:(?:assemble\w*|packagePreview|test\w*)(?:\s|$)/m.test(buildLog))throw Error('unexpected task');
const inputs=read(dir+'/gradle-java-inputs.json'),actualSources=inputs.sourceFiles.map(p=>path.relative(process.cwd(),p).split(path.sep).join('/'));
const required=['CustodyObservation.java','CustodyObservationPanel.java','CustodyObservationSummary.java','CustodyObservationRequest.java','AndroidVaultKeys.java','AndroidVaultAead.java','VaultAeadOperation.java','CustodyObservationPackage.java','CustodyObservationViewManager.java','BuildConfig.java'];
if(actualSources.length!==10||actualSources.some(p=>!required.includes(path.basename(p)))||required.some(n=>!actualSources.some(p=>path.basename(p)===n)))throw Error('Java source scope');
const javaClasses=walk(path.relative(process.cwd(),inputs.destination).split(path.sep).join('/')).filter(p=>p.endsWith('.class')).map(fact);
if(javaClasses.some(x=>/NativeVaultHost|NativeCustodyOwner|ProtectedCustodyActivity|SecretBuffer|PublicTest/.test(x.path)))throw Error('writer/test class included');
const nativeRoot=lib+'/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib',native=walk(nativeRoot).filter(p=>p.endsWith('.so')).map(fact);
if(native.length!==2||native.some(x=>path.basename(x.path)!=='libsuperfast_custody_observation.so'))throw Error('native packaging scope');
const llvm=process.env.ANDROID_HOME+'/ndk/27.1.12297006/toolchains/llvm/prebuilt/windows-x86_64/bin',cmake=process.env.ANDROID_HOME+'/cmake/3.22.1/bin';
function run(name,program,args){const r=spawnSync(program,args,{encoding:'utf8',windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(`${dir}/${name}.${k}.raw`,r[k]??'');commands.push({name,program,args,exitCode:r.status});if(r.error||r.status!==0)throw Error(name);return r.stdout;}
const cxx=walk(lib+'/.cxx').filter(p=>p.endsWith('/CMakeCache.txt'));
const normalGraph=[];
for(const x of native){const abi=x.path.split('/').at(-2),symbols=run(abi+'-symbols',llvm+'/llvm-nm.exe',['-g','--defined-only',x.path]);
const jni=symbols.split(/\r?\n/).filter(s=>s.includes('Java_'));if(jni.length!==1||!jni[0].includes('Java_com_superfast_walletcustody_CustodyObservation_nativeObserve')||/nh_test_|nr_test_|nrf_test_|__wrap_|public_gcm|public_seal|public_unseal|mbedtls_gcm/.test(symbols))throw Error('JNI/test seam');
run(abi+'-elf',llvm+'/llvm-readelf.exe',['-h','-l',x.path]);
const cache=cxx.find(p=>p.includes('/'+abi+'/'));if(!cache)throw Error('CMake cache');const folder=path.dirname(cache);
const graph=run(abi+'-normal-commands',cmake+'/ninja.exe',['-C',folder,'-t','commands','superfast_custody_observation']);
if(/nh_test_host|nr_test_provider|public_gcm|custody_observation_test|\b(?:NH|NR)_PUBLIC_TEST=1|__wrap_/.test(graph))throw Error('normal target graph contains tests');
normalGraph.push({abi,cache:fact(cache),normalCommands:fact(dir+'/'+abi+'-normal-commands.stdout.raw'),providerLock:fact('native/wallet-custody/recovery/provider-lock.json')});}
const libraryManifest=lib+'/build/intermediates/merged_manifest/release/processReleaseManifest/AndroidManifest.xml';
const appManifest='superfast-wallet/android/app/build/intermediates/merged_manifests/preview/processPreviewManifest/AndroidManifest.xml';
if(/<activity\b|<service\b|<receiver\b|<provider\b|<uses-permission\b/.test(fs.readFileSync(libraryManifest,'utf8')))throw Error('library manifest entry');
if(/ProtectedCustodyActivity|com\.superfast\.walletcustody/.test(fs.readFileSync(appManifest,'utf8')))throw Error('custody activity merged');
const appClass='superfast-wallet/android/app/build/tmp/kotlin-classes/preview/com/superfastwallet/MainApplication.class';
const code=run('app-package-bytecode',process.env.JAVA_HOME+'/bin/javap.exe',['-p','-c','-classpath','superfast-wallet/android/app/build/tmp/kotlin-classes/preview','com.superfastwallet.MainApplication']);if(!code.includes('CustodyObservationPackage'))throw Error('package not in compiled app');
const rn=read(dir+'/rn-compilation.json');if(rn.commands.length!==3||rn.commands.some(x=>x.exitCode!==0))throw Error('RN check');for(const x of rn.sources)if(sha(x.path)!==x.sha256)throw Error('RN source drift');
const apk='superfast-wallet/android/app/build/outputs/apk/preview/app-preview.apk',apkStat=fs.statSync(apk);
const preExistingApk={path:apk,sha256:sha(apk),bytes:apkStat.size,lastModified:apkStat.mtime.toISOString(),role:'pre-existing09:06:51local package,not built/installed or used as new validation;APK time matches opening tool observation'};
fs.writeFileSync(dir+'/metadata.json',JSON.stringify({at:new Date().toISOString(),commands,gradle:{correctedExit:0,scope:'offline libraryJava/appKotlin/normalJNI merge only',initialExit:1,initialFailure:'PowerShell split unquoted -D JVM argument into a Gradle task;raw retained;no new compile yet',initialRaw:dir+'/gradle-offline.initial.raw.txt',tasksExecuted:26,tasksUpToDate:65,readiness:'not Android running/no APK'},java:{explicitSourceCount:9,generatedBuildConfigCount:1,sources:actualSources.map(fact),classes:javaClasses},native,normalGraph,manifests:[fact(libraryManifest),fact(appManifest)],appKotlin:[fact(appClass)],rnArtifacts:read(dir+'/rn-artifacts.json'),preExistingApk,actualDevice:'opening ADB offline,no further calls',apkBuilt:false,deviceInstalled:false,authOrFundsEnabled:false,publicSuitesRepeated:false,F001:'open',admin:'not_integrated',ios:'not_integrated'},null,2)+'\n');
console.log(JSON.stringify({javaSources:'9 explicit+1 generated',classes:javaClasses.length,normalJniLibraries:native.length,onlyJni:'CustodyObservation.nativeObserve',appPackageCompiled:true,RN:'lint/Metro/Hermes passed',APK:'not_built',device:'offline/not_run'}));
