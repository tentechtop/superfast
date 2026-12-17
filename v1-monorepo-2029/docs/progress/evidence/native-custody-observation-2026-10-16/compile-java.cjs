const fs=require('node:fs'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-custody-observation-2026-10-16',src='native/wallet-custody/android/src/main/java/com/superfast/walletcustody',out='.build/native-custody-observation-2026-10-16/java';
fs.mkdirSync(out,{recursive:true});const sources=fs.readdirSync(src).filter(p=>p.endsWith('.java')).map(p=>src+'/'+p);
const args=['-J-Duser.language=en','-J-Dfile.encoding=UTF-8','--release','17','-cp','F:/DependencyLibrary/AndroidSdk/platforms/android-36/android.jar','-d',out,...sources];
const r=spawnSync('D:/SoftwareSpace/JAVA/java21/jdk21/bin/javac.exe',args,{encoding:null,windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(dir+'/java-compile.'+k+'.raw',r[k]??Buffer.alloc(0));
fs.writeFileSync(dir+'/java-execution.json',JSON.stringify({args,exitCode:r.status,sources:sources.map(p=>({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')})),scope:'compile new public observation adapter with unchanged006 classes only, no Android runtime/key access/old tests'},null,2)+'\n');
if(r.error||r.status!==0)throw Error('Java compile');console.log('Observation Java compiled; no runtime/key access');
