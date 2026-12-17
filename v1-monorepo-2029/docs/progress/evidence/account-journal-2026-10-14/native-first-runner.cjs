// New package only: cross-compile Linux, run actual private Linux files.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.cwd(),dir='docs/progress/evidence/account-journal-2026-10-14',reportPath=dir+'/native-validation.json';
assert(!fs.existsSync(reportPath));
const stamp=Date.now(),build=path.join(root,'.build','account-journal-'+stamp);fs.mkdirSync(build,{recursive:true});
const binary=path.join(build,'account_journal_linux.test'),remote='/tmp/superfast-account-journal-'+stamp;
const go='F:/DependencyLibrary/golang/bin/go.exe',gofmt='F:/DependencyLibrary/golang/bin/gofmt.exe',wsl='C:/Windows/System32/wsl.exe';
const nodeDir=path.join(root,'superfas-node'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const paths=['docs/protocol-freeze/account-journal-candidate.md','superfas-node/internal/protocol/accountjournal/journal.go','superfas-node/internal/protocol/accountjournal/codec.go','superfas-node/internal/protocol/accountjournal/README.md','superfas-node/internal/protocol/accountjournal/journal_linux_test.go','superfas-node/internal/protocol/accountjournal/poison_boundary_test.go','tests/vectors/transactions/account_journal_reference.py','tests/vectors/transactions/account-journal-v0.1.json','tests/native/account-journal/README.md'];
const binding=p=>{const b=fs.readFileSync(p);return{path:p,bytes:b.length,sha256:sha(b),sha256LF:sha(b.toString('utf8').replaceAll('\r\n','\n'))};};
const before=paths.map(binding),start=JSON.parse(fs.readFileSync(dir+'/start.json'));
for(const b of start.protectedBindings)assert.equal(sha(fs.readFileSync(b.path)),b.sha256,b.path);
assert.equal(before[1].sha256,'d4809abb0e8ea24a587a944d468ee1cb9b3fb5dc2a5bf2f38645008509bcee6e');
assert.equal(before[4].sha256,'674d504aeab7d254b288aa879dc31eca4460f45619ae61ff14799de7042f3890');
assert.equal(before[5].sha256,'14653afbb7bcc23a85ba3b523517d8eb6ed5aa682a28ca8fac8c27012d1adf14');
assert.equal(before[7].sha256,'fbea7b0e44f315f631be78db0d47b18e32c71ca6db75998a793c1f69921d1fae');
const env={...process.env,GOOS:'linux',GOARCH:'amd64',CGO_ENABLED:'0',GOTOOLCHAIN:'local',GOWORK:'off',GOFLAGS:'-mod=readonly'};
const report={startedAt:new Date().toISOString(),result:'running',scope:'Only new accountjournal consumer Linux ELF; no old suite replay, production entry, signature/finality/funds or Windows product.',commands:[],sourceBindingsBefore:before,protectedBindings:start.protectedBindings,buildDirectory:path.relative(root,build).replaceAll('\\','/'),remoteDirectory:remote,selectedGoEnvironment:Object.fromEntries(['GOOS','GOARCH','CGO_ENABLED','GOTOOLCHAIN','GOWORK','GOFLAGS'].map(k=>[k,env[k]])),toolBindingsBefore:[go,gofmt,wsl].map(binding),resumption:{statusExit:0,statusToolChunk:'3a8e00',checkExit:1,checkToolChunk:'a6e476',reason:'Generated NEXT_TASK stale after in-progress batch start; owner/source evidence is retained, root will close with sync/check.'},professionalApproval:false,productionAccepted:false,fundsAuthorized:false,oldSuitesReplayed:false};
const save=()=>fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
function run(id,cmd,args,cwd=root,runEnv=process.env){
 const r=cp.spawnSync(cmd,args,{cwd,env:runEnv,windowsHide:true,timeout:150000,maxBuffer:24*1024*1024});
 const row={id,command:cmd,args,cwd,actualExitCode:r.status,error:r.error?.code??null};
 for(const k of ['stdout','stderr']){const p=dir+'/actual-'+id+'.'+k+'.raw',b=r[k]??Buffer.alloc(0);fs.writeFileSync(p,b,{flag:'wx'});row[k]={path:p,bytes:b.length,sha256:sha(b)};}
 report.commands.push(row);save();console.log(JSON.stringify({id,exit:r.status}));
 if(r.status!==0||r.error){report.result='failed';report.failedCommand=id;report.sourceBindingsAfter=paths.map(binding);save();throw Error('command failed: '+id);}
 return (r.stdout??Buffer.alloc(0)).toString('utf8');
}
function parseObjects(text){const values=[];let depth=0,start=-1,quoted=false,escaped=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}if(c==='"'){quoted=true;continue;}if(c==='{'){if(depth===0)start=i;depth++;}else if(c==='}'){depth--;if(depth===0){values.push(JSON.parse(text.slice(start,i+1)));start=-1;}}}assert.equal(depth,0);return values;}
function providerBindings(packages){const files=new Set();for(const p of packages){if(!p.Dir)continue;for(const key of ['GoFiles','CgoFiles','SFiles','TestGoFiles','XTestGoFiles'])for(const f of p[key]??[])files.add(path.resolve(p.Dir,f));}return [...files].sort().map(binding);}
save();
try{
 for(let i=0;i<paths.length;i++)fs.copyFileSync(paths[i],dir+'/native-source-'+i+'.snapshot',fs.constants.COPYFILE_EXCL);
 const fmt=run('new-go-format',gofmt,['-l',...paths.filter(p=>p.endsWith('.go'))]);assert.equal(fmt.trim(),'');
 run('new-material-format',process.execPath,['node_modules/prettier/bin/prettier.cjs','--check',...paths.filter(p=>p.endsWith('.md')||p.endsWith('.json'))]);
 run('go-environment',go,['env','GOVERSION','GOOS','GOARCH','CGO_ENABLED','GOROOT'],nodeDir,env);
 const listed=run('selected-package-inputs',go,['list','-deps','-test','-json','./internal/protocol/accountjournal'],nodeDir,env);
 const packages=parseObjects(listed);report.providerBindingsBefore=providerBindings(packages);report.packageSelection=packages.filter(p=>p.ImportPath.includes('/accountjournal')).map(p=>({ImportPath:p.ImportPath,Dir:p.Dir,GoFiles:p.GoFiles,TestGoFiles:p.TestGoFiles,XTestGoFiles:p.XTestGoFiles}));save();
 run('new-package-vet',go,['vet','./internal/protocol/accountjournal'],nodeDir,env);
 run('new-linux-elf-build',go,['test','-c','-trimpath','-o',binary,'./internal/protocol/accountjournal'],nodeDir,env);
 report.binary=binding(binary);report.binary.path=path.relative(root,binary).replaceAll('\\','/');
 const elf=fs.readFileSync(binary);assert.equal(elf.subarray(0,6).toString('hex'),'7f454c460201');assert.equal(elf.readUInt16LE(18),62);report.elf={class:'ELF64',endianness:'little',machine:62,type:elf.readUInt16LE(16),platform:'Linux amd64'};save();
 run('elf-build-metadata',go,['version','-m',binary],nodeDir,env);
 const args=(...rest)=>['--distribution','Ubuntu','--exec',...rest];
 run('linux-private-directory',wsl,args('/usr/bin/mkdir','-m','0700',remote));
 const hostLinux='/mnt/f/workSpace2029/superfast/'+report.binary.path;
 run('linux-copy-elf',wsl,args('/usr/bin/install','-m','0755',hostLinux,remote+'/consumer'));
 const remoteHash=run('linux-elf-hash',wsl,args('/usr/bin/sha256sum',remote+'/consumer')).trim().split(/\s+/)[0];assert.equal(remoteHash,report.binary.sha256);
 report.actualKernel=run('linux-kernel',wsl,args('/usr/bin/uname','-r')).trim();
 report.actualUID=run('linux-uid',wsl,args('/usr/bin/id','-u')).trim();
 report.actualFilesystemMagic=run('linux-filesystem',wsl,args('/usr/bin/stat','--file-system','--format=%t',remote)).trim();
 const vector='/mnt/f/workSpace2029/superfast/tests/vectors/transactions/account-journal-v0.1.json';
 report.actualLinuxTestEnvironment={SUPERFAST_ACCOUNT_JOURNAL_VECTORS:vector,TMPDIR:remote};save();
 const output=run('new-linux-consumer',wsl,args('/usr/bin/env','SUPERFAST_ACCOUNT_JOURNAL_VECTORS='+vector,'TMPDIR='+remote,remote+'/consumer','-test.v','-test.count=1','-test.timeout=90s'));
 const passed=(output.match(/^\s*--- PASS:/gm)??[]).length,failed=(output.match(/^\s*--- FAIL:/gm)??[]).length,skipped=(output.match(/^\s*--- SKIP:/gm)??[]).length,top=(output.match(/^--- PASS:/gm)??[]).length;
 assert.equal(failed,0);assert.equal(skipped,0);assert(passed>0);assert.match(output,/real child pid \d+: durable Submit returned -> parent observed ACK -> SIGKILL -> exact state\/bytes reopen/);
 report.actualTestCounts={passed,failed,skipped,topLevelIncludingEmptyChildHelper:top,emptyChildHelper:1,behaviorTopLevel:top-1,privateScriptedUnknownErrorNegative:1};
 report.observations={actualFileTestsRun:true,actualSIGKILLAfterReturnedACK:true,physicalPowerLossRun:false,raceInstrumentationRun:false,allIOFaultCutsRun:false,productionEntryRun:false,signatureVerified:false,finalized:false,fundsAuthorized:false};
 report.sourceBindingsAfter=paths.map(binding);assert.deepEqual(report.sourceBindingsAfter,before);
 report.providerBindingsAfter=report.providerBindingsBefore.map(b=>binding(b.path));assert.deepEqual(report.providerBindingsAfter,report.providerBindingsBefore);
 report.toolBindingsAfter=[go,gofmt,wsl].map(binding);assert.deepEqual(report.toolBindingsAfter,report.toolBindingsBefore);
 for(const b of start.protectedBindings)assert.equal(sha(fs.readFileSync(b.path)),b.sha256,b.path);
 report.result='passed_scoped_linux_development_journal';report.sourceStable=true;report.protectedSourcesPreserved=true;report.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({result:report.result,counts:report.actualTestCounts,binarySHA256:report.binary.sha256,filesystemMagic:report.actualFilesystemMagic}));
}catch(error){if(report.result!=='failed')report.result='failed';report.failure=String(error.message);report.finishedAt=new Date().toISOString();save();process.exitCode=1;console.log(JSON.stringify({result:'failed',reason:error.message}));}
