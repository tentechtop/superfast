const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const root='F:/workSpace2029/superfast';
const dir='docs/progress/evidence/pacemaker-window-2026-10-14';
const full=p=>path.isAbsolute(p)?p:path.join(root,p);
const bytes=p=>fs.readFileSync(full(p));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=p=>JSON.parse(bytes(p).toString('utf8'));
const bind=p=>{const b=bytes(p);return {path:p,bytes:b.length,rawSha256:sha(b)};};
const checkBinding=b=>{const actual=bind(b.path);if(Object.hasOwn(b,'bytes'))assert.equal(actual.bytes,b.bytes);assert.equal(actual.rawSha256,b.rawSha256||b.sha256);return actual;};
const actual=json(dir+'/validation-first.json');
const start=json(dir+'/start.json');
const staticReview=json(dir+'/source-review.json');
assert.equal(actual.commands.length,5);
for(const c of actual.commands){assert.equal(c.actualExitCode,0);assert.equal(c.error,null);checkBinding(c.stdout);checkBinding(c.stderr);assert(Date.parse(c.completedAtUtc)>=Date.parse(c.startedAtUtc));}
assert.deepEqual(actual.sourceBindingsBefore,actual.sourceBindingsAfter);
actual.sourceBindingsAfter.forEach(checkBinding);
actual.sourceBindingsBefore.forEach((binding,index)=>checkBinding({...binding,path:dir+'/pre-execution-'+index+'.snapshot'}));
assert.deepEqual(actual.nodeToolBefore,actual.nodeToolAfter);checkBinding(actual.nodeToolAfter);
assert.equal(start.protectedArtifacts.length,343);start.protectedArtifacts.forEach(checkBinding);assert.equal(actual.oldProtectedArtifacts,343);
assert.equal(actual.sourceStable,true);assert.equal(actual.protectedSourcesPreserved,true);
staticReview.sourceBindings.forEach(checkBinding);
const original=json(dir+'/reference-corpus.json.snapshot');
const current=json('tests/vectors/consensus/pacemaker-window-v0.1.json');
assert.deepEqual(original,current);
assert.equal(bytes(dir+'/reference-formatted-corpus.json.snapshot').toString('hex'),bytes('tests/vectors/consensus/pacemaker-window-v0.1.json').toString('hex'));
const bridge=json(dir+'/reference-format-bridge.json');checkBinding(bridge.original);checkBinding(bridge.current);assert.equal(bridge.parsedJSONDeepEqual,true);assert.equal(bridge.mathOrExpectedFactsChanged,false);
const generation=json(dir+'/reference-generation.json');
const command=json(dir+'/reference-command.json');
assert.equal(command.actualExitCode,0);checkBinding(command.stdout);checkBinding(command.stderr);checkBinding(command.sourceSnapshot);checkBinding(command.wrapper);
generation.bindings.forEach(b=>checkBinding({...b,path:b.path.endsWith('pacemaker-window-v0.1.json')?dir+'/reference-corpus.json.snapshot':b.path}));
checkBinding(generation.runtime.executableBinding);
assert.equal(generation.counts.cases,18);assert.equal(generation.counts.completeReports,17);assert.equal(generation.counts.faultPremiseRefusals,1);assert.equal(generation.counts.literalAssertions,9);
assert.equal(current.cases.length,18);assert.equal(current.cases.filter(r=>r.expected.ok).length,17);
for(const row of current.cases){
 if(row.expected.ok){
  assert.equal(row.expected.errorCode,null);
  const r=row.expected.report;
  assert.deepEqual(Object.keys(r).sort(),['version','meaning','authority','weights','leader','stages','events','responsive','timelyWeights','window','disclosures','limits'].sort());
  assert.equal(r.meaning,'finite_pacemaker_window_analysis');assert.equal(r.authority,'none');assert.equal(r.events.length,12);
  assert.equal(r.window.protocolLivenessProved,false);assert.equal(r.window.authenticationVerified,false);assert.equal(r.window.decideRequiredBeforeTimeout,false);assert.equal(r.window.lateProofsRejectedByAnalysis,false);
  assert.equal(r.limits.fullSetAuthenticated,false);assert.equal(r.limits.safe1Evaluated,false);assert.equal(r.limits.hiddenQCAbsenceProved,false);assert.equal(r.limits.allHonestLockReportsGuaranteed,false);assert.equal(r.limits.insufficientBoundIsProtocolFailure,false);
 }else{assert.equal(row.expected.report,null);assert.equal(row.expected.errorCode,'FAULT_BOUND');}
}
const stream=bytes(dir+'/actual-new-node-consumer.stdout.raw').toString('utf8');
const pass=[...stream.matchAll(/^\s*ok \d+ - /gm)];
const top=[...stream.matchAll(/^ok \d+ - /gm)];
const nested=[...stream.matchAll(/^    ok \d+ - /gm)];
assert.equal(pass.length,23);assert.equal(top.length,5);assert.equal(nested.length,18);assert.equal((stream.match(/^\s*not ok /gm)||[]).length,0);
assert.match(stream,/# tests 23/);assert.match(stream,/# pass 23/);assert.match(stream,/# fail 0/);assert.match(stream,/# skipped 0/);assert.match(stream,/# cancelled 0/);
assert.equal(actual.actualTestCounts.passed,23);assert.equal(actual.actualTestCounts.failed,0);assert.equal(actual.actualTestCounts.skipped,0);
const checks=[
 ['CURRENT-CONSUMER','Read the separate five-top-level consumer: each of18 inputs is cloned, every complete expected report field is compared or the exact fixed premise error is checked, original input is compared unchanged and output is recursively frozen. Four additional top-level consumers explicitly cover late DECIDE,full-denominator/visibility scope,detached ordering and host refusal.'],
 ['ACTUAL-NODE','All five recorded root command exit codes and stdout/stderr hashes agree with actual stored bytes. The one new TAP stream contains23 PASS,5 top-level/18 nested,0 FAIL/SKIP/cancelled. Host is Node24.16.0 Windows x64 executing a pure finite analysis, not Windows product build or a live consensus node.'],
 ['EXACT-INDEPENDENT-FACTS','The once-only Python stdlib reference derives18 given cases from the written contract and fixed C02/C04 weights:17 complete reports,1 exact-one-third fault-premise refusal and9 literal anchors. It does not read/execute new JS,run old SafetyCore/Recovery/Handoff,measure clocks/network or verify certificates. All original source/corpus/command/stream/runtime bindings match.'],
 ['FORMAT-BRIDGE','Independently compared original181368-byte corpus and current178634-byte corpus as parsed JSON: they are completely identical. Only formatting changed142db885… to4de550cf…; original and formatted byte snapshots are preserved. Python main/model generation did not execute again for formatting.'],
 ['TIMING-SCOPE','Fixed D201,T603,QC2 upper601 and DECIDE upper701 demonstrate the conditional arithmetic distinction only. Seven effective legs include provided verify/persist/process bounds; four post-gate legs form the QC2 bound and the fifth delivers DECIDE. No actual vote/timeout/QC2/DECIDE trace was run and late valid proofs are not rejected.'],
 ['LOCAL-TIMERS','Full comparison covers leader entry-age1/2/already-expired cases,early follower entry,different local budgets and exact-time boundary failures. No TC timer reset or favorable same-tick tie is inferred. Insufficient upper bounds remain lack of guarantee, not an executed protocol failure or safety counterexample.'],
 ['WEIGHT-AND-VISIBILITY','Offline members stay in full W,strict responsive and timely phase quorums use precise stake arithmetic,exact2/3 is insufficient,and a small expired member can coexist with a timely quorum. Named TC/STATUS/Safe1 premises are not verified; hidden QC disclosure and late honest recovery remain unverified markers without extra R weight or lock-coverage proof.'],
 ['STABILITY-PROTECTION','All seven source-before/source-after records match current files and exact pre-execution snapshots. The observed Node executable hash is stable. Rehashed all343 root-start protected artifact files; old F1 protocol/model sources were preserved rather than re-executed or upgraded by a new arithmetic result.'],
 ['CI','The dedicated new workflow is Ubuntu-only,contents-read,Node24.16.0,core syntax plus only the new fixed consumer. Actual root YAML structure check passed; remote CI and other native platforms were not run or asserted.'],
 ['UNRESOLVED-F1','F1-01 manuscript/full-version access and F1-SRC-01/04 required lock/late-evidence/response-scope arguments remain open. Given complete-response timing does not prove authenticated TC,absence of hidden QC,whole weighted HotStuff safety,unbounded liveness,clock drift,GST/budget growth or approximately1second performance.']
].map(([id,judgement])=>({id,result:'reviewed_and_associated',judgement}));
const evidenceFiles=['validation-first.json','source-review.json','source-review.md','reference-command.json','reference-generation.json','reference-run.ps1','reference-source.py.snapshot','reference-corpus.json.snapshot','reference-format-bridge.cjs','reference-format-bridge.json','reference-formatted-corpus.json.snapshot'];
const report={format:'superfast.f1.pacemaker-window-engineering-review.v1',status:'passed_scoped_evidence_association',reviewedAtUtc:new Date().toISOString(),reviewer:'/root/freeze_account_decision_scope',independentOfImplementationAuthor:true,reviewMethod:'Independent AI source/consumer/evidence reasoning; writer only hashes/parses/compares already produced files and captures authored findings, without running any model or suite.',sourceBindings:actual.sourceBindingsAfter,evidenceBindings:evidenceFiles.map(n=>bind(dir+'/'+n)),commandStreamBindings:actual.commands.flatMap(c=>[c.stdout,c.stderr]),commandObservation:actual.commands.map(c=>({id:c.id,actualExitCode:c.actualExitCode,startedAtUtc:c.startedAtUtc,completedAtUtc:c.completedAtUtc})),protectedBindings:{artifactCount:343,allRootStartRawHashesMatchCurrent:true,rootStartBinding:bind(dir+'/start.json'),hashListRawDigest:sha(Buffer.from(JSON.stringify(start.protectedArtifacts.map(a=>({path:a.path,rawSha256:a.rawSha256})))) )},nodeToolBinding:actual.nodeToolAfter,platform:actual.platform,actualNodeCounts:{tests:23,passed:23,failed:0,skipped:0,cancelled:0,topLevel:5,nested:18},referenceCounts:generation.counts,formatBridgeObservation:{originalBinding:bridge.original,currentBinding:bridge.current,parsedJSONDeepEqual:true,mathOrExpectedFactsChanged:false,referenceMainRepeated:false},priorStaticBindingsStillMatch:true,checks,unresolvedFindings:[],openProtocolWork:['F1-01 verified primary manuscript/full versions','F1-SRC-01 precise lock-report/late-recovery scope beyond suppliedR','F1-SRC-04 actual certificate/message/timer trajectory and late evidence propagation','F1-02 complete asynchronous/GST/budget/clock/lock matrix and weighted adaptation proof','native consensus/signature/durable-timer runtime and professional safety/liveness review'],professionalApproval:false,wholeProtocolSafetyProved:false,wholeProtocolLivenessProved:false,authenticatedCertificates:false,productionNodeConnected:false,realMessagesOrClocksMeasured:false,fundsAuthorized:false,oldOrNewSuiteExecutedByReviewer:false,modelExecutedByReviewer:false,writerBinding:bind('.build/pmw-independent-evidence-review.cjs')};
const md='# Pacemaker 窗口：独立工程证据关联\n\n结论 `passed_scoped_evidence_association`；本有限批次未发现未解决工程问题，professionalApproval=false。审查者 `/root/freeze_account_decision_scope` 与实现作者不同。\n\n已核对5条root实际0退出命令、双流、7项源/前执行快照、Node24.16工具和343项旧受保护artifact。一次新Node原流23 PASS／0 FAIL／0 SKIP，5顶层＋18嵌套；Python一次18资料＝17完整report＋1前提拒绝、9锚断言。\n\n'+checks.map(c=>'- **'+c.id+'**：'+c.judgement).join('\n')+'\n\n原语料与当前排版语料parsed JSON完整相同；原源/语料/双流保留。没有重跑旧模型、真实签票或网络计时。D/T与两阶段往返只是给定TC／Safe1／报告／响应集合的充分整数窗口，不能证明隐藏QC不存在或全协议活性，不能关闭F1-01/F1-02及F1-SRC-01/04。\n\n审查者未执行模型、功能suite、APP或构建；真假认证、最终性、主网与资金权限均未建立。完整未完成范围见JSON的openProtocolWork。\n';
for(const [name,value]of[['engineering-review.json',JSON.stringify(report,null,2)+'\n'],['engineering-review.md',md]])fs.writeFileSync(full(dir+'/'+name),value,{flag:'wx'});
console.log(JSON.stringify({status:report.status,sourceBindings:7,protected:343,commands:5,passed:23,topLevel:5,nested:18,referenceReports:17,unresolvedFindings:0,professionalApproval:false}));
