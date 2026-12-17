const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const rows=[];
for(const [name,program,args] of [['status',process.execPath,['scripts/handoff.mjs','status']],['check',process.execPath,['scripts/handoff.mjs','check']],['git-status','git',['status','--short']]]){
 const startedAt=new Date().toISOString(),r=spawnSync(program,args,{cwd:root,shell:false,maxBuffer:64*1024*1024});
 const row={name,program,args,startedAt,endedAt:new Date().toISOString(),exitCode:r.status,signal:r.signal,spawnError:r.error?.code??null};
 for(const k of ['stdout','stderr']){const b=r[k]??Buffer.alloc(0),file='handoff-'+name+'.'+k+'.raw';fs.writeFileSync(path.join(__dirname,file),b,{flag:'wx'});row[k]={file,bytes:b.length,sha256:sha(b)};}
 fs.writeFileSync(path.join(__dirname,'handoff-'+name+'.metadata.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});rows.push(row);
}
fs.writeFileSync(path.join(__dirname,'handoff-observation.json'),JSON.stringify({rows,sync:'not_run_by_dispatch021',note:'Schema field corrected before this check; stale views/unreviewed source remain pending, not refreshed'},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(rows.map(r=>({name:r.name,exitCode:r.exitCode,stdoutBytes:r.stdout.bytes,stderrBytes:r.stderr.bytes}))));
