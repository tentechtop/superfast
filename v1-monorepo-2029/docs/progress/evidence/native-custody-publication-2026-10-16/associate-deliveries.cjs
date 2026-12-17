const fs=require('node:fs'),crypto=require('node:crypto');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16';
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const json=p=>JSON.parse(fs.readFileSync(p));
function verify(files,selector=x=>x.path){return files.map(x=>{const path=selector(x),expected=x.rawSha256??x.sha256??x.expectedRawSha256;const actual=sha(path);if(actual!==expected)throw Error('hash mismatch '+path);return {path,sha256:actual};});}
const recovery='docs/progress/collaboration/node-infra/reviews/native-recovery-cross-author-20261016';
const rs=json(recovery+'/source-manifest.json'),lock=json(recovery+'/source-lock-check.json');
const selected=lock.manifests.filter(x=>x.state!=='excluded_source_drift'&&x.reviewCopy);
const recoverySources=verify(selected,x=>x.reviewCopy);
const excluded=lock.manifests.filter(x=>!x.reviewCopy).map(x=>({path:x.path,state:x.state}));
if(recoverySources.length!==36||excluded.length!==1)throw Error('review scope changed');
const rv=json(recovery+'/review-result.json');
const host='docs/progress/collaboration/node-infra/reviews/custody-host-cross-author-20261016';
const hm=json(host+'/source-manifest.json');
if(sha('docs/progress/evidence/native-custody-host-2026-10-16/closure.json')!==hm.closureRawSha256)throw Error('v1 closure changed');
const node='docs/progress/collaboration/node-infra/batches/development-identity-consumer-20261016';
const nm=json(node+'/source-manifest.json'),nv=json(node+'/validation.json');
const commands=json(nv.execution.run+'/commands.json');
if(commands.length!==10||commands.some(x=>x.exitCode!==0))throw Error('producer commands');
const plan=json(folder+'/node-identity-ci-plan.json');
if(!JSON.stringify(plan).includes('DevelopmentIdentityConsumer'))throw Error('CI missing direct consumer');
const result={at:new Date().toISOString(),scope:'Exact delivery/source/evidence association and bounded source review; no producer tests rerun, no global/full-protocol or funds approval',
 recovery:{manifest:{path:recovery+'/source-manifest.json',sha256:sha(recovery+'/source-manifest.json')},delivery:verify(rs.files),lockedReviewedSources:recoverySources,excluded,currentReviewResult:rv,scope:'minimum/full locked recovery only; excludes host v1 and current publication'},
 hostV1:{manifest:{path:host+'/source-manifest.json',sha256:sha(host+'/source-manifest.json')},delivery:verify(hm.delivery),lockedReviewedSources:verify(hm.reviewedSource,x=>x.lockedPath),oldArtifacts:verify(hm.associatedOriginalArtifacts),reviewResult:json(host+'/review-result.json'),scope:'old v1 only; not current 005; no new builds/probes'},
 node61:{manifest:{path:node+'/source-manifest.json',sha256:sha(node+'/source-manifest.json')},sources:verify(nm.current),delivery:verify(nm.delivery),binaries:verify(nv.binaries),validation:nv,commands,review:'Read direct helper adapter and two direct consumer tests; same private IDs/canonicalization/error mapping, zero binding and no writes on invalid input; no boot/fault/ACK or funds authority change. Producer evidence only; no rerun.',ci:'New DevelopmentIdentityConsumer tests now included in root affected-recovery selector; syntax/format/plan only, actual CI/race not_run'},
 professional:'not_run',publicationIndependentReview:'not_run',oldProtectedManifestRefreshed:false,milestoneCompleted:false,productionFundingEnabled:false};
fs.writeFileSync(folder+'/external-review-association.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({recoveryDelivery:result.recovery.delivery.length,recoverySources:recoverySources.length,excluded,hostSources:result.hostV1.lockedReviewedSources.length,hostArtifacts:result.hostV1.oldArtifacts.length,hostDelivery:result.hostV1.delivery.length,nodeSources:result.node61.sources.length,nodeDelivery:result.node61.delivery.length,nodeBinaries:result.node61.binaries.length,producerCommands:commands.length}));
