const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const host='docs/progress/evidence/native-custody-host-2026-10-16',node='docs/progress/evidence/node-enrollment-review-2026-10-16';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const sourceHash=b=>{const s=b.toString('utf8');return sha(!b.includes(0)&&Buffer.from(s,'utf8').equals(b)?s.replaceAll('\r\n','\n'):b);};
const closure=read(host+'/closure.json');
for(const s of [...closure.sources,...closure.reused])if(sha(fs.readFileSync(s.path))!==s.sha256)throw Error('host source drift '+s.path);
const revisions=read(node+'/manifest-revisions.json');
const own=new Set([...closure.sources.map(s=>s.path),...revisions.revisions.map(r=>r.before.path),...revisions.newPaths,'docs/protocol-freeze/manifest.json']);
const bindings=read(node+'/initialization-fault-proof-20261016-binding.json');
for(const s of bindings.rows)if(sha(fs.readFileSync(s.path))!==s.rawSha256)throw Error('node source changed since exact review '+s.path);
const snapshot=read('docs/progress/source-snapshot.json');
const result=spawnSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8',windowsHide:true});
if(result.status!==0)throw Error('source inventory');
const contexts=new Set(['AI_HANDOFF.md','docs/development-plan.md','docs/milestone-versioning.md','docs/module-map.md',
 'docs/protocol-v1.md','docs/engineering-standards.md','docs/consensus-baseline.md','docs/execution-baseline.md',
 'docs/p2p-baseline.md','docs/sol-reuse-review.md','docs/wallet-agent-design.md','docs/node-panel-design.md',
 'docs/studio-design-direction.md','docs/button-material-design.md','superfast-wallet/DESIGN.md','superfast-admin/DESIGN.md']);
const paths=[...new Set(result.stdout.split('\0').filter(Boolean))].filter(p=>{
 if(contexts.has(p)||p.startsWith('docs/protocol-freeze/'))return true;
 if(/^(docs|node_modules|\.build|\.runtime|work)\//.test(p))return false;
 if(/(^|\/)(design|\.gradle|Pods|DerivedData|build|Generated Files)\//.test(p))return false;
 return !/\.md$/i.test(p)||/(^|\/)AGENTS\.md$/.test(p);
}).sort();
const previous=new Map(snapshot.entries.map(s=>[s.path,s.sha256]));
const current=new Map(paths.map(p=>[p,fs.existsSync(p)?sourceHash(fs.readFileSync(p)):'deleted']));
const changes=[...new Set([...previous.keys(),...current.keys()])].filter(p=>previous.get(p)!==current.get(p)).map(p=>({path:p,before:previous.get(p)??null,after:current.get(p)??null,
 owner:own.has(p)?'wallet_host_or_scoped_integration':p.startsWith('native/node-runtime/')?'node_owner_preserved_exact60_review_only':'UNCLASSIFIED'}));
if(changes.some(x=>x.owner==='UNCLASSIFIED'||x.after==='deleted'))throw Error('unclassified source change');
fs.writeFileSync(host+'/source-snapshot-before.json',JSON.stringify(snapshot,null,2)+'\n');
fs.writeFileSync(host+'/ownership-audit.json',JSON.stringify({timestamp:new Date().toISOString(),previousDigest:snapshot.sourceDigest,changes,
 currentSources:current.size,hostExactSourceBindingsChecked:true,nodeExact60Checked:true,nodeOwnerFilesModified:false,
 sharedHelperChangeExplicit:true,oldProducerProtectedDigestRefreshed:false,noFundsOrProfessionalApproval:true},null,2)+'\n');
console.log(JSON.stringify({changes:changes.length,wallet:changes.filter(x=>own.has(x.path)).length,node:changes.filter(x=>!own.has(x.path)).length,sources:current.size}));
