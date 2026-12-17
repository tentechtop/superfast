const fs=require('node:fs'),crypto=require('node:crypto');
const dir=__dirname,sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),closure=JSON.parse(fs.readFileSync(dir+'/closure.json'));
let records=0;
function walk(x){
  if(!x||typeof x!=='object')return;
  if(x.path&&x.sha256&&/^[0-9a-f]{64}$/.test(x.sha256)){
    const target=x.snapshot||x.path;
    if(sha(target)!==x.sha256)throw Error('closure reference drift '+target);
    records++;
  }
  for(const q of Object.values(x))if(typeof q==='object')walk(q);
}
walk(closure);
const result={at:new Date().toISOString(),records,mismatches:0,mode:'metadata/file hashes only;no suite or runtime execution',closureSha256:sha(dir+'/closure.json'),initialVerifierFailure:'Opening generic walker used preimages.path (current source) instead of preimages.snapshot (saved before source),so reported App.tsx drift incorrectly;handoff source check independently passed.No actual source changed;aware target selection fixes verifier only.',sourceCount:839,sourceDigest:'951babf632ef04add2a3fc130bd8a58afadc0946ab04ed29ff7788dd1fa28412',freezeCheck:'exit0;ready=false',handoffSync:'exit0',handoffCheck:'exit0',F001:'open',milestoneCompleted:false};
fs.writeFileSync(dir+'/closing-verification.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({records,mismatches:0,sourceCount:839,F001:'open'}));
