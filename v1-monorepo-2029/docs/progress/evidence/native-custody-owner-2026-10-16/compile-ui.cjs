const fs=require('node:fs'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-custody-owner-2026-10-16',src='native/wallet-custody/android/src/main/java/com/superfast/walletcustody';
const sources=fs.readdirSync(src).filter(n=>n.endsWith('.java')).map(n=>src+'/'+n);
const revision=process.argv[2]||'corrected';if(!/^[a-z]+$/.test(revision))throw Error('revision');
const args=['-J-Duser.language=en','-J-Dfile.encoding=UTF-8','--release','17','-cp','F:/DependencyLibrary/AndroidSdk/platforms/android-36/android.jar','-d','.build/native-custody-owner-2026-10-16/java',...sources];
const r=spawnSync('D:/SoftwareSpace/JAVA/java21/jdk21/bin/javac.exe',args,{encoding:null,windowsHide:true});
for(const key of ['stdout','stderr'])fs.writeFileSync(dir+'/java-ui-'+revision+'.'+key+'.raw',r[key]??Buffer.alloc(0));
fs.writeFileSync(dir+'/java-ui-'+revision+'-execution.json',JSON.stringify({args,exitCode:r.status,sources:sources.map(p=>({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')})),priorSetupFailure:'PowerShell argument parsing split unquoted -J-Duser.language=en; javac rejected .language=en (exit2), prior raw preserved, not source compile failure'},null,2)+'\n');
if(r.error||r.status!==0)throw Error('UI compile failed');console.log('Android Java corrected argument-array compile passed; prior shell failure retained, JDK tests not rerun');
