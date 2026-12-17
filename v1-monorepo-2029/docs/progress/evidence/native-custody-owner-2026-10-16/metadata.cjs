const fs=require('node:fs'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-owner-2026-10-16',llvm='F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/toolchains/llvm/prebuilt/windows-x86_64/bin',commands=[];
for(const abi of ['arm64-v8a','x86_64']){
 const base='.build/native-custody-owner-2026-10-16/'+abi;
 for(const [name,tool,args]of [['normal-symbols','llvm-nm.exe',['-g','--defined-only',base+'/libcustody_host.a',base+'/libsuperfast_wallet_custody_host.so']],['jni-elf','llvm-readelf.exe',['-h','-l',base+'/libsuperfast_wallet_custody_host.so']]]){
  const r=spawnSync(llvm+'/'+tool,args,{encoding:'utf8',windowsHide:true});for(const key of ['stdout','stderr'])fs.writeFileSync(`${folder}/${abi}-${name}.${key}.raw`,r[key]??'');commands.push({abi,name,args,exitCode:r.status});if(r.status!==0||r.error)throw Error(name);
  if(name==='normal-symbols'&&/nh_test_|nr_test_|nrf_test_|public_seal|public_unseal|mbedtls_gcm/.test(r.stdout))throw Error('test symbols');
 }
}
fs.writeFileSync(folder+'/native-metadata.json',JSON.stringify({commands,normalLibrariesExcludeTestSeamsAndSoftwareGcm:true},null,2)+'\n');console.log('Both ABI symbol/ELF metadata saved; normal libraries contain no test seams/software GCM');
