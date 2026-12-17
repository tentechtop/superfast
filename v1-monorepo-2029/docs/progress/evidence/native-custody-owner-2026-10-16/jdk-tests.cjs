const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-custody-owner-2026-10-16',out='.build/native-custody-owner-2026-10-16',java='D:/SoftwareSpace/JAVA/java21/jdk21/bin/java.exe',javac='D:/SoftwareSpace/JAVA/java21/jdk21/bin/javac.exe',base='native/wallet-custody/android/src/main/java/com/superfast/walletcustody';
const prior='docs/progress/collaboration/node-infra/reviews/custody-publication-cross-author-20261016/probe-sources';
const walk=p=>fs.readdirSync(p).flatMap(n=>fs.statSync(p+'/'+n).isDirectory()?walk(p+'/'+n):[p+'/'+n]);
const commands=[];
function run(name,program,args){const r=spawnSync(program,args,{encoding:'utf8',windowsHide:true,timeout:30000});fs.writeFileSync(`${dir}/${name}.stdout.raw`,r.stdout??'');fs.writeFileSync(`${dir}/${name}.stderr.raw`,r.stderr??'');commands.push({name,program,args,exitCode:r.status});fs.writeFileSync(dir+'/jdk-execution.json',JSON.stringify({commands,scope:'Public JDK buffer/epoch and real production controller with five original JNI declarations replaced by the existing cross-author ASM fixture; Android keys/context/auth/disk are stubs'},null,2)+'\n');if(r.error||r.status!==0)throw Error(name+' failed');if(name.endsWith('run'))console.log(r.stdout.trim());}
fs.mkdirSync(out+'/java',{recursive:true});fs.mkdirSync(out+'/jdk',{recursive:true});fs.mkdirSync(out+'/stop',{recursive:true});
const android=walk(base).filter(p=>p.endsWith('.java'));
const stub=walk(prior).filter(p=>p.endsWith('.java')&&!p.endsWith('/PendingDraftProbe.java')&&!p.endsWith('/Boundary.java'));
const sources=[...android,...stub,'tests/native/custody-owner/OwnerPublicTest.java','tests/native/custody-owner/PublicationStopTest.java','tests/native/custody-owner/Boundary.java'];
fs.writeFileSync(dir+'/java-execution-source.json',JSON.stringify([...new Set(sources)].map(p=>({path:p,sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')})),null,2)+'\n');
run('java-final-compile',javac,['-J-Duser.language=en','-J-Dfile.encoding=UTF-8','--release','17','-cp','F:/DependencyLibrary/AndroidSdk/platforms/android-36/android.jar','-d',out+'/java',...android]);
run('jdk-owner-compile',javac,['--release','17','-d',out+'/jdk',base+'/SecretBuffer.java',base+'/CustodyOwnerState.java',base+'/VaultPublicationResult.java','tests/native/custody-owner/OwnerPublicTest.java']);
run('jdk-owner-run',java,['-cp',out+'/jdk','com.superfast.walletcustody.OwnerPublicTest']);
run('jdk-stop-compile',javac,['--add-exports','java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED','-d',out+'/stop',...stub,base+'/NativeVaultHost.java',base+'/VaultPublicationResult.java','tests/native/custody-owner/PublicationStopTest.java','tests/native/custody-owner/Boundary.java']);
fs.copyFileSync(out+'/stop/com/superfast/walletcustody/NativeVaultHost.class',out+'/NativeVaultHost.untransformed.class');
run('jdk-stop-transform',java,['--add-exports','java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED','-cp',out+'/stop','TransformNativeBoundary',out+'/stop/com/superfast/walletcustody/NativeVaultHost.class']);
run('jdk-stop-run',java,['-cp',out+'/stop','com.superfast.walletcustody.PublicationStopTest',path.resolve(out+'/public-context')]);
