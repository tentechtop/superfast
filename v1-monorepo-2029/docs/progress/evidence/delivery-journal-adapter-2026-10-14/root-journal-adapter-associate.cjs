// Coordinator file association, not independent review or another behavior run.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>fs.readFileSync(p),json=p=>JSON.parse(read(p)),lf=p=>read(p).toString('utf8').replaceAll('\r\n','\n');
const bind=p=>({path:p,bytes:read(p).length,sha256:sha(read(p)),sha256LF:sha(lf(p))});
const actual=json(dir+'/validation-first.json'),inc=json(dir+'/incremental-validation.json'),first=json(dir+'/cancellation-first.json'),fixed=json(dir+'/cancellation-fixed.json');
assert.equal(actual.result,'passed');assert.equal(inc.result,'passed');assert.equal(first.actualExitCode,1);assert.equal(fixed.actualExitCode,0);
for(const r of [actual,inc])for(const c of r.commands){assert.equal(c.actualExitCode,0);for(const k of ['stdout','stderr']){assert.equal(read(c[k].path).length,c[k].bytes);assert.equal(sha(read(c[k].path)),c[k].sha256);}}
for(const r of [first,fixed]){for(const k of ['stdout','stderr'])assert.equal(sha(read(r[k].path)),r[k].sha256);for(const s of r.sources)assert.equal(sha(read(s.snapshot)),s.sha256);}
const consumer=actual.commands.find(c=>c.id==='consumer');
assert.match(lf(consumer.stdout.path),/tests 61/);assert.match(lf(consumer.stdout.path),/pass 61/);assert.match(lf(consumer.stdout.path),/fail 0/);assert.match(lf(consumer.stdout.path),/skipped 0/);
assert.match(lf(first.stdout.path),/Missing expected rejection/);assert.match(lf(fixed.stdout.path),/pass 1/);assert.match(lf(fixed.stdout.path),/fail 0/);
const before=lf(dir+'/cancel-first-0.snapshot'),now=lf('packages/wallet-ui/src/deliveryJournal.ts');
assert.equal(now.replace('(previous.stopSending && (!next.stopSending || next.attempts !== previous.attempts))','(previous.stopSending && !next.stopSending)'),before,'only persisted-stop attempts condition changed since original61');
const wrapper='/** Strict owned public-data copy only; grants no signature or finality authority. */\nexport function copyDeliveryRecord(value: unknown): DeliveryRecord {\n  return parseRecord(value);\n}\n';
assert.equal(lf('packages/wallet-ui/src/transactionDelivery.ts').replace(wrapper,''),lf(dir+'/before-1.snapshot'),'old executor and validator source unchanged except export wrapper');
for(const b of inc.bindings)assert.equal(sha(lf(b.path)),b.sha256LF);
for(const b of actual.bindings.filter(b=>!inc.bindings.some(i=>i.path===b.path)))assert.equal(sha(lf(b.path)),b.sha256LF);
assert.equal(actual.loadedCompiledFiles[0].sha256,first.sources[2].sha256,'first executed compiled source snapshot associated');
assert.equal(inc.compiledBeforeNewRegression.sha256,fixed.sources[2].sha256);
assert.equal(sha(read('.build/shared/wallet-ui/src/deliveryJournal.js')),fixed.sources[2].sha256);
const paths=['packages/wallet-ui/src/deliveryJournal.ts','packages/wallet-ui/src/transactionDelivery.ts','packages/wallet-ui/src/index.ts','tsconfig.shared.json','tests/wallet-delivery-journal.test.cjs','tests/wallet-delivery-journal-cancellation.test.cjs','docs/protocol-freeze/delivery-journal-adapter-candidate.md','docs/protocol-freeze/transaction-delivery-candidate.md'];
const snapshots=[];for(let i=0;i<paths.length;i++){const path=dir+'/final-source-'+i+'.snapshot';fs.writeFileSync(path,read(paths[i]),{flag:'wx'});snapshots.push({source:paths[i],snapshot:path,sha256:sha(read(path))});}
const report={at:new Date().toISOString(),status:'passed_coordinator_file_association',independentReview:false,professionalApproval:false,bindings:paths.map(bind),snapshots,
 results:{originalConsumer61Passed:true,newRegressionInitiallyFailed:true,newRegressionFixedPassed:true,old61Replayed:false},
 preciseChanges:{executor:'Only owned validator-copy export added; original code LF bytes retained otherwise',incremental:'Only stopped attempt-count guard tightened in new adapter'},
 limits:['Both new consumers and adapter have the same author; independent engineering review not_run.','Native ports/signature/network/finality are scripts; no JNI/APP/private-directory/funds result.','First compiled output hashes were captured after the first consumer; matching snapshot associates them, not a historical before-run lock.','Existing C suite126/120passed/6failed and hardlink3guardnot_run remain unchanged.'],
 moduleResolutionNow:['./shared/wallet-ui/src/deliveryJournal.js','./shared/wallet-ui/src/transactionDelivery.js'].map(p=>require.resolve(p)),nativeExecuted:false,productFundingEnabled:false};
fs.writeFileSync(dir+'/coordinator-association.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(dir+'/review-pending.json',JSON.stringify({at:report.at,status:'not_run',independentEngineeringReview:'not_run',professionalReview:'not_run',scope:'Current new journal adapter/CAS/task binding/canonical payload/cancellation semantics plus both actual consumer outputs require a separate reviewer. Existing prior C static review does not approve these new files.'},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,independentReview:false,tests:'61 original plus 1 targeted fix',snapshots:snapshots.length}));
