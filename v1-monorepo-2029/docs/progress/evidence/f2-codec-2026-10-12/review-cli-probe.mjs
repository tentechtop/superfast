import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const target='tests/protocol/encoding/vectors.json';
const digest=()=>createHash('sha256').update(readFileSync(target)).digest('hex');
const before=digest();
const checks=[];
for(const arg of ['tests/protocol/encoding/VECTORS.json','docs/progress/current.json','../outside.json','docs/progress/evidence/f2-codec-2026-10-12/sources.json']){
 const r=spawnSync(process.execPath,['tests/protocol/encoding/run.mjs','--output',arg],{encoding:'utf8',windowsHide:true});
 checks.push({arg,actualExitCode:r.status,result:r.status===1?'passed':'failed',stderrFirstLine:r.stderr.split('\n')[0],stdout:r.stdout});
}
const after=digest();
const result=before===after&&checks.every(c=>c.result==='passed')?'passed':'failed';
console.log(JSON.stringify({result,actualExitCode:result==='passed'?0:1,vectorsUnchanged:before===after,checks}));process.exitCode=result==='passed'?0:1;
