const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const describe=p=>({path:p,bytes:fs.statSync(path.join(root,p)).size,sha256:sha(fs.readFileSync(path.join(root,p)))});
const save=(n,v)=>fs.writeFileSync(path.join(__dirname,n),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const old=JSON.parse(fs.readFileSync(path.join(root,'docs/progress/evidence/consensus-core-candidate-2026-10-16/source-manifest.json')));
const before=path.join(__dirname,'before');fs.mkdirSync(before);
const sources=old.files.map(x=>{const actual=describe(x.path);if(actual.sha256!==x.sha256)throw new Error('020 final source drift: '+x.path);const out=path.join(before,x.path);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(root,x.path),out,fs.constants.COPYFILE_EXCL);return actual;});
const inputs=['AGENTS.md','AI_HANDOFF.md','docs/progress/current.json','docs/progress/SESSION_LOG.md','docs/progress/source-snapshot.json','docs/protocol-freeze/manifest.json',
 'docs/progress/evidence/consensus-core-candidate-2026-10-16/closure.json','docs/progress/evidence/consensus-core-candidate-2026-10-16/source-manifest.json',
 'docs/progress/collaboration/node-infra/reviews/consensus-core-source-preflight-20261016/findings.json',
 'docs/progress/collaboration/node-infra/reviews/consensus-core-source-preflight-20261016/report.md',
 'docs/progress/collaboration/node-infra/reviews/consensus-core-source-preflight-20261016/closing-observation.json',
 'docs/protocol-freeze/consensus-state-machine.md','docs/protocol-freeze/recovery-contract.md'].map(p=>{
 const out=path.join(before,p);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(root,p),out,fs.constants.COPYFILE_EXCL);return describe(p);
});
const git=spawnSync('git',['rev-parse','--verify','HEAD'],{cwd:root,encoding:'utf8',shell:false});
if(git.status!==0)throw new Error('Cannot record HEAD');
save('preparation.json',{at:new Date().toISOString(),dispatch:'MANAGER-WALLET-021',batch:'CONSENSUS-CORE-BOUNDARY-FIX-20261016',sources,inputs,head:git.stdout.trim(),
 sourceReviewBasis:'030 preliminary fixed intermediate snapshot plus manager direct final-source verification; not final-source approval',
 writableSources:['kernel.go','responsibility.go','kernel_test.go','kernel_external_test.go if necessary','README.md'],
 priorEvidencePreserved:true,registration:'no sync, CI, manifest or source-snapshot update while unreviewed',softwareVersion:'0.0.1',F001:'open',original015Retried:false});
const currentPath=path.join(root,'docs/progress/current.json');const c=JSON.parse(fs.readFileSync(currentPath));
const e=c.evidence.find(e=>e.id==='E-CONSENSUS-CORE-CANDIDATE-20261016');
if(!e||e.result!=='passed_selected_new_consumer_pending_external_review')throw new Error('Unexpected old evidence state');
save('evidence-schema-correction.json',{id:e.id,previous:{...e},correctedResult:'passed',reason:'Only passed/failed/not_run/interrupted are evidence result values. Author selected runtime passed; independent source review and overall completion remain separate.',source:'AI_HANDOFF.md verification states and manager021 actual standard-check failure',priorValuePreserved:true});
e.result='passed';e.scope='020 author selected new Linux race consumer14top/28sub, given member set/structural assumed ACK only; independent030 preliminary source needs_changes,021 fixes pending; no production consensus/funds';
c.updatedAt=new Date().toISOString();c.collaboration.coordinatorBatch={id:'CONSENSUS-CORE-BOUNDARY-FIX-20261016',dispatch:'MANAGER-WALLET-021',status:'in_progress_reproduce_before_fix',evidence:'docs/progress/evidence/consensus-core-boundary-fix-2026-10-16/preparation.json',handoffSync:'deferred_unreviewed_source',milestoneCompleted:false,productFundingEnabled:false};
c.resume.step='021先在固定020最终源码用新公开回归复现030-Q1错误方法重入/panic与Q2 pending冲突漏停，再修无锁受保护错误分类及busy外终止观察。旧020源/证据和030中间预审保留；证据result仅纠正为合法passed且限定作者14/28，整体/独立审仍未完成。不sync/manifest/source摘要，不碰旧015/设备或资金。';
fs.writeFileSync(currentPath,JSON.stringify(c,null,2)+'\n');
console.log(JSON.stringify({savedSources:sources.length,savedInputs:inputs.length,schemaCorrection:e.result,head:git.stdout.trim()}));
