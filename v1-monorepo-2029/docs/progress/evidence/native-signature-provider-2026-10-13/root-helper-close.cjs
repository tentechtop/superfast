const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const dir='docs/progress/evidence/native-signature-provider-2026-10-13',read=p=>JSON.parse(fs.readFileSync(p)),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),lf=p=>hash(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n'));
const r={startedAt:new Date().toISOString(),result:'failed',scope:'New registry/progress/document closing only; no C/Python/client/Go/Android/old suite replay.',commands:[]};
function run(id,cmd,args,expectedExitCode=0){const startedAt=new Date().toISOString(),p=spawnSync(cmd,args,{encoding:null,windowsHide:true,timeout:180000,maxBuffer:16000000}),c={id,command:[cmd,...args],startedAt,finishedAt:new Date().toISOString(),actualExitCode:p.status,expectedExitCode,error:p.error?.code??null};for(const k of ['stdout','stderr']){const b=p[k]??Buffer.alloc(0),file=dir+'/closing-'+id+'.'+k+'.raw';fs.writeFileSync(file,b,{flag:'wx'});c[k]={path:file,bytes:b.length,rawSha256:hash(b)};}r.commands.push(c);assert.equal(p.error,undefined,id);assert.equal(p.status,expectedExitCode,id);return p.stdout.toString();}
try{
 const old=read('.build/nsp-old-manifest.json'),m=read('docs/protocol-freeze/manifest.json');assert.equal(m.candidateVersion,'0.37.0');assert.equal(m.domains.flatMap(d=>d.artifacts).length,285);for(const d of old.domains)assert.deepEqual(m.domains.find(n=>n.id===d.id).artifacts.slice(0,d.artifacts.length),d.artifacts);
 for(const a of m.domains.flatMap(d=>d.artifacts))assert.equal(lf(a.path),a.sha256,a.path);
 const metadata=['docs/protocol-freeze/manifest.json','docs/progress/current.json','docs/progress/SESSION_LOG.md','docs/progress/evidence/native-signature-provider-2026-10-13.md','docs/module-map.md','CHANGELOG.md'];
 run('format-write',process.execPath,['node_modules/prettier/bin/prettier.cjs','--write','--ignore-path','.build/empty-prettier-ignore',...metadata]);
 run('format-check',process.execPath,['node_modules/prettier/bin/prettier.cjs','--check','--ignore-path','.build/empty-prettier-ignore',...metadata]);
 for(const b of read(dir+'/engineering-review.json').bindings)assert.equal(lf(b.path),b.sha256LF,b.path);
 const freeze=JSON.parse(run('freeze-check',process.execPath,['scripts/check-protocol-freeze.mjs']));assert.equal(freeze.result,'passed');assert.equal(freeze.artifacts.length,285);assert.equal(freeze.ready,false);assert.equal(freeze.pending.length,41);r.freeze=freeze;
 assert.deepEqual(JSON.parse(run('freeze-ready',process.execPath,['scripts/check-protocol-freeze.mjs','--require-frozen'],1)),freeze);
 run('git-status','git',['status','--short']);
 run('handoff-sync',process.execPath,['scripts/handoff.mjs','sync']);
 run('handoff-check',process.execPath,['scripts/handoff.mjs','check']);
 const c=read('docs/progress/current.json'),s=read('docs/progress/source-snapshot.json');assert.equal(c.session.activeWorkPackage,null);assert.equal(c.workPackages.find(p=>p.id==='M0.04').status,'in_progress');r.sourceSnapshot={sourceDigest:s.sourceDigest,entries:s.entries.length,gitHead:s.gitHead,capturedAt:s.capturedAt};r.softwareVersion=read('package.json').version;assert.equal(r.softwareVersion,'0.0.1');r.previous275AndReviewedSourceStable=true;r.result='passed';r.actualExitCode=0;
}catch(e){r.error=e.stack;r.actualExitCode=1;}
r.finishedAt=new Date().toISOString();fs.writeFileSync(dir+'/closing.json',JSON.stringify(r,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({result:r.result,commands:r.commands.length,sourceSnapshot:r.sourceSnapshot,pending:r.freeze?.pending.length,error:r.error?.slice(0,1600)??null}));process.exitCode=r.actualExitCode;
