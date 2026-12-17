const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const dir='docs/progress/evidence/native-task-journal-2026-10-13',out=dir+'/closing.json';
assert(!fs.existsSync(out));
const commands=[],sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const save=()=>fs.writeFileSync(out,JSON.stringify({at:new Date().toISOString(),commands},null,2)+'\n');
function run(name,args,expected=0){
 const r=cp.spawnSync(process.execPath,args,{windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});
 const streams={};for(const key of ['stdout','stderr']){const path=dir+`/closing-${commands.length}-${key}.raw`,raw=r[key]??Buffer.alloc(0);fs.writeFileSync(path,raw,{flag:'wx'});streams[key]={path,bytes:raw.length,sha256:sha(raw)};}
 const row={name,command:process.execPath,args,expectedExit:expected,actualExitCode:r.status,error:r.error?.code??null,...streams};commands.push(row);save();
 console.log(JSON.stringify({name,expected,actual:r.status}));assert(!r.error,name);assert.equal(r.status,expected,name);
}
const formats=['docs/module-map.md','docs/progress/evidence/native-task-journal-2026-10-13.md','docs/progress/current.json','docs/protocol-freeze/manifest.json'];
run('scoped-metadata-format',['node_modules/prettier/bin/prettier.cjs','--write',...formats]);
run('scoped-metadata-format-check',['node_modules/prettier/bin/prettier.cjs','--check',...formats]);
run('freeze-check',['scripts/check-protocol-freeze.mjs']);
run('freeze-not-ready',['scripts/check-protocol-freeze.mjs','--require-frozen'],1);
run('dirty-observation',['-e',"const r=require('node:child_process').spawnSync('git',['status','--short'],{windowsHide:true});process.stdout.write(r.stdout);process.stderr.write(r.stderr);process.exit(r.status??1)"]);
run('handoff-sync',['scripts/handoff.mjs','sync']);
run('handoff-check',['scripts/handoff.mjs','check']);
run('handoff-status',['scripts/handoff.mjs','status']);
const snapshot=JSON.parse(fs.readFileSync('docs/progress/source-snapshot.json'));
assert.equal(typeof snapshot.sourceDigest,'string');assert.equal(snapshot.sourceDigest.length,64);
const report=JSON.parse(fs.readFileSync(out));Object.assign(report,{result:'passed_metadata_closure_only',sourceSnapshot:{entries:snapshot.entries.length,sourceDigest:snapshot.sourceDigest,gitHead:snapshot.gitHead},nativeSuite:'failed',hardlinkGuards:'not_run',finalIndependentProbeEvidenceReview:'not_run',professionalApproval:false,milestoneCompleted:false,softwareVersion:JSON.parse(fs.readFileSync('package.json')).version});
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
const helpers=['task-journal-format.cjs','task-journal-native.cjs','task-journal-probe.cjs','task-journal-first-association.cjs','task-journal-source-review.cjs','task-journal-probe-source-review.cjs','task-journal-finish.cjs','task-journal-close.cjs'];
const archive=[];for(const file of helpers){const source='.build/'+file,target=dir+'/root-archive-'+file;fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);archive.push({source,target,sha256:sha(fs.readFileSync(target))});}
fs.writeFileSync(dir+'/helper-archive.json',JSON.stringify(archive,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(dir+'/finish-command-observation.json',JSON.stringify({command:'node .build/task-journal-finish.cjs',actualExitCode:0,toolChunk:'8697e7',rawStreamsCaptured:false,result:'closed_partial_candidate',source:archive.find(a=>a.source==='.build/task-journal-finish.cjs')},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({result:report.result,sourceDigest:snapshot.sourceDigest,entries:snapshot.entries.length,gitHead:snapshot.gitHead}));
