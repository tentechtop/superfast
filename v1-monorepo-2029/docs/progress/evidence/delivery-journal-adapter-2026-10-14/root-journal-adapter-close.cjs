const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',out=dir+'/closing.json';assert(!fs.existsSync(out));
const commands=[],sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const save=()=>fs.writeFileSync(out,JSON.stringify({at:new Date().toISOString(),commands},null,2)+'\n');
function run(name,args,expected=0){const r=cp.spawnSync(process.execPath,args,{windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});const row={name,command:process.execPath,args,expectedExit:expected,actualExitCode:r.status,error:r.error?.code??null};for(const key of ['stdout','stderr']){const path=dir+`/closing-${commands.length}-${key}.raw`,b=r[key]??Buffer.alloc(0);fs.writeFileSync(path,b,{flag:'wx'});row[key]={path,bytes:b.length,sha256:sha(b)};}commands.push(row);save();console.log(JSON.stringify({name,exit:r.status,expected}));assert(!r.error);assert.equal(r.status,expected,name);}
const paths=['docs/module-map.md','docs/wallet-transfer-integration.md','docs/progress/evidence/delivery-journal-adapter-2026-10-14.md','docs/progress/current.json','docs/protocol-freeze/manifest.json'];
run('metadata-format',['node_modules/prettier/bin/prettier.cjs','--write',...paths]);
run('metadata-format-check',['node_modules/prettier/bin/prettier.cjs','--check',...paths]);
run('freeze-check',['scripts/check-protocol-freeze.mjs']);
run('freeze-not-ready',['scripts/check-protocol-freeze.mjs','--require-frozen'],1);
run('dirty-observation',['-e',"const r=require('node:child_process').spawnSync('git',['status','--short'],{windowsHide:true});process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exit(r.status??1)"]);
run('handoff-sync',['scripts/handoff.mjs','sync']);run('handoff-check',['scripts/handoff.mjs','check']);
const snapshot=JSON.parse(fs.readFileSync('docs/progress/source-snapshot.json'));assert.equal(typeof snapshot.sourceDigest,'string');
const report=JSON.parse(fs.readFileSync(out));Object.assign(report,{result:'passed_metadata_closure_only',sourceSnapshot:{entries:snapshot.entries.length,sourceDigest:snapshot.sourceDigest,gitHead:snapshot.gitHead},independentReview:'not_run',nativeJournalIntegration:'not_run',walletTransferClosed:false,milestoneCompleted:false,softwareVersion:JSON.parse(fs.readFileSync('package.json')).version});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
const names=['journal-adapter-start.cjs','journal-adapter-validate.cjs','journal-adapter-cancel-check.cjs','journal-adapter-incremental.cjs','journal-adapter-associate.cjs','journal-adapter-register.cjs','journal-adapter-close.cjs'];
const archive=names.map(name=>{const source='.build/'+name,target=dir+'/root-'+name;fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);return{source,target,sha256:sha(fs.readFileSync(target))};});fs.writeFileSync(dir+'/helper-archive.json',JSON.stringify(archive,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({result:report.result,sourceDigest:snapshot.sourceDigest,entries:snapshot.entries.length,walletTransferClosed:false}));
