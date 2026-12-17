const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const base='docs/progress/collaboration/node-infra/batches/linux-race-20261016',build='.build/collaboration/node-infra/linux-race-20261016';
const lock=JSON.parse(fs.readFileSync(base+'/toolchain-lock.json')),rows=[];
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
fs.mkdirSync(build+'/downloads',{recursive:true});
async function acquire(t){const out=build+'/downloads/'+t.filename,raw=base+'/acquire-'+t.name+'.raw.txt';
 if(fs.existsSync(out)&&sha(out)===t.sha256&&fs.statSync(out).size===t.bytes)return {...t,path:out,reused:true,verified:true};
 const args=['--fail','--location','--connect-timeout','15','--max-time','180','--retry','0','--output',out,t.url];
 const log=fs.openSync(raw,'w');
 const start=new Date().toISOString();const code=await new Promise((res,rej)=>{const p=cp.spawn('curl.exe',args,{windowsHide:true,stdio:['ignore',log,log]});p.on('error',rej);p.on('exit',res);});fs.closeSync(log);
 const bytes=fs.existsSync(out)?fs.statSync(out).size:0,digest=fs.existsSync(out)?sha(out):null;
 return {...t,start,end:new Date().toISOString(),command:{program:'curl.exe',args},exitCode:code,path:out,raw,actualBytes:bytes,actualSha256:digest,verified:code===0&&bytes===t.bytes&&digest===t.sha256};
}
(async()=>{const settled=await Promise.allSettled(lock.tools.map(acquire));for(let i=0;i<settled.length;i++)rows.push(settled[i].status==='fulfilled'?settled[i].value:{name:lock.tools[i].name,verified:false,error:String(settled[i].reason)});fs.writeFileSync(base+'/acquisition.json',JSON.stringify({at:new Date().toISOString(),tools:rows},null,2)+'\n');console.log(JSON.stringify(rows.map(r=>({name:r.name,verified:r.verified,bytes:r.actualBytes,exitCode:r.exitCode,error:r.error}))));if(rows.some(r=>!r.verified))process.exitCode=1;})();
