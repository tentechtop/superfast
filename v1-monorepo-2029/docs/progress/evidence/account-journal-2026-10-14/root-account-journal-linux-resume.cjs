const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.cwd(),dir='docs/progress/evidence/account-journal-2026-10-14',out=dir+'/linux-validation.json';assert(!fs.existsSync(out));
const first=JSON.parse(fs.readFileSync(dir+'/native-first.json')),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=p=>{const b=fs.readFileSync(p);return{path:p,bytes:b.length,sha256:sha(b),sha256LF:sha(b.toString('utf8').replaceAll('\r\n','\n'))};};
assert.equal(first.result,'failed');assert.equal(first.failedCommand,'linux-private-directory');assert.equal(first.commands.length,8);assert(first.commands.slice(0,7).every(c=>c.actualExitCode===0));
for(const b of first.sourceBindingsBefore)assert.deepEqual(binding(b.path),b);
for(const b of first.providerBindingsBefore)assert.deepEqual(binding(b.path),b);
for(const b of first.protectedBindings)assert.equal(sha(fs.readFileSync(b.path)),b.sha256);
assert.equal(sha(fs.readFileSync(first.binary.path)),first.binary.sha256);
const wsl='C:/Windows/System32/wsl.exe',remote='/tmp/superfast-account-journal-resume-'+Date.now();
const report={startedAt:new Date().toISOString(),result:'running',commands:[],reusedFirstBuild:{report:dir+'/native-first.json',binary:first.binary,elf:first.elf,successfulCommandsReused:first.commands.slice(0,7).map(c=>c.id),sourceBindings:first.sourceBindingsBefore,providerBindings:first.providerBindingsBefore},scope:'Actual first execution of the new Linux consumer, unchanged ELF; original WSL distro error preserved. No old test replay, rebuild, production entry or funds.',remoteDirectory:remote,recompiled:false,oldSuitesReplayed:false,professionalApproval:false,fundsAuthorized:false};
const save=()=>fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
function run(id,args){const r=cp.spawnSync(wsl,args,{windowsHide:true,timeout:150000,maxBuffer:8*1024*1024});const c={id,command:wsl,args,actualExitCode:r.status,error:r.error?.code??null};for(const key of ['stdout','stderr']){const p=dir+'/resume-'+id+'.'+key+'.raw',b=r[key]??Buffer.alloc(0);fs.writeFileSync(p,b,{flag:'wx'});c[key]={path:p,bytes:b.length,sha256:sha(b)};}report.commands.push(c);save();console.log(JSON.stringify({id,exit:r.status}));if(r.status!==0||r.error){report.result='failed';report.failedCommand=id;save();throw Error('command failed: '+id);}return r.stdout.toString(r.stdout.includes(0)?'utf16le':'utf8');}
save();try{
 const names=run('distro-discovery',['--list','--quiet']).replace(/^\uFEFF/,'').split(/[\r\n]+/).map(s=>s.trim()).filter(Boolean);assert(names.includes('Ubuntu-22.04'));report.availableDistributions=names;report.distribution='Ubuntu-22.04';save();
 const args=(...v)=>['--distribution',report.distribution,'--exec',...v];
 run('private-directory',args('/usr/bin/mkdir','-m','0700',remote));
 run('copy-elf',args('/usr/bin/install','-m','0755','/mnt/f/workSpace2029/superfast/'+first.binary.path,remote+'/consumer'));
 const hash=run('elf-hash',args('/usr/bin/sha256sum',remote+'/consumer')).trim().split(/\s+/)[0];assert.equal(hash,first.binary.sha256);report.remoteELFHash=hash;
 report.actualKernel=run('kernel',args('/usr/bin/uname','-r')).trim();report.actualUID=run('uid',args('/usr/bin/id','-u')).trim();
 report.actualFilesystemMagic=run('filesystem',args('/usr/bin/stat','--file-system','--format=%t',remote)).trim();
 const vector='/mnt/f/workSpace2029/superfast/tests/vectors/transactions/account-journal-v0.1.json';report.actualLinuxTestEnvironment={SUPERFAST_ACCOUNT_JOURNAL_VECTORS:vector,TMPDIR:remote};save();
 const text=run('consumer',args('/usr/bin/env','SUPERFAST_ACCOUNT_JOURNAL_VECTORS='+vector,'TMPDIR='+remote,remote+'/consumer','-test.v','-test.count=1','-test.timeout=90s'));
 const passed=(text.match(/^\s*--- PASS:/gm)??[]).length,failed=(text.match(/^\s*--- FAIL:/gm)??[]).length,skipped=(text.match(/^\s*--- SKIP:/gm)??[]).length,top=(text.match(/^--- PASS:/gm)??[]).length;
 assert.equal(failed,0);assert.equal(skipped,0);assert(passed>0);assert.match(text,/real child pid \d+: durable Submit returned -> parent observed ACK -> SIGKILL -> exact state\/bytes reopen/);
 report.actualTestCounts={passed,failed,skipped,topLevelIncludingEmptyChildHelper:top,emptyChildHelper:1,behaviorTopLevel:top-1,privateScriptedUnknownErrorNegative:1};
 report.observations={actualFileTestsRun:true,actualSIGKILLAfterReturnedACK:true,physicalPowerLossRun:false,raceInstrumentationRun:false,allIOFaultCutsRun:false,productionEntryRun:false,signatureVerified:false,finalized:false,fundsAuthorized:false};
 report.sourceBindingsAfter=first.sourceBindingsBefore.map(b=>binding(b.path));assert.deepEqual(report.sourceBindingsAfter,first.sourceBindingsBefore);
 report.providerBindingsAfter=first.providerBindingsBefore.map(b=>binding(b.path));assert.deepEqual(report.providerBindingsAfter,first.providerBindingsBefore);
 report.toolBindingsAfter=first.toolBindingsBefore.map(b=>binding(b.path));assert.deepEqual(report.toolBindingsAfter,first.toolBindingsBefore);
 for(const b of first.protectedBindings)assert.equal(sha(fs.readFileSync(b.path)),b.sha256);
 report.result='passed_scoped_linux_development_journal';report.sourceStable=true;report.protectedSourcesPreserved=true;report.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({result:report.result,counts:report.actualTestCounts,filesystemMagic:report.actualFilesystemMagic}));
}catch(e){report.result='failed';report.failure=e.message;report.finishedAt=new Date().toISOString();save();process.exitCode=1;console.log(JSON.stringify({result:'failed',reason:e.message}));}
