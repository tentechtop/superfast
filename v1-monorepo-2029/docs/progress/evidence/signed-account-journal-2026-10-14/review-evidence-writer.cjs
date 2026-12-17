const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const util=require('node:util');
const root='F:/workSpace2029/superfast';
const dir='docs/progress/evidence/signed-account-journal-2026-10-14';
const full=p=>path.isAbsolute(p)?p:path.join(root,p);
const bytes=p=>fs.readFileSync(full(p));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const bind=p=>{const b=bytes(p);return {path:p,bytes:b.length,rawSha256:sha(b)};};
const json=p=>JSON.parse(bytes(p).toString('utf8'));
const validateBinding=(b)=>{const current=bind(b.path);if(Object.hasOwn(b,'bytes'))assert.equal(current.bytes,b.bytes);assert.equal(current.rawSha256,b.rawSha256||b.sha256);return current;};
const validation=json(dir+'/validation-first.json');
const start=json(dir+'/start.json');
const priorReview=json(dir+'/source-review.json');
assert.equal(validation.commands.length,15);
for(const c of validation.commands){
 assert.equal(c.actualExitCode,0);assert.equal(c.error,null);
 assert(Date.parse(c.completedAtUtc)>=Date.parse(c.startedAtUtc));
 validateBinding(c.stdout);validateBinding(c.stderr);
}
assert.deepEqual(validation.sourceBindingsBefore,validation.sourceBindingsAfter);
validation.sourceBindingsAfter.forEach(validateBinding);
assert.deepEqual(validation.providerBindingsBefore,validation.providerBindingsAfter);
validation.providerBindingsAfter.forEach(validateBinding);
assert.deepEqual(validation.toolBindingsBefore,validation.toolBindingsAfter);
validation.toolBindingsAfter.forEach(validateBinding);
assert.equal(start.protectedArtifacts.length,331);
start.protectedArtifacts.forEach(validateBinding);
assert.equal(validation.protectedArtifactCount,331);
assert.equal(validation.sourceStable,true);assert.equal(validation.protectedSourcesPreserved,true);
validateBinding(validation.binary);
const elf=bytes(validation.binary.path);
assert.equal(elf.subarray(0,4).toString('hex'),'7f454c46');assert.equal(elf[4],2);assert.equal(elf[5],1);assert.equal(elf.readUInt16LE(18),62);
const hashText=bytes(dir+'/actual-linux-elf-hash.stdout.raw').toString('utf8');
assert.equal(hashText.trim().split(/\s+/)[0],validation.binary.rawSha256);
const out=bytes(dir+'/actual-new-linux-consumer.stdout.raw').toString('utf8');
const pass=[...out.matchAll(/^\s*--- PASS: (\S+)/gm)].map(m=>m[1]);
const fail=[...out.matchAll(/^\s*--- FAIL:/gm)];
const skip=[...out.matchAll(/^\s*--- SKIP:/gm)];
const top=pass.filter(s=>!s.includes('/'));
assert.equal(pass.length,29);assert.equal(fail.length,0);assert.equal(skip.length,0);assert.equal(top.length,7);
assert(top.includes('TestSignedJournalChildProcess'));
const child=/real child pid (\d+): returned signed durable ACK -> SIGKILL -> exact signed file and permanent sequences restored; physical power loss not tested/.exec(out);
assert(child);assert.equal(validation.actualUID,'0');assert.equal(validation.actualFilesystemMagic,'ef53');
assert.match(out,/Linux journal filesystem type 0xef53/);
const oldCorpus=json(dir+'/reference-corpus.json.snapshot');
const currentCorpus=json('tests/vectors/transactions/signed-journal-v0.1.json');
const normalized=structuredClone(oldCorpus);
const row=normalized.bootstrapCases.find(r=>r.id==='same-state-different-order');
assert(row);
row.initialState.accounts.sort((a,b)=>a.addressHex.localeCompare(b.addressHex));
assert.deepEqual(normalized,currentCorpus);
assert.notDeepEqual(oldCorpus.bootstrapCases.find(r=>r.id===row.id).initialState.accounts,row.initialState.accounts);
assert.deepEqual(oldCorpus.bootstrapCases.find(r=>r.id===row.id).initial,currentCorpus.bootstrapCases.find(r=>r.id===row.id).initial);
const oldPy=bytes(dir+'/reference-source.py.snapshot').toString('utf8').replace(/\r\n/g,'\n');
const currentPy=bytes('tests/vectors/transactions/signed_journal_reference.py').toString('utf8').replace(/\r\n/g,'\n');
const correctedPy=oldPy.replace('    return {**deepcopy(state), "namespaceHex": namespace, "baseBootstrapIDHex": base.hex(),',
 '    detached = deepcopy(state)\n    detached["accounts"] = sorted(detached["accounts"], key=lambda account: account["addressHex"])\n    return {**detached, "namespaceHex": namespace, "baseBootstrapIDHex": base.hex(),');
