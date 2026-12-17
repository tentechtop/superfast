// Independent raw evidence association, not a model/test/generator invocation.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const root='F:/workSpace2029/superfast', dir='docs/progress/evidence/consensus-context-binding-2026-10-14';
const abs=p=>path.isAbsolute(p)?p:path.join(root,p);
const read=p=>fs.readFileSync(abs(p));
const json=p=>JSON.parse(read(p).toString('utf8'));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const binding=p=>{const b=read(p);return {path:p,bytes:b.length,rawSha256:hash(b)};};
const lf=p=>hash(read(p).toString('utf8').replace(/\r\n/g,'\n'));
function checkBinding(b){const a=binding(b.path);if(Object.hasOwn(b,'bytes'))assert.equal(a.bytes,b.bytes,b.path+' bytes');assert.equal(a.rawSha256,b.rawSha256||b.sha256,b.path+' raw digest');return a;}
function diff(a,b,p='$'){if(Object.is(a,b))return [];if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return [{path:p,before:a,after:b}];return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>diff(a[k],b[k],Array.isArray(a)?`${p}[${k}]`:`${p}.${k}`));}
const start=json(dir+'/start.json'), source=json(dir+'/source-review.json'), first=json(dir+'/validation-first.json'), actual=json(dir+'/validation-resume.json'), fix=json(dir+'/stale-dependency-fix.json');
assert.equal(binding(dir+'/source-review.json').rawSha256,'f9f7e085d3dbfaa66bd9f8defd051437275282c605343b1d04380c26c8b8399e');
assert.equal(source.status,'passed_scoped_static_review');
assert.deepEqual(source.unresolvedFindings,[]);
assert.equal(first.result,'failed');
assert.deepEqual(first.commands.map(c=>c.actualExitCode),[0,0,0,1]);
assert.equal(actual.result,'passed_scoped_given_context_binding');
assert.equal(actual.commands.length,13);
assert(actual.commands.every(c=>c.actualExitCode===0));
const observations=[...first.commands,...actual.commands].map(c=>({id:c.id,startedAtUtc:c.startedAtUtc,completedAtUtc:c.completedAtUtc,command:c.command,args:c.args,cwd:c.cwd,actualExitCode:c.actualExitCode,stdout:checkBinding(c.stdout),stderr:checkBinding(c.stderr)}));
assert(first.commands.every(c=>!['go-environment','new-package-vet','new-linux-build','new-linux-consumer'].includes(c.id)));
assert.deepEqual(actual.resumedFrom,{path:dir+'/validation-first.json',priorMaterialExit:1,priorGoTestsExecuted:false,previousPassedCommandsNotRepeated:3});
const sourceBindings=source.sourceBindings.map(checkBinding);
assert.equal(sourceBindings.length,16);
assert.deepEqual(actual.sourceBindingsBefore,actual.sourceBindingsAfter);
assert.deepEqual(actual.sourceBindingsBefore,sourceBindings);
assert.deepEqual(first.sourceBindingsBefore,first.sourceBindingsAfter);
first.sourceBindingsBefore.forEach((b,i)=>assert.equal(binding(dir+`/pre-execution-${i}.snapshot`).rawSha256,b.rawSha256));
actual.sourceBindingsBefore.forEach((b,i)=>assert.equal(binding(dir+`/resume-pre-execution-${i}.snapshot`).rawSha256,b.rawSha256));
const betweenAttempts=first.sourceBindingsBefore.filter((b,i)=>b.rawSha256!==actual.sourceBindingsBefore[i].rawSha256).map(b=>b.path);
assert.deepEqual(betweenAttempts,['docs/protocol-freeze/encoding-and-identity.inventory.json','docs/protocol-freeze/certificate-validation-contract.json']);
const inventory=json(betweenAttempts[0]), certificate=json(betweenAttempts[1]);
const inventoryFixDelta=diff(json(dir+'/before-stale-binding-fix-0.snapshot'),inventory);
const certificateFixDelta=diff(json(dir+'/before-stale-binding-fix-1.snapshot'),certificate);
assert.deepEqual(inventoryFixDelta.map(d=>d.path),['$.sources[0].sha256']);
assert.deepEqual(certificateFixDelta.map(d=>d.path),['$.dependencyBindings[0].sha256']);
const certificateTotalDelta=diff(json(dir+'/prior-revision-7.snapshot'),certificate);
assert.deepEqual(certificateTotalDelta.map(d=>d.path),['$.dependencyBindings[0].sha256','$.dependencyBindings[1].sha256']);
assert.equal(certificate.version,'0.1.0');
assert.equal(inventory.openItems.find(x=>x.id==='CI-01').status,'open');
assert.equal(fix.protocolV1BeforeBatchRawHashObserved,false);
assert.equal(fix.protocolV1NormalizedUnchangedSinceHandoffStart,true);
const baseline=json(dir+'/handoff-baseline-observed-before-sync.snapshot');
assert.equal(baseline.entries.length,538);
const baselineDigest=hash(baseline.entries.map(x=>`${x.path}\0${x.sha256}\n`).join(''));
assert.equal(baselineDigest,baseline.sourceDigest);
assert.equal(baselineDigest,start.sourceSnapshot.sourceDigest);
const protocolBaseline=baseline.entries.find(x=>x.path==='docs/protocol-v1.md');
assert.equal(protocolBaseline.sha256,lf(protocolBaseline.path));
assert(!start.protectedArtifacts.some(x=>x.path===protocolBaseline.path));
const revised=new Set(start.revisedPaths);
const protectedBindings=start.protectedArtifacts.filter(b=>!revised.has(b.path)).map(checkBinding);
assert.equal(start.protectedArtifacts.length,350);assert.equal(protectedBindings.length,342);
assert.deepEqual(actual.toolBindingsBefore,actual.toolBindingsAfter);
assert.deepEqual(actual.toolBindingsBefore,first.toolBindingsBefore);
actual.toolBindingsBefore.forEach(checkBinding);
assert.deepEqual(actual.providerBindingsBefore,actual.providerBindingsAfter);
assert.equal(actual.providerBindingsBefore.length,806);
actual.providerBindingsBefore.forEach(checkBinding);
const providerPaths=actual.providerBindingsBefore.map(b=>b.path.replace(/\\/g,'/'));
assert(!providerPaths.some(p=>/internal\/protocol\/(contextwire|contextid)\/.*_test\.go$/.test(p)));
const binary=checkBinding(actual.binary), elf=read(actual.binary.path);
assert.equal(binary.bytes,4884935);assert.equal(binary.rawSha256,'fa8177317c2b7226028ce2b8ad66d9d990200054bf4e50f6629ec1fef8cdc082');
assert.equal(elf.subarray(0,4).toString('hex'),'7f454c46');assert.equal(elf[4],2);assert.equal(elf[5],1);assert.equal(elf.readUInt16LE(18),62);
const out=id=>read(actual.commands.find(c=>c.id===id).stdout.path).toString('utf8');
assert.match(out('linux-elf-hash'),new RegExp('^'+binary.rawSha256+'\\s+'+actual.remoteDirectory+'/consumer'));
assert.equal(out('linux-kernel').trim(),actual.actualKernel);assert.equal(out('linux-uid').trim(),'0');
assert.match(out('go-environment'),/^go1\.24\.6\nlinux\namd64\n0\n/);
assert.match(out('elf-metadata'),/path\s+superfast\.local\/node\/internal\/protocol\/contextbinding\.test/);
assert.match(out('elf-metadata'),/GOOS=linux/);
assert.equal(actual.commands.filter(c=>c.id==='new-linux-build').length,1);assert.equal(actual.commands.filter(c=>c.id==='new-linux-consumer').length,1);
const stdout=out('new-linux-consumer'), lines=stdout.split(/\r?\n/);
const passed=lines.filter(l=>/^\s*--- PASS:/.test(l)), top=lines.filter(l=>/^--- PASS:/.test(l));
assert.equal(passed.length,72);assert.equal(top.length,3);assert.equal(lines.filter(l=>/^\s*--- (FAIL|SKIP):/.test(l)).length,0);
assert.equal(lines.filter(l=>l==='PASS').length,1);
assert.deepEqual(actual.actualTestCounts,{passed:72,failed:0,skipped:0,topLevel:3});
const corpus=json('tests/vectors/encoding/context-binding-v0.1.json'), reference=json(dir+'/reference-generation.json'), refCommand=json(dir+'/reference-command.json');
assert.equal(refCommand.actualExitCode,0);assert.equal(reference.status,'passed');
assert.deepEqual(reference.counts,{cases:61,completePositiveProjections:5,refusals:56,literalAssertions:8});
assert.equal(corpus.cases.length,61);assert.equal(corpus.cases.filter(c=>c.expected.ok).length,5);
assert.deepEqual(corpus,json(dir+'/generated-corpus-original.snapshot'));
assert.equal(binding('tests/vectors/encoding/context-binding-v0.1.json').rawSha256,'68e2d108e7e8104a021e99060db146a393137002010e86662757dd29d92c3bed');
reference.bindings.forEach(checkBinding);refCommand.sourceBindingsBefore.forEach(checkBinding);
assert.deepEqual(refCommand.sourceBindingsBefore,refCommand.sourceBindingsAfter);
assert.deepEqual(refCommand.toolBindingBefore,refCommand.toolBindingAfter);checkBinding(refCommand.toolBindingBefore);
checkBinding(refCommand.stdout);checkBinding(refCommand.stderr);
const referencePrint=json(refCommand.stdout.path);
assert.equal(referencePrint.status,'passed');
assert.deepEqual(referencePrint.counts,reference.counts);
assert.equal(referencePrint.corpusSha256,binding('tests/vectors/encoding/context-binding-v0.1.json').rawSha256);
assert.equal(read(refCommand.stderr.path).length,0);
const topNames=['TestIndependentContextBindings','TestZeroAndDetachedBindings','TestConcurrentNewBindingConsumers'];
topNames.forEach(name=>assert(top.some(l=>l.startsWith('--- PASS: '+name+' '))));
const escaped=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const caseAssociations=corpus.cases.map(c=>{const name='TestIndependentContextBindings/'+c.id;assert(new RegExp('^\\s*--- PASS: '+escaped(name)+' \\(', 'm').test(stdout));return {id:c.id,operation:c.operation,expectedOK:c.expected.ok,errorCode:c.expected.errorCode,projectionFields:c.expected.ok?Object.keys(c.expected.projection):[],actualPassName:name};});
corpus.cases.filter(c=>c.expected.ok).forEach(c=>assert(new RegExp('^\\s*--- PASS: TestZeroAndDetachedBindings/'+escaped(c.id)+' \\(', 'm').test(stdout)));
['prepare','commit','exit'].forEach(p=>assert(new RegExp('^\\s*--- PASS: TestConcurrentNewBindingConsumers/'+p+' \\(', 'm').test(stdout)));
assert.match(stdout,/new binding facts 61: 5 positive, 56 refused; no old codec\/ID suite replay/);
assert.match(stdout,/32 independent consumers per phase; ordinary concurrency is not a race-detector result/);
const material=json(actual.commands.find(c=>c.id==='rebound-certificate-material-after-fix').stdout.path);
assert.equal(material.result,'passed');assert.equal(material.scope,'draft-material-consistency-only');assert.equal(material.ready,false);assert.equal(material.cryptoCasesExecuted,0);
const checks=[
  {id:'exact-current-sources',observation:'All 16 source bindings match source-review and actual resume before/after snapshots. The first attempt preserved its 16 before/after bindings; only the two explicitly repaired dependency JSONs differ between attempts.'},
  {id:'preserved-first-material-failure',observation:'First report and raw streams retain [0,0,0,1], stopping at material dependency consistency before any Go environment/vet/build/consumer. Resume contains 13 zero exits, repeats only affected two-JSON formatting/material gate, and then one new vet/build/Linux consumer. It is not an all-commands-first-pass claim.'},
  {id:'dependency-fix-and-baseline',observation:'Independent parsed comparison verifies each repair changes one existing protocol-v1 digest only. The later copied still-unsynced baseline contains 538 entries; its recomputed 8dab49ad22fda18ae36836d2a9c2509eed7c3bc29e8c1b5251e26a2ecc31a465 digest matches start, and its protocol-v1 LF entry matches current source. Snapshot copy occurred after edits, not a newly claimed prebatch raw capture; protocol-v1 is outside 350 freeze artifacts.'},
  {id:'old-certificate-no-crypto-replay',observation:'Relative to original certificate JSON, only F1 and protocol-v1 digest fields changed; material version 0.1.0, all BLS/layout/policy/case/source fields are equal. Actual material gate reports ready=false, 0 crypto cases executed, 8 gates/open items outstanding. It does not validate signatures or reopen old BLS suites.'},
  {id:'fixed-reference-provenance',observation:'Root once-generated independent Python command exits 0 with both raw streams and unchanged source/tool bindings. All 61 facts (5 complete positives/56 refusals) and 8 literal anchors associate to unchanged original 110642-byte corpus. Python used written layout plus old fixed bytes/IDs, not new Go or old tests/crypto. Reviewer parsed/hashes these saved facts without regenerating.'},
  {id:'real-linux-executable',observation:'Exactly one new Linux amd64 test ELF build and one execution under Ubuntu-22.04/WSL kernel 6.18.33.2 and UID 0. ELF header, go1.24.6 metadata and Linux sha256sum match the 4884935-byte fa817731...c082 artifact. WSL stderr notice bytes remain intact; observed exit codes are 0. This is isolated new-package execution, not production consensus or Android/iOS acceptance.'},
  {id:'complete-consumer-and-refusal-results',observation:'Actual stdout has 72 PASS, 0 FAIL/SKIP: 3 top-level, every 61 exact fixed case ID, 5 detached positive projections and 3 concurrent phase subtests. Source inspection confirms complete 7-context-field/typed value/raw bytes/IDs/Meaning/Trust comparison, strict required maps/unknown-field/EOF/u64/hex, failure zero-handle/zero-projection assertions, and detached input/snapshot values. These checks are limited to the hash-bound fixed corpus; loader does not hard-code 61 required future facts.'},
  {id:'concurrency-and-immutable-givens',observation:'32 independent ordinary calls per phase (96 calls) use distinct caller copies and compare complete projections. No race detector, concurrent writer permission, durability, network/timer, performance or broad concurrency guarantee is claimed.'},
  {id:'selected-tool-and-provider-association',observation:'Four root tool binaries and 806 selected go-list provider metadata bindings compare exactly before/after and to current raw contents. Old dependency test sources are excluded from this selected binding list. Metadata hashes do not establish compiler read traces, that every file compiled, or old-suite execution.'},
  {id:'historical-protection-and-ci',observation:'All 342 unaffected registered freeze artifacts remain raw-identical to 350-entry start; the 8 intended norm revisions are separately bound to original snapshots. Old six-field abstract models/results retain original provenance. New Ubuntu workflow has a saved local structure observation only; remote CI was not run, existing workflow is protected, Windows deliverables remain cancelled.'},
  {id:'authority-scope',observation:'Current F1/model v0.1.2 seven-field normative correction and three-proposition equality/link composition remain draft. Snapshot presence/equal bytes/IDs authenticate neither expected context nor signer/set/TC/QC; no voting/finality/funds/main-entry rights or professional approval are granted, and CI-01 is still open.'}
].map(c=>({...c,status:'associated_no_unresolved_finding'}));
const report={
  id:'F1-F2-CONTEXT-BINDING-20261014',workPackage:'M0.04',reviewedAtUtc:new Date().toISOString(),status:'passed_scoped_evidence_association',
  reviewerRole:'Independent AI engineering reviewer distinct from implementation/reference/consumer author; finite review, not professional approval',
  method:'Read-only static review and hashes/complete parsed JSON/raw stream association; no models/suites/generation/build/behavior re-executed by reviewer.',
  reviewerAssociationWriterRepair:{firstObservation:binding(dir+'/review-association-writer-first.json'),firstSource:binding(dir+'/review-evidence-writer-first.cjs'),firstObservedExit:1,reason:'Expected human-text reference stdout but actual stdout is JSON',correction:'Complete parsed stdout counts/status/corpusSha256 association',implementationOrExpectedFactsChanged:false,reportPreviouslyWritten:false},
  sourceReview:binding(dir+'/source-review.json'),sourceBindings,
  actualReports:{first:binding(dir+'/validation-first.json'),resume:binding(dir+'/validation-resume.json'),repair:binding(dir+'/stale-dependency-fix.json'),dependencyRevision:binding(dir+'/dependency-revision.json')},
  commandObservations:observations,
  failureAndRepair:{firstResult:'failed',firstObservedExits:[0,0,0,1],firstGoBehaviorReached:false,resumeObservedExits:actual.commands.map(c=>c.actualExitCode),previousPassedCommandsNotRepeated:3,inventoryFixDelta,certificateFixDelta,certificateTotalDelta,firstRepairHelper:binding(dir+'/dependency-fix-first-helper.snapshot'),firstRepairHelperToolObservation:{chunk:'f1d907',exit:1,reason:'Wrong 350-artifact lookup for protocol-v1; TypeError before JSON mutation'},correctedRepairHelperToolObservation:{chunk:'038f4d',exit:0,reason:'Used 538-entry normalized source baseline'},helperObservationRawCommandStreamsSaved:false},
  normalizedProtocolBaseline:{snapshot:binding(dir+'/handoff-baseline-observed-before-sync.snapshot'),capturedAtField:baseline.capturedAt,snapshotFileCopiedAfterBatchEditsBeforeFirstSync:true,entryCount:538,recomputedSourceDigest:baselineDigest,protocolEntry:protocolBaseline,currentLF:lf(protocolBaseline.path),currentRaw:binding(protocolBaseline.path),prebatchRawSeparatelyObserved:false,in350FreezeArtifacts:false},
  protectedBindings:{start:binding(dir+'/start.json'),registeredBaselineCount:350,revisedCount:8,rawPreservedCount:342,listDigest:hash(JSON.stringify(protectedBindings)),allRawChecked:true},
  linux:{binary,elf:actual.elf,goVersion:'go1.24.6',distribution:actual.distribution,kernel:actual.actualKernel,uid:actual.actualUID,selectedEnvironment:actual.selectedEnvironment,actualLinuxEnvironment:actual.actualLinuxEnvironment,uniqueNewBuild:1,uniqueNewExecution:1},
  actualTestCounts:{passed:72,failed:0,skipped:0,topLevel:3,fixedCases:61,detachedCases:5,concurrentPhases:3,ordinaryConsumersPerPhase:32,raceDetectorRun:false},
  independentReference:{command:binding(dir+'/reference-command.json'),report:binding(dir+'/reference-generation.json'),stdout:checkBinding(refCommand.stdout),stderr:checkBinding(refCommand.stderr),corpus:binding('tests/vectors/encoding/context-binding-v0.1.json'),originalCorpus:binding(dir+'/generated-corpus-original.snapshot'),counts:reference.counts,scope:reference.scope,inputBindings:reference.bindings.map(checkBinding),tool:checkBinding(refCommand.toolBindingBefore),caseAssociations},
  selectedMetadataAssociation:{toolCount:4,toolBindings:actual.toolBindingsBefore,selectedProviderCount:806,selectedProviderListDigest:hash(JSON.stringify(actual.providerBindingsBefore)),beforeAfterRawEqual:true,currentRawChecked:true,compilerReadTrace:false,allListedFilesCompiledClaim:false,oldDependencyTestSourcesIncluded:false,selectionRawStream:checkBinding(actual.commands.find(c=>c.id==='selected-dependencies').stdout)},
  certificateMaterialObservation:material,checks,unresolvedFindings:[],professionalApproval:false,
  productionEntryConnected:false,contextAuthenticated:false,membershipVerified:false,signatureVerified:false,quorumVerified:false,finalityVerified:false,fundsAuthorized:false,votingAuthorized:false,
  wholeCI01Closed:false,oldModelsUpgraded:false,oldSuitesReplayed:false,reviewerBehaviorTestsExecuted:false,remoteCIExecuted:false,
  remaining:'F1/F2 remain draft; complete authenticated historical context/all nine message families and concrete model/crypto/transport composition, TC/QC/stake/Safe1/native signing, live chain/node/wallet funds, additional platforms and professional review are not established by this batch.'
};
fs.writeFileSync(abs(dir+'/engineering-review.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(abs(dir+'/review-evidence-writer.cjs'),read('.build/cxb-independent-evidence-review.cjs'),{flag:'wx'});
console.log(JSON.stringify({status:report.status,report:binding(dir+'/engineering-review.json'),sourceBindings:16,protected:342,providerBindings:806,observedCommands:17,actualPassed:72,checks:checks.length,reviewerBehaviorExecuted:false}));
