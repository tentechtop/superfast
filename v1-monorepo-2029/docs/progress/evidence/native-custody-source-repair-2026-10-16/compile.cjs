const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const folder='docs/progress/evidence/native-custody-source-repair-2026-10-16',build='.build/native-custody-source-repair-2026-10-16',mode=process.argv[2],commands=[];
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function run(name,program,args){const r=spawnSync(program,args,{encoding:null,windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(`${folder}/${mode}-${name}.${k}.raw`,r[k]??Buffer.alloc(0));commands.push({name,program,args,exitCode:r.status});fs.writeFileSync(folder+'/'+mode+'-compile.json',JSON.stringify({commands,scope:'static compilation only, no controller/JNI/UI program or consumer executed'},null,2)+'\n');if(r.error||r.status!==0)throw Error(name+' failed');}
if(mode==='java'){
 const src='native/wallet-custody/android/src/main/java/com/superfast/walletcustody',sources=fs.readdirSync(src).filter(n=>n.endsWith('.java')).map(n=>src+'/'+n);fs.mkdirSync(build+'/java',{recursive:true});
 fs.writeFileSync(folder+'/java-source.json',JSON.stringify(sources.map(p=>({path:p,sha256:sha(p)})),null,2)+'\n');
 run('declarations','D:/SoftwareSpace/JAVA/java21/jdk21/bin/javac.exe',['-J-Duser.language=en','-J-Dfile.encoding=UTF-8','--release','17','-cp','F:/DependencyLibrary/AndroidSdk/platforms/android-36/android.jar','-d',build+'/java',...sources]);
}else if(['arm64-v8a','x86_64'].includes(mode)){
 const old='.build/native-custody-owner-2026-10-16/'+mode;
 const archives=['libcustody_host.a','libcustody_storage.a','recovery/libsuperfast_recovery_provider.a','recovery/libnr_primitives.a','recovery/secp-build/lib/libsecp256k1.a'].map(n=>({path:old+'/'+n,sha256:sha(old+'/'+n),kind:n.includes('secp-build')?'existing producer auxiliary archive, not in006 closure binary array':'in006 closure binary array'}));
 fs.writeFileSync(folder+'/'+mode+'-link-archives.json',JSON.stringify(archives,null,2)+'\n');
 fs.writeFileSync(folder+'/'+mode+'-jni-source.json',JSON.stringify({path:'native/wallet-custody/android/jni/custody_host_jni.c',sha256:sha('native/wallet-custody/android/jni/custody_host_jni.c')},null,2)+'\n');
 const cmake='F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/cmake.exe';
 run('configure',cmake,['-S',folder,'-B',build+'/'+mode,'-G','Ninja','-DCMAKE_MAKE_PROGRAM=F:/DependencyLibrary/AndroidSdk/cmake/3.22.1/bin/ninja.exe','-DCMAKE_TOOLCHAIN_FILE=F:/DependencyLibrary/AndroidSdk/ndk/27.1.12297006/build/cmake/android.toolchain.cmake','-DANDROID_ABI='+mode,'-DANDROID_PLATFORM=android-24','-DSUPERFAST_ROOT='+process.cwd().split(path.sep).join('/'),'-DORIGINAL_ABI_DIR='+path.resolve(old).split(path.sep).join('/')]);
 run('jni',cmake,['--build',build+'/'+mode,'--target','superfast_wallet_custody_host','-j','2']);
}else throw Error('mode');
console.log(mode+' static compilation passed; no runtime validation executed');
