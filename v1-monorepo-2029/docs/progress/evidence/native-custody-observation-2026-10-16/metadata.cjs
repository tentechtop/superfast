const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-observation-2026-10-16',build='.build/native-custody-observation-2026-10-16',llvm='F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/toolchains/llvm/prebuilt/windows-x86_64/bin';
const commands=[];
for(const abi of ['arm64-v8a','x86_64'])for(const [name,tool,args]of[
 ['normal-symbols','llvm-nm.exe',['-g','--defined-only',build+'/'+abi+'/libcustody_observation.a',build+'/'+abi+'/libsuperfast_custody_observation.so']],
 ['jni-elf','llvm-readelf.exe',['-h','-l',build+'/'+abi+'/libsuperfast_custody_observation.so']]
]){const r=spawnSync(llvm+'/'+tool,args,{encoding:'utf8',windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(`${folder}/${abi}-${name}.${k}.raw`,r[k]??'');commands.push({abi,name,args,exitCode:r.status});if(r.status!==0)throw Error(name);if(name==='normal-symbols'&&/nh_test_|nr_test_|nrf_test_|__wrap_|public_seal|public_unseal|mbedtls_gcm/.test(r.stdout))throw Error('test seam');}
const old=JSON.parse(fs.readFileSync('docs/progress/evidence/native-custody-owner-2026-10-16/closure.json'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const x of [...old.sources,...old.reused,...old.binaries,...old.javaClasses,...old.publicClasses,...old.controllerFixtureClasses,old.originalControllerClass])if(sha(x.path)!==x.sha256)throw Error('006 changed '+x.path);
fs.writeFileSync(folder+'/metadata.json',JSON.stringify({commands,normalLibrariesExcludeTestSeamsAndSoftwareGcm:true,old006:{sourceFiles:49,binaries:16,java:29,publicJdk:6,controllerFixture:24,originalClass:1,unchanged:true}},null,2)+'\n');console.log('Normal symbols/ELF saved;00649 sources and76 original compiled artifacts unchanged');
