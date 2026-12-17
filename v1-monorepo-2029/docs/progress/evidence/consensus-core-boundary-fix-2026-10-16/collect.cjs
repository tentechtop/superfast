const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../..'),prefix='docs/progress/evidence/consensus-core-boundary-fix-2026-10-16/';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(path.join(root,p));
const json=p=>JSON.parse(read(p)),describe=p=>({path:p,bytes:read(p).length,sha256:sha(read(p))});
const save=(n,v)=>fs.writeFileSync(path.join(__dirname,n),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const prep=json(prefix+'preparation.json'),before=json(prefix+'runtime-before-01-result.json'),after=json(prefix+'runtime-after-01-result.json');
if(before.status!=='two_expected_old_source_regressions_recorded'||after.status!=='related_package_passed')throw new Error('Runtime result missing');
const oldExecutions=before.executions.map(e=>{const raw=read(prefix+e.stdout).toString('utf8');return {selector:e.selector,exitCode:e.exitCode,classification:e.classification,stdout:describe(prefix+e.stdout),stderr:describe(prefix+e.stderr),actualFailure:raw.trim()};});
if(oldExecutions.length!==2||oldExecutions.some(e=>e.exitCode!==1||!e.actualFailure.includes('--- FAIL:')))throw new Error('Expected old failures not observed');
const finalRaw=read(prefix+after.executions[0].stdout).toString('utf8');
const tops=[...finalRaw.matchAll(/^--- PASS: (Test\S+)/gm)].map(m=>m[1]);
const children=[...finalRaw.matchAll(/^\s+--- PASS: (Test\S+)/gm)].map(m=>m[1]);
if(after.executions.length!==1||after.executions[0].exitCode!==0||tops.length!==28||/--- FAIL:|WARNING: DATA RACE|^FAIL$/m.test(finalRaw))throw new Error('Final related run mismatch');
const modulePath='tests/protocol/consensus-core-candidate';
const names=[...prep.sources.map(s=>s.path),modulePath+'/kernel_test.go'].sort();
const staged=json(prefix+'runtime-after-01-source-manifest.json');
const files=names.map(p=>{const item=describe(p),s=staged.find(s=>s.path===p);if(!s||s.sha256!==item.sha256)throw new Error('Final source drift: '+p);return item;});
const changed=files.filter(f=>{const old=prep.sources.find(s=>s.path===f.path);return !old||old.sha256!==f.sha256;});
const allowed=new Set(['kernel.go','responsibility.go','README.md','kernel_test.go'].map(n=>modulePath+'/'+n));
if(changed.length!==4||changed.some(f=>!allowed.has(f.path)))throw new Error('Unexpected source changes');
const retainedInputs=prep.inputs.filter(i=>!['docs/progress/current.json','docs/progress/SESSION_LOG.md'].includes(i.path)).map(i=>({...i,actualSha256:sha(read(i.path)),unchanged:sha(read(i.path))===i.sha256}));
if(retainedInputs.some(i=>!i.unchanged))throw new Error('Read-only input changed');
fs.mkdirSync(path.join(__dirname,'source'));
const changes=[];
for(const f of files){
 const dest=path.join(__dirname,'source',f.path.slice(modulePath.length+1));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,f.path),dest,fs.constants.COPYFILE_EXCL);
 if(!changed.includes(f))continue;
 const previous=prep.sources.find(s=>s.path===f.path),beforePath=previous?path.join(__dirname,'before',f.path):path.join(__dirname,'empty-before-new-test');
 if(!previous)fs.writeFileSync(beforePath,'',{flag:'wx'});
 const args=['-c','core.autocrlf=false','diff','--no-index','--no-ext-diff','--no-textconv','--',beforePath,path.join(root,f.path)];
 const r=spawnSync('git',args,{cwd:root,shell:false,maxBuffer:8*1024*1024});
 if(![0,1].includes(r.status)||r.signal||r.error)throw new Error('Diff failed');
 const name=path.basename(f.path)+'.diff';fs.writeFileSync(path.join(__dirname,name),r.stdout,{flag:'wx'});fs.writeFileSync(path.join(__dirname,name+'.stderr.raw'),r.stderr,{flag:'wx'});
 changes.push({path:f.path,old:previous??{exists:false},current:f,diff:describe(prefix+name),command:{program:'git',args,exitCode:r.status,signal:r.signal,spawnError:r.error?.code??null}});
}
save('source-manifest.json',{format:'superfast.consensus-core.boundary-source.v1',files,changes,unchangedNewModuleFiles:files.filter(f=>!changed.includes(f)),retainedInputs});
save('execution-association.json',{
 oldReproduction:{sourceBasis:before.sourceBasis,binary:before.binary,regressionInput:before.regressionInput,executions:oldExecutions,old020GroupsExecuted:0,meaning:'Two new public regressions fail on fixed020 final production sources; panic escaped was observed, reentrant deadlock not dynamically reproduced on old source'},
 repairedExecution:{phase:after.phase,binary:after.binary,exitCode:0,topLevelPasses:tops.length,subcasePasses:children.length,topLevelTests:tops,subcases:children,
  old020RelatedGroups:14,newBoundaryGroups:14,reasonForRelatedRerun:'Both shared QC ingress and Persist/failure paths changed; all existing fourteen local groups are affected. No external crypto/model/runtime/wallet suite executed.',
  observedConcurrentOrder:finalRaw.match(/single observed linearization: ([^\r\n]+)/)?.[1]??'not_observed',raceWarnings:0,
  raceMeaning:'One actual concurrent ACK/conflict schedule plus controlled serial-order windows, not exhaustive scheduling',
  stdout:describe(prefix+after.executions[0].stdout),stderr:describe(prefix+after.executions[0].stderr),metadata:describe(prefix+'runtime-after-01-execute-1.metadata.json')},
 regressionPredicateAssociation:describe(prefix+'regression-association.json'),
 sourceInputs:after.sourceFiles,stagedSourceManifest:after.sourceManifest,
 beforeResult:describe(prefix+'runtime-before-01-result.json'),afterResult:describe(prefix+'runtime-after-01-result.json'),
 notRun:['external old suites','physical full-state transaction/recovery','production Sign/QC2/finality/network','Android/device/auth/wallet015/F001','funds','professional/full freeze'],
 storePremise:'Positive ACK remains an explicit public in-memory structural echo, not physical durability or production permission',
 collector:describe(prefix+'collect.cjs')
});
console.log(JSON.stringify({files:files.length,changed:changed.length,top:tops.length,subcases:children.length,oldFailures:oldExecutions.length}));