assert.equal(currentPy,correctedPy);
assert.equal(bytes(dir+'/reference-corrected-corpus.json.snapshot').toString('hex'),bytes('tests/vectors/transactions/signed-journal-v0.1.json').toString('hex'));
assert.equal(bytes(dir+'/reference-corrected-source.py.snapshot').toString('hex'),bytes('tests/vectors/transactions/signed_journal_reference.py').toString('hex'));
const generation=json(dir+'/reference-generation.json');
const originalCommand=json(dir+'/reference-command.json');
assert.equal(originalCommand.actualExitCode,0);validateBinding(originalCommand.stdout);validateBinding(originalCommand.stderr);
generation.bindings.forEach(b=>{
 const historical=b.path.endsWith('signed_journal_reference.py')?dir+'/reference-source.py.snapshot':b.path.endsWith('signed-journal-v0.1.json')?dir+'/reference-corpus.json.snapshot':b.path;
 validateBinding({...b,path:historical});
});
validateBinding(generation.runtime.executableBinding);
const sorted=json(dir+'/reference-sorted-view-result.json');
const sortedCommand=json(dir+'/reference-sorted-view-command.json');
assert.equal(sortedCommand.actualExitCode,0);validateBinding(sortedCommand.stdout);validateBinding(sortedCommand.stderr);
sorted.bindings.forEach(validateBinding);assert.equal(sorted.checks,1);assert.equal(sorted.scope.referenceMainExecuted,false);
const clarification=json(dir+'/reference-scope-clarification.json');
assert.equal(clarification.oldSignatureProofAlgorithmsExecuted,false);assert.equal(clarification.newSHA256FramingExecuted,true);
const staticDrift=priorReview.sourceBindings.map(old=>({path:old.path,oldRawSha256:old.rawSha256,currentRawSha256:bind(old.path).rawSha256})).filter(a=>a.oldRawSha256!==a.currentRawSha256);
assert.deepEqual(staticDrift.map(a=>a.path).sort(),['tests/vectors/transactions/signed-journal-v0.1.json','tests/vectors/transactions/signed_journal_reference.py'].sort());
const priorWorkflow=bytes(dir+'/workflow-before.snapshot').toString('utf8').replace(/\r\n/g,'\n');
const currentWorkflow=bytes('.github/workflows/foundation.yml').toString('utf8').replace(/\r\n/g,'\n');
assert.equal(currentWorkflow.replace(/      - name: Check signed development account journal on real Linux files\n[\s\S]*?(?=      # On Linux)/,''),priorWorkflow);
const checks=[
 ['FINAL-CONSUMER','Read the separate external consumer in full: strict JSON EOF/unknown-field rejection, exact required Scope/Parameters keys, explicit nullable booleans/category/presence, canonical hex/u64, complete 19-field receipt/replay and 14-field state equality. No old unsigned RawID or SignatureVerified schema remains.'],
 ['NEW-ACTUAL-RUN','All 15 recorded command exits and every stdout/stderr hash were independently associated to actual stored bytes. The actual test stream contains 29 PASS, no FAIL/SKIP, seven top-level names comprising six behavioral tests and one normally empty child helper. These counts are not 29 distinct top-level behaviors.'],
 ['BINARY-PLATFORM','Rehashed the 6868996-byte ELF, checked ELF64/little-endian/x86-64 header, matched the actual Linux sha256sum text and Go1.24.6 Linux/amd64/CGO0 metadata. The actual WSL Ubuntu22.04 kernel, UID0 and ef53 rootfs records agree with consumer logs; source/corpus are on the host mount while journal files use private Linux rootfs.'],
 ['FULL-FACTS','Actual complete file/state/view comparisons cover two histories/five signed operations plus two valid same-nonce alternatives. Duplicate inputs never debit or append twice; ownership mutation probes, copy-wrapper publication and close/reopen identity are included. Candidate TxID is full-envelope identity, not the unsigned journal hash.'],
 ['REPLAY-REFUSALS','Twelve self-consistent real-file refusal cases test signed-domain/version/length/tail/revision/ID mismatch, bad signature, duplicate/stale input, old unsigned journal header and incomplete tail. Actual nil Store/file preservation checks prevent exposing a replay prefix or silently repairing data.'],
 ['BUDGET-AND-POISON','Actual payload/record/file budget refusal preserves state/file and usable smaller close where possible. A real permission-guard violation returns no live receipt and latches shared poison despite restoring the mode; old actual ACK views remain historical. This is not a write/sync fault injection.'],
 ['PROCESS-RECOVERY','Read the child implementation and actual log: child receipt equality precedes its ACK, parent observes revision/TxID, sends Process.Kill and requires Linux SIGKILL status. Actual child PID '+child[1]+' is recorded; exact file, full signed identities and permanent sequence state reappear on complete reopen. Physical power loss and all IO cuts remain untested.'],
 ['NORMALIZATION-BRIDGE','Independently compared both parsed corpora: only bootstrapCases[same-state-different-order].initialState.accounts order changed; reversed caller input, complete account records, signed inputs, IDs, bootstrap domains, payloads, frames and transitions are identical. Python source changes only state_view deep-copy sorting. Original generation/raw artifacts and old static review stay preserved.'],
 ['TARGETED-REFERENCE','Original once-only framing run is actual0 with seven copied signed state facts/five bootstrap/twelve refusal/four literal anchors. Corrected state_view has a separate actual0 one-case full detached-view check; the revised reference main/framing model was not rerun. Old proof/curve/Keccak algorithms were not executed by that reference; new SHA256 framing was executed and separately clarified.'],
 ['SOURCE-PROTECTION','All twelve current/new source bindings match both validation boundaries. Rehashed all331 root-start protected artifacts,949 selected provider metadata named files and three observed Go/gofmt/WSL binaries; recorded before/after data agree. Provider metadata is not a compiler-read trace or proof every listed source compiled.'],
 ['CI-SCOPE','Only the declared Linux signedjournal step was inserted relative to workflow-before.snapshot. Root actual YAML structure observation passed; remote CI was not run, and existing prior workflow tasks are not claimed as this batch executions.'],
 ['CLAIM-BOUNDARY','Obsolete-envelope runtime probe rejects combined stale nonce/generation; a generation-only acceptance counterexample was not run and is not claimed. Public matching and local ACK/replay do not prove trusted initial funds/history, per-user signing authority, complete recovery, finality, production acceptance or mainnet safety.']
].map(([id,judgement])=>({id,result:'reviewed_and_associated',judgement}));
const sourceBindings=validation.sourceBindingsAfter.map(validateBinding);
const evidenceNames=['validation-first.json','source-review.json','source-review.md','reference-command.json','reference-generation.json','reference-source.py.snapshot','reference-corpus.json.snapshot','reference-affected-normalization.json','reference-corrected-source.py.snapshot','reference-corrected-corpus.json.snapshot','reference-scope-clarification.json','reference-sorted-view-command.json','reference-sorted-view-result.json','reference-sorted-view-check.py','reference-sorted-view-run.ps1','reference-normalize-state.cjs','workflow-before.snapshot'];
const evidenceBindings=evidenceNames.map(n=>bind(dir+'/'+n));
const allStreams=validation.commands.flatMap(c=>[c.stdout,c.stderr]);
const report={
 format:'superfast.f3.signed-journal-engineering-review.v1',status:'passed_scoped_evidence_association',reviewedAtUtc:new Date().toISOString(),
 reviewer:'/root/freeze_account_decision_scope',independentOfImplementationAuthor:true,
 reviewMethod:'Independent AI reading of fixed source, consumer, raw command streams and correction bridge; this writer only hashes/parses/compares already-produced files and captures authored judgements. No suite/model/app execution by reviewer.',
 sourceBindings,evidenceBindings,commandStreamBindings:allStreams,
 actualCommands:validation.commands.map(c=>({id:c.id,actualExitCode:c.actualExitCode,startedAtUtc:c.startedAtUtc,completedAtUtc:c.completedAtUtc})),
 sourceStableAtActualRun:true,
 priorStaticReviewAssociation:{priorBinding:bind(dir+'/source-review.json'),unchangedBindings:priorReview.sourceBindings.length-staticDrift.length,documentedChangedBindings:staticDrift,reason:'Limited expected StateView ordering correction before first Go execution; original static/source/reference artifacts retained, current consumer and revised reference helper separately reviewed.'},
 protectedBindings:{artifactCount:331,allRootStartRawHashesMatchCurrent:true,hashListRawDigest:sha(Buffer.from(JSON.stringify(start.protectedArtifacts.map(a=>({path:a.path,rawSha256:a.rawSha256}))))),rootStartBinding:bind(dir+'/start.json')},
 selectedProviderObservation:{recordedFileCount:validation.providerBindingsAfter.length,allRecordedFileHashesMatchCurrent:true,beforeAfterEqual:true,listRawDigest:sha(Buffer.from(JSON.stringify(validation.providerBindingsAfter))),meaning:validation.providerMeaning},
 toolBindings:validation.toolBindingsAfter,
 nativeObservation:{binary:validation.binary,elf:validation.elf,distribution:validation.distribution,kernel:validation.actualKernel,uid:validation.actualUID,filesystemMagic:validation.actualFilesystemMagic,actualTestCounts:validation.actualTestCounts,behavioralTopLevel:6,emptyNormalChildHelperTopLevel:1,actualChildPID:Number(child[1]),actualSIGKILLAfterACK:true,physicalPowerLoss:false},
 checks,
 closedFindings:[{id:'SC-01',summary:'Fixed suite was added to signed JournalID before generation, not as a response to a suite failure.'},{id:'REF-ORDER-01',summary:'One expected StateView account order was corrected before first Go run; original source/corpus and result retained, separate one-case helper check and actual current consumer associated.'},{id:'REF-SCOPE-01',summary:'Original cryptoAlgorithmsExecuted=false is clarified as old proof/curve/Keccak algorithms; new SHA256 framing did execute. No original report was overwritten.'}],
 unresolvedFindings:[],
 notRun:['generation-only isolated obsolete-signature behavior','write/sync returned-error fault cuts','physical power loss','race instrumentation','known HALT/full F7 recovery','antirollback/clone-device fencing/hostile same UID','trusted initial funds/history/account proofs','Android/iOS signed persistent transaction integration','per-user device signing/funds authorization','remote CI','professional protocol/funds approval'],
 professionalApproval:false,oldSuitesExecutedByReviewer:false,newSuiteExecutedByReviewer:false,modelExecutedByReviewer:false,productionEntryConnected:false,fundsAuthorized:false,finalized:false,
 writerBinding:bind('.build/saj-independent-evidence-review.cjs')
};
const md='# 完整签名账户日志：独立工程证据关联\n\n'
 +'结论 `passed_scoped_evidence_association`，未发现本范围尚未解决的工程问题；审查者 `/root/freeze_account_decision_scope` 与实现作者不同。professionalApproval=false。\n\n'
 +'已核对 root 的15条实际0退出命令、对应双流、12项源码前后、ELF及真实 Linux 执行。原流29 PASS／0 FAIL／0 SKIP，7个顶层包含6个行为测试和1个正常空运行的child helper；实际ACK后SIGKILL子进程PID '+child[1]+'。这不是物理断电或全I/O失败验证。\n\n'
 +checks.map(c=>'- **'+c.id+'**：'+c.judgement).join('\n')
 +'\n\n原source-review的10项绑定中8项保持，2项经书面排序修订桥关联到新版本：Python仅补独立StateView账户排序，语料仅改变该view的账户次序。原一次生成0、原源码/语料/双流保留；新state_view单例实际0单列，未把新reference main说成已执行，也未编造旧suite失败。\n\n'
 +'本次关联重核331项旧受保护artifact、949项selected metadata文件、3项Go/gofmt/WSL工具原始hash；metadata不是编译读取追踪。原有CI仅新增Linux一步，结构检查0，远程CI未运行。\n\n'
 +'可信初态、生产入口、共识最终性、用户设备逐笔签名与FundsAuthorized均未建立。详见JSON中的notRun和边界；此审查不完成链或钱包，不替代专业批准。\n';
for(const [name,value] of [['engineering-review.json',JSON.stringify(report,null,2)+'\n'],['engineering-review.md',md]]) fs.writeFileSync(full(dir+'/'+name),value,{flag:'wx'});
console.log(JSON.stringify({status:report.status,commands:15,passed:pass.length,behaviorTopLevel:6,childPID:Number(child[1]),sourceBindings:sourceBindings.length,protected:331,selectedFiles:validation.providerBindingsAfter.length,documentedStaticDrift:staticDrift.length,unresolvedFindings:0,professionalApproval:false}));
