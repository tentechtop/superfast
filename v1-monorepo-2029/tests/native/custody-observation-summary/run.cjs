const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/native-custody-observation-summary-2026-10-16',build='.build/native-custody-observation-summary-2026-10-16',jvm='D:/SoftwareSpace/JAVA/java21/jdk21/bin',old='.build/native-custody-source-repair-2026-10-16/java',android='F:/DependencyLibrary/AndroidSdk/platforms/android-36/android.jar';
if(fs.existsSync(dir+'/java-execution.json'))throw Error('already executed; preserve old raw');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),sources=['CustodyObservationSummary.java','CustodyObservationRequest.java','CustodyObservationPanel.java'].map(n=>'native/wallet-custody/android/src/main/java/com/superfast/walletcustody/'+n).concat('tests/native/custody-observation-summary/ObservationSummaryPublicTest.java');
const original=JSON.parse(fs.readFileSync('docs/progress/evidence/native-custody-source-repair-2026-10-16/closure.json')),oldClasses=original.javaClasses;
for(const x of oldClasses)if(sha(x.path)!==x.sha256)throw Error('old class drift');
fs.mkdirSync(build,{recursive:true});
const commands=[];
function run(name,program,args){const r=spawnSync(program,args,{encoding:null,windowsHide:true});for(const k of ['stdout','stderr'])fs.writeFileSync(`${dir}/${name}.${k}.raw`,r[k]??Buffer.alloc(0));commands.push({name,program,args,exitCode:r.status});fs.writeFileSync(dir+'/java-execution.json',JSON.stringify({commands,sources:sources.map(p=>({path:p,sha256:sha(p)})),oldClasses,scope:'compile new3 components+1 new public consumer; execute only packet/Summary/Request main on JDK, no panel/Android/JNI/auth/native fixture'},null,2)+'\n');if(r.error||r.status!==0)throw Error(name+' failed; raw saved');return r.stdout.toString('utf8');}
run('compile',jvm+'/javac.exe',['-J-Duser.language=en','-J-Dfile.encoding=UTF-8','--release','17','-implicit:none','-cp',[android,old].join(path.delimiter),'-d',build,...sources]);
const output=run('public-consumer',jvm+'/java.exe',['-Dfile.encoding=UTF-8','-cp',[build,old,android].join(path.delimiter),'com.superfast.walletcustody.ObservationSummaryPublicTest']);
for(const x of oldClasses)if(sha(x.path)!==x.sha256)throw Error('old class changed');
console.log(output.trim());
