const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const dir='docs/progress/evidence/native-task-journal-2026-10-13',paths=['docs/protocol-freeze/native-task-journal-candidate.md','native/wallet-task-journal/README.md','tests/native/task-journal/README.md','tests/native/task-journal/fixtures.cjs','tests/vectors/wallet/task-journal-v0.1.json'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const before=paths.map((path,index)=>{const b=fs.readFileSync(path),snapshot=dir+'/preformat-'+index+'.snapshot';fs.writeFileSync(snapshot,b,{flag:'wx'});return{path,snapshot,sha256:sha(b)};});
const facts=JSON.parse(fs.readFileSync(paths.at(-1))),args=['node_modules/prettier/bin/prettier.cjs','--write',...paths],r=cp.spawnSync(process.execPath,args,{windowsHide:true,maxBuffer:4*1024*1024});
for(const k of ['stdout','stderr'])fs.writeFileSync(dir+'/scoped-format.'+k+'.raw',r[k]||Buffer.alloc(0),{flag:'wx'});
assert.equal(r.status,0);assert.deepEqual(JSON.parse(fs.readFileSync(paths.at(-1))),facts);
const after=paths.map(path=>({path,sha256:sha(fs.readFileSync(path))}));
fs.writeFileSync(dir+'/scoped-format.json',JSON.stringify({command:process.execPath,args,actualExitCode:r.status,before,after,wholeFactsParsedEqual:true,algorithmsReplayed:false},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({result:'passed',wholeFactsParsedEqual:true,changed:after.filter((b,i)=>b.sha256!==before[i].sha256).map(b=>b.path)}));
