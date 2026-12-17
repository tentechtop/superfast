const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/android-rn-journal-runtime-2026-10-14';
const read=p=>JSON.parse(fs.readFileSync(p)); const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=p=>{const b=fs.readFileSync(p);return{path:p,bytes:b.length,rawSha256:sha(b)}};
const sources=['runtime.ts','runtime.README.md','product-build.init.gradle','product-wallet-entry.js','product-admin-entry.js','product-runtime.README.md','tsconfig.json'].map(p=>'tests/native/task-journal-rn/'+p).concat(['docs/protocol-freeze/android-rn-journal-runtime-candidate.md','.github/workflows/android-rn-journal-runtime.yml']);
const start=read(dir+'/start.json');for(const b of start.protectedArtifacts)assert.equal(binding(b.path).rawSha256,b.rawSha256);
const reportPath=dir+'/product-build-sixth.json';assert(!fs.existsSync(reportPath));
const out=path.resolve('.build/android-rn-journal-runtime-'+Date.now());fs.mkdirSync(out);
const toolPaths=[process.execPath,'node_modules/typescript/bin/tsc','node_modules/prettier/bin/prettier.cjs','.build/android-rn-journal-gradle.ps1','.build/android-delivery-verify.ps1','scripts/verify-android-preview.ps1','scripts/verify-bundle-sources.mjs','F:/DependencyLibrary/AndroidSdk/platform-tools/adb.exe','F:/DependencyLibrary/AndroidSdk/build-tools/36.0.0/aapt.exe','D:/SoftwareSpace/JAVA/java21/jdk21/bin/java.exe','superfast-wallet/android/gradlew.bat','superfast-admin/android/gradlew.bat'];
const r={id:start.id,result:'running',startedAtUtc:new Date().toISOString(),outputDirectory:out,sourcesBefore:sources.map(binding),toolsBefore:toolPaths.map(binding),commands:[],apks:[],old406RawPreservedBefore:true,oldSuitesExecuted:false,remoteCIExecuted:false,completeWallet:false,fundsAuthorized:false,professionalApproval:false};
fs.copyFileSync('.build/android-rn-journal-build-sixth.cjs',dir+'/product-build-sixth-driver-before.snapshot',fs.constants.COPYFILE_EXCL);
fs.copyFileSync('.build/android-rn-journal-gradle.ps1',dir+'/product-gradle-sixth-driver-before.snapshot',fs.constants.COPYFILE_EXCL);
fs.mkdirSync(dir+'/source-sixth-before');for(const b of r.sourcesBefore)fs.copyFileSync(b.path,dir+'/source-sixth-before/'+b.path.replaceAll('/','__'),fs.constants.COPYFILE_EXCL);
const save=()=>fs.writeFileSync(reportPath,JSON.stringify(r,null,2)+'\n');
function run(id,cmd,args,timeout){save();let t=new Date().toISOString();let v=cp.spawnSync(cmd,args,{windowsHide:true,timeout,maxBuffer:30*1024*1024});let row={id,command:cmd,args,startedAtUtc:t,completedAtUtc:new Date().toISOString(),actualExitCode:v.status,error:v.error?.code??null};for(const k of ['stdout','stderr']){let p=dir+'/build-sixth-'+id+'.'+k+'.raw';fs.writeFileSync(p,v[k]??Buffer.alloc(0),{flag:'wx'});row[k]=binding(p)}r.commands.push(row);save();console.log(JSON.stringify({id,exit:v.status,error:row.error}));if(v.status!==0)console.log(String(v.stdout).slice(-3500)+String(v.stderr).slice(-1500));assert(!v.error,id);assert.equal(v.status,0,id);return v.stdout.toString()}
try{
 run('changed-format',process.execPath,['node_modules/prettier/bin/prettier.cjs','--ignore-path','','--check','tests/native/task-journal-rn/runtime.ts','tests/native/task-journal-rn/product-wallet-entry.js','tests/native/task-journal-rn/product-admin-entry.js','tests/native/task-journal-rn/runtime.README.md','tests/native/task-journal-rn/product-runtime.README.md'],60000);
 run('changed-typecheck',process.execPath,['node_modules/typescript/bin/tsc','-p','tests/native/task-journal-rn/tsconfig.json'],60000);


 for(const product of ['wallet','admin']){
  run(product+'-gradle','pwsh.exe',['-NoProfile','-File','.build/android-rn-journal-gradle.ps1','-Product',product],600000);
  const apkPath=path.join(out,'superfast-'+product+'-public-rn-journal-test.apk');fs.copyFileSync('superfast-'+product+'/android/app/build/outputs/apk/preview/app-preview.apk',apkPath,fs.constants.COPYFILE_EXCL);
  const verified=JSON.parse(run(product+'-verify','pwsh.exe',['-NoProfile','-File','.build/android-delivery-verify.ps1','-Product',product,'-Apk',apkPath],120000));assert.equal(verified.result,'passed');
  const badging=run(product+'-debug-metadata','F:/DependencyLibrary/AndroidSdk/build-tools/36.0.0/aapt.exe',['dump','badging',apkPath],30000);assert(badging.includes('application-debuggable'));
  const jni=JSON.parse(run(product+'-jni','pwsh.exe',['-NoProfile','-File','.build/android-rn-journal-jni.ps1','-Apk',apkPath],30000));assert.equal(jni.rawSha256,'7296229059f1cf3de16d7d6d965e8ba5ee72960ab855bd816f71fd7b3726005e');
  const mapPath='superfast-'+product+'/android/app/build/generated/sourcemaps/react/preview/index.android.bundle.map',map=read(mapPath);
  const bound=[];for(const p of ['tests/native/task-journal-rn/runtime.ts','tests/native/task-journal-rn/product-'+product+'-entry.js']){
   const indexes=map.sources.map((s,i)=>s.replaceAll('\\','/').endsWith(p)?i:-1).filter(i=>i>=0);assert.equal(indexes.length,1,p);assert.equal(map.sourcesContent[indexes[0]].replaceAll('\r\n','\n'),fs.readFileSync(p,'utf8').replaceAll('\r\n','\n'),p);bound.push(binding(p));
  }
  fs.copyFileSync(mapPath,path.join(out,product+'.composed.map'),fs.constants.COPYFILE_EXCL);
  r.apks.push({product,apk:binding(apkPath),verification:verified,debuggable:true,jni,composedMap:binding(path.join(out,product+'.composed.map')),testEntrySourceBindings:bound,deviceRuntime:'not_run'});save();
 }
 r.sourcesAfter=sources.map(binding);assert.deepEqual(r.sourcesAfter,r.sourcesBefore);for(const b of start.protectedArtifacts)assert.equal(binding(b.path).rawSha256,b.rawSha256);r.old406RawPreservedAfter=true;r.result='passed_scoped_test_entry_build';
}catch(e){r.result='failed';r.failure=e.stack}
r.completedAtUtc=new Date().toISOString();save();console.log(JSON.stringify({result:r.result,commands:r.commands.length,apks:r.apks.map(a=>({product:a.product,...a.apk})),failure:r.failure??null}));process.exitCode=r.result.startsWith('passed_')?0:1;
