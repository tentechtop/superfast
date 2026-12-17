// Read-only consumer delta association; no model or test invocation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root='F:/workSpace2029/superfast',dir='docs/progress/evidence/timeout-entry-journal-2026-10-14';
const read=p=>fs.readFileSync(path.join(root,p)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const bind=p=>{const b=read(p);return {path:p,bytes:b.length,rawSha256:hash(b)};};
const report=JSON.parse(read(dir+'/source-review.json'));
const beforePath=dir+'/before-private-directory-consumer.snapshot',afterPath='tests/protocol/timeout-journal-candidate/journal_linux_test.go';
const before=read(beforePath).toString('utf8'),after=read(afterPath).toString('utf8');
assert.equal(bind(beforePath).rawSha256,'5eb8307387247f58e0c70ca73a576284fbbab4e2b4679da683219bd28fd16c96');
assert.equal(bind(afterPath).rawSha256,'56f45dad5610da1ed3999c079946bad1ce991732f5afb3297afb757af5256e13');
const begin=after.indexOf('func ownedPrivateDir(t *testing.T) string {'),end=after.indexOf('func readLog(t *testing.T',begin);
assert(begin>=0&&end>begin);
const helper=after.slice(begin,end);
const afterWithoutHelper=after.slice(0,begin)+after.slice(end);
const oldBranch='\tif err := json.Unmarshal(line.wire, &ack); err != nil {\n\t\tt.Fatal(err)\n\t}';
const newBranch='\tif err := json.Unmarshal(line.wire, &ack); err != nil {\n\t\t_ = cmd.Process.Kill()\n\t\t_ = cmd.Wait()\n\t\tt.Fatalf("child bootstrap/pre-ACK failure: no valid ACK or recovery SIGKILL; output=%q decode=%v stderr=%s", line.wire, err, stderr.String())\n\t}';
assert(before.includes(oldBranch));assert(afterWithoutHelper.includes(newBranch));
assert.equal((before.match(/dir := t\.TempDir\(\)/g)||[]).length,10);
const expected=before.replaceAll('dir := t.TempDir()','dir := ownedPrivateDir(t)').replace(oldBranch,newBranch);
assert.equal(afterWithoutHelper,expected,'only 10 private-directory setup calls, helper and child failure diagnostic changed');
assert(helper.includes('os.Lstat(dir)')&&helper.includes('os.Chmod(dir, 0700)')&&helper.includes('prepared.Mode&07777 != 0700')&&helper.includes('prepared.Uid != uint32(os.Geteuid())'));
assert(after.includes('os.Chmod(dir, 0755)'));
const sourceBindings=report.sourceBindings.map(b=>bind(b.path));
const deltas=report.sourceBindings.filter((b,i)=>b.rawSha256!==sourceBindings[i].rawSha256);
assert.equal(deltas.length,1);assert.equal(deltas[0].path,afterPath);
const result={id:'F1-F7-TIMEOUT-JOURNAL-20261014',reviewedAtUtc:new Date().toISOString(),status:'passed_scoped_static_consumer_delta_review',origin:'Root actual first native failure (LOG_PATH), then author restricted fixture repair; reviewer independently associated exact source delta',
historicalSourceReview:bind(dir+'/source-review.json'),firstConsumerSource:bind(beforePath),correctedConsumerSource:bind(afterPath),sourceBindings,
verifiedTextDelta:{privateDirectoryHelper:helper,replacedSetupCalls:10,childNonJSONFailureDiagnosticOnly:true,allOtherConsumerCodeByteIdenticalAfterTheseTransformations:true,productionCoreContractExpectedFactsUnchanged:true,intentional0755NegativeUnchanged:true},
failureAssociation:{assessment:bind(dir+'/consumer-failure-assessment.json'),firstNativePassed:18,firstNativeFailed:41,firstHelperSkipped:1,originalModeExplicitlyObserved:false,firstChildDurableACK:false,firstChildRecoverySIGKILL:false,correctionDoesNotReclassifyFirstFailure:true},
limitedScope:'Only new consumer fixture setup is made to satisfy existing Linux durablelog precondition with actual Lstat/Chmod0700/Lstat mode/type/euid checks and this-execution logging; no guard/expected/assertion weakened, no global umask changed. Expected target execution is six previously failing whole top tests and two failing UnknownAppend subcases; retained old passes remain bound to original consumer, not a newly rerun full-suite result.',
unresolvedFindings:[],professionalApproval:false,reviewerModelsOrTestsExecuted:false,actualTargetedResults:'pending root captured execution'};
fs.writeFileSync(path.join(root,dir+'/consumer-fixture-static-review.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(path.join(root,dir+'/review-fixture-writer.cjs'),read('.build/tcj-independent-fixture-review.cjs'),{flag:'wx'});
console.log(JSON.stringify({report:bind(dir+'/consumer-fixture-static-review.json'),status:result.status,sourceDeltas:1,behaviorExecuted:false}));
