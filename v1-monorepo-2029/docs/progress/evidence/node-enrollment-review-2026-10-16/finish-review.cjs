const fs=require('node:fs'),crypto=require('node:crypto');
const dir='docs/progress/evidence/node-enrollment-review-2026-10-16',base='docs/progress/collaboration/node-infra/batches/';
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const reports=[];
for(const [batch,pin,process]of [
 ['enrollment-resume-20261016','22521746777ec651396a73a0bd47046a5a41db743f1e1ad1aee0aa45e8052ff3','linux-process-enrollment'],
 ['initialization-fault-proof-20261016','5aebc7f95ba97835db2777980eed39377ddb9acd20642974c8ad499b394f01b9','linux-process-initialization-fault']]){
 if(hash(base+batch+'/source-manifest.json')!==pin)throw Error('producer manifest changed');
 const binding=read(dir+'/'+batch+'-binding.json');
 for(const r of binding.rows)if(hash(`${dir}/exact-${batch}/${r.path}`)!==r.rawSha256)throw Error('archive drift');
 const v=read(base+batch+'/validation.json'),run=v.run.log;
 const commands=read(run+'/validation.json').commands;
 if(commands.some(c=>c.exitCode!==0))throw Error('producer command failure');
 const raw=fs.readFileSync(run+'/'+process+'.stdout.raw','utf8');const proc=JSON.parse(raw);
 const counts={};for(const [name,f]of [['boot','linux-boot-new-and-affected'],['recovery','linux-recovery-new-and-affected'],['host','linux-host-affected']]){
  const s=fs.readFileSync(run+'/'+f+'.stdout.raw','utf8');counts[name]={top:(s.match(/^--- PASS:/gm)||[]).length,includingSubtests:(s.match(/^\s*--- PASS:/gm)||[]).length,failed:(s.match(/^\s*--- FAIL:/gm)||[]).length};
 }
 reports.push({batch,sourceCount:binding.rows.length,sourceManifestSha256:pin,archive:`${dir}/exact-${batch}`,
  commands:commands.map(c=>({name:c.name,exitCode:c.exitCode})),counts,producerProcess:proc,
  noProducerTestsRerun:true,producerRawProcessSha256:hash(run+'/'+process+'.stdout.raw')});
}
const noBootstrap=read(base+'enrollment-resume-20261016/no-bootstrap-validation.json');
if(noBootstrap.result!=='passed'||noBootstrap.actualExitCode!==1)throw Error('missing producer refusal');
const proof={scope:'bounded coordinator cross-author exact source/evidence review; not named professional or complete F7 approval',
 timestamp:new Date().toISOString(),reports,noBootstrapProducer:noBootstrap,
 inspected:['422-byte immutable intent and 496-byte image bind original root/config/exact complete history',
 'only explicit first enrollment or exact sealed prior enrollment resumes; early/partial/missing/replaced image refuses',
 'opaque handle rechecks point.valid, current replay CAS, full hash/size/inode before first checkpoint',
 'wrong config rejected before healthy-root HALT; complete first ACK without clean remains refused',
 'host refuses startup without development bootstrap when enrollment exists',
 'initialization fault proof pins original FD/lease/first/KV/seal and validates again before marker; no normal guard promotion',
 'complete write/sync/close return errors retain original inode; marker before resource release, partial/unsafe roots do not get marker'],
 limits:['marker cannot save, error-before-marker SIGKILL, early incomplete first, unsafe ancestors/root/whole rollback remain gaps',
 'private wrappers inject return errors; no physical EIO/power loss proof',
 'producer Linux tests are not Android/iOS/race/professional/production funds'],
 ci:{syntaxAndPlan:'passed',matchingEnrollmentAndInitConsumers:true,noBootstrapGate:'wired after matching enrollment cuts',privateWorkspacesPerConsumer:true,actualWrapper:'not_run',race:'not_run',remote:'not_run'},
 ownerFilesModified:false,
 sharedDependencyChange:{path:'tests/protocol/account-signed-journal-candidate/journal.go',oldRawSha256:hash(dir+'/journal.go.before.snapshot'),newRawSha256:hash('tests/protocol/account-signed-journal-candidate/journal.go'),
  authorization:'MANAGER-WALLET-004, after initialization owner ready_for_review; producer protected manifest not refreshed',
  consumerAdaptation:'node owner must later replace private thin domain adaptation; not edited here'}};
fs.writeFileSync(dir+'/review.json',JSON.stringify(proof,null,2)+'\n');
fs.writeFileSync(dir+'/shared-helper-handoff.json',JSON.stringify({
  status:'read_only_helper_ready_for_owner_consumption',api:'DevelopmentIdentity(namespace [32]byte, given accountledger.DevelopmentState) (baseBootstrapID [32]byte, journalID [32]byte, err error)',
  path:proof.sharedDependencyChange.path,...proof.sharedDependencyChange,
  sourcePreimage:dir+'/journal.go.before.snapshot',tests:dir+'/identity-execution.json',
  semantics:'same canonical DevelopmentBootstrapID/private signedJournalID; no log/file/open/receipt/funds authority, both zero on error',
  producerOldProtectedDigestStatus:'retained unchanged; its old pass does not describe new helper source',
  needsNodeOwner:'replace local SFASJID1 thin adaptation and validate affected consumer; runtime source not modified by coordinator'},null,2)+'\n');
console.log(JSON.stringify(reports.map(r=>({batch:r.batch,sourceCount:r.sourceCount,commands:r.commands.length,counts:r.counts}))));
