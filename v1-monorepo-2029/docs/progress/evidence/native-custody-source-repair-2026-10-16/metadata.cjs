const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/native-custody-source-repair-2026-10-16',build='.build/native-custody-source-repair-2026-10-16',llvm='F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/toolchains/llvm/prebuilt/windows-x86_64/bin';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),read=p=>JSON.parse(fs.readFileSync(p)),commands=[];
for(const x of read(dir+'/preimages.json')){
 if(sha(x.snapshot)!==x.sha256)throw Error('preimage drift');
 const name=x.path.split('/').at(-1),r=spawnSync('git',['diff','--no-index','--',x.snapshot,x.path],{encoding:'utf8',windowsHide:true});
 if(r.status!==1)throw Error('diff missing/failure');fs.writeFileSync(dir+'/'+name+'.diff',r.stdout);commands.push({name:'source-diff-'+name,exitCode:r.status,meaning:'expected1 means source differs, not test failure'});
}
for(const abi of ['arm64-v8a','x86_64']){
 for(const x of read(dir+'/'+abi+'-link-archives.json'))if(sha(x.path)!==x.sha256)throw Error('original archive drift');
 for(const[name,tool,args]of[['symbols','llvm-nm.exe',['-g','--defined-only',build+'/'+abi+'/libsuperfast_wallet_custody_host.so']],['elf','llvm-readelf.exe',['-h','-l',build+'/'+abi+'/libsuperfast_wallet_custody_host.so']]]){
  const r=spawnSync(llvm+'/'+tool,args,{encoding:'utf8',windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(`${dir}/${abi}-${name}.${k}.raw`,r[k]??'');if(r.status!==0)throw Error(name);
  if(name==='symbols'&&/nh_test_|nr_test_|nrf_test_|__wrap_|public_seal|public_unseal|mbedtls_gcm/.test(r.stdout))throw Error('test seam');commands.push({name:abi+'-'+name,exitCode:r.status,args});
 }
}
const public007=read('docs/progress/evidence/native-custody-observation-2026-10-16/closure.json');
for(const x of [...public007.sources,...public007.binaries,...public007.javaClasses])if(sha(x.path)!==x.sha256)throw Error('007 source/artifact changed '+x.path);
fs.writeFileSync(dir+'/metadata.json',JSON.stringify({at:new Date().toISOString(),commands,ordinaryStaticInspectionOnly:true,repairedComponentsExecuted:0,testsWritten:0,testsExecuted:0,bindingTransforms:0,old007:{newSources:9,binaries:12,java:31,unchanged:true},F001:'open independent execution not_run',sourceConcerns:'Q2 feedback source amended; Q1/Q3/JNI exception ordering changes are compile-only candidates'},null,2)+'\n');
console.log('Exact diffs/symbols/ELF saved;0079 sources/43 artifacts unchanged. No repaired component/test executed');
