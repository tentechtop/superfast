const fs=require('node:fs'),crypto=require('node:crypto'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/custody-observation-summary-env-fix-2026-10-16',runner='tests/native/custody-observation-summary/check.cjs',sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
if(fs.existsSync(dir+'/verification.json'))throw Error('already verified');
const source=fs.readFileSync(runner,'utf8'),start=source.indexOf('const env = { ...process.env };'),end=source.indexOf('result = spawnSync',start);if(start<0||end<start)throw Error('filter block');
const filter=source.slice(start,end),names=['CLASSPATH','JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','JDK_JAVA_OPTIONS','JDK_JAVAC_OPTIONS'];
const before=fs.readFileSync(dir+'/check.cjs.before','utf8'),oldStart=before.indexOf('const env = { ...process.env };'),oldEnd=before.indexOf('result = spawnSync',oldStart);
if(source.slice(0,start)!==before.slice(0,oldStart)||source.slice(end)!==before.slice(oldEnd))throw Error('outside env filter drift');
const fixture={PUBLIC_KEEP:'public',JAVA_HOME:'public-jdk',ANDROID_HOME:'public-sdk'};
for(const name of names){fixture[name]='public-synthetic';fixture[name.toLowerCase()]='public-synthetic';}
Object.freeze(fixture);const fixtureKeys=Object.keys(fixture).sort();let checks=0;
function ok(value){++checks;if(!value)throw Error('public env check '+checks);}
const windows=vm.runInNewContext(filter+'\nenv',{process:{platform:'win32',env:fixture}});
const posix=vm.runInNewContext(filter+'\nenv',{process:{platform:'linux',env:fixture}});
for(const name of names){ok(!(name in windows));ok(!(name.toLowerCase() in windows));ok(!(name in posix));ok(name.toLowerCase() in posix);}
for(const key of ['PUBLIC_KEEP','JAVA_HOME','ANDROID_HOME']){ok(windows[key]===fixture[key]);ok(posix[key]===fixture[key]);}
ok(JSON.stringify(Object.keys(fixture).sort())===JSON.stringify(fixtureKeys));
// Use the real runner/JDK/SDK once. Only this child's environment is controlled.
const env={...process.env};for(const key of Object.keys(env))if(names.includes(process.platform==='win32'?key.toUpperCase():key))delete env[key];
const injectedKey=process.platform==='win32'?'jDk_JaVaC_oPtIoNs':'JDK_JAVAC_OPTIONS';
env[injectedKey]='--superfast-public-option-that-must-be-filtered';
const out=fs.openSync(dir+'/entry.stdout.raw','wx'),err=fs.openSync(dir+'/entry.stderr.raw','wx');let result;
try{result=spawnSync(process.execPath,[runner],{env,windowsHide:true,shell:false,stdio:['ignore',out,err]});}finally{fs.closeSync(out);fs.closeSync(err);}
fs.writeFileSync(dir+'/invocation.json',JSON.stringify({program:process.execPath,args:[runner],exitCode:result.status,signal:result.signal,injectedKey,value:'public invalid javac-option sentinel; no real environment values recorded',knownSanitizedNames:names,globalEnvironmentModified:false,oldRunnerExecuted:false},null,2)+'\n');
if(result.error||result.status!==0)throw Error('entry failed; raw saved');
const stdout=fs.readFileSync(dir+'/entry.stdout.raw','utf8'),match=stdout.match(/Public Java check output: (\.build\/check-custody-observation-summary\/run-[A-Za-z0-9]+)/);if(!match)throw Error('execution path');
const executionPath=match[1]+'/execution.json',execution=JSON.parse(fs.readFileSync(executionPath));if(execution.result!=='passed'||execution.commands.length!==4||execution.commands.some(x=>x.exitCode!==0))throw Error('JVM commands');
if(!stdout.includes('groups=16 checks=232')||!stdout.includes('original=10/153 reused; added=6/79'))throw Error('unexpected component version');
fs.writeFileSync(dir+'/verification.json',JSON.stringify({at:new Date().toISOString(),runner:{path:runner,sha256:sha(runner)},scope:'only known5 env option filtering; actual source filter block used,not a copied runner/filter',pure:{checks,windowsRemovedCanonicalAndLowercase:names,posixRemovedExactOnly:names,inputFixtureUnmodified:true,arbitraryEnvironmentValuesRecorded:false},actual:{platform:process.platform,entryRuns:1,injectedKey,jvmCommands:execution.commands.map(x=>({name:x.name,exitCode:x.exitCode})),execution:{path:executionPath,sha256:sha(executionPath)},publicAssertions:'16/232 reused only,no new business/security credit',actualAndroid:'not_run'},linux:'not_run,no tools installed',remote:'not_run',F001:'open'},null,2)+'\n');
console.log(JSON.stringify({sourceFilterChecks:checks,actualEntry:'passed once with public invalid compiler-option sentinel',jvmCommands:4,knownOptions:5,realEnvironmentValuesLogged:false,linux:'not_run',remote:'not_run'}));
