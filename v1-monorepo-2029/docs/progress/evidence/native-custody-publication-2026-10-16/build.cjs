const fs=require('node:fs'),{spawnSync}=require('node:child_process'),path=require('node:path');
const root=process.cwd(),abi=process.argv[2];
if(!['x86_64','arm64-v8a'].includes(abi))throw Error('ABI');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16';
const out=path.resolve('.build/native-custody-publication-2026-10-16',abi);
const cache=fs.readFileSync('.build/native-recovery-full-2026-10-16/arm64/CMakeCache.txt','utf8');
const args=['-S','native/wallet-custody/host','-B',out,'-G','Ninja',
 '-DCMAKE_MAKE_PROGRAM=F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/ninja.exe',
 '-DCMAKE_TOOLCHAIN_FILE=F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/build/cmake/android.toolchain.cmake',
 '-DANDROID_ABI='+abi,'-DANDROID_PLATFORM=android-24','-DNR_STATIC_PUBLIC_TEST='+(abi==='x86_64'?'ON':'OFF')];
for(const name of ['SECP256K1_SOURCE_DIR','MBEDTLS_SOURCE_DIR','ETHASH_SOURCE_DIR','UTF8PROC_SOURCE_DIR','NRF_VECTORS']){
 const line=cache.split(/\r?\n/).find(l=>l.startsWith(name+':'));if(!line)throw Error(name);args.push('-D'+name+'='+line.slice(line.indexOf('=')+1));
}
const commands=[];
function run(name,args){const r=spawnSync('F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/cmake.exe',args,{cwd:root,encoding:'utf8',windowsHide:true});fs.writeFileSync(`${folder}/${abi}-${name}.stdout.raw`,r.stdout??'');fs.writeFileSync(`${folder}/${abi}-${name}.stderr.raw`,r.stderr??'');commands.push({name,args,exitCode:r.status});fs.writeFileSync(`${folder}/${abi}-build.json`,JSON.stringify({commands},null,2)+'\n');if(r.status!==0||r.error)throw Error(name+' failed');}
run('configure',args);
run('build',['--build',out,'--target','custody_host','superfast_wallet_custody_host','custody_publication_test','-j','2']);
console.log(JSON.stringify({abi,result:'compiled',oldSuitesExecuted:false}));
