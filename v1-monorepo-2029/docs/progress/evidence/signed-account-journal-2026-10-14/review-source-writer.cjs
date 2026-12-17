const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = 'F:/workSpace2029/superfast';
const evidence = 'docs/progress/evidence/signed-account-journal-2026-10-14';
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
const bind = relative => {
  const raw = fs.readFileSync(path.join(root, relative));
  return {path: relative, bytes: raw.length, rawSha256: digest(raw)};
};
const start = JSON.parse(fs.readFileSync(path.join(root,evidence,'start.json'),'utf8'));
const protectedPaths = [
 'tests/protocol/account-execution-candidate/execution.go',
 'tests/protocol/account-proof-candidate/proof.go',
 'superfas-node/internal/protocol/accountjournal/journal.go',
 'superfas-node/internal/protocol/accountjournal/codec.go',
 'superfas-node/internal/protocol/durablelog/log.go',
 'tests/vectors/transactions/signed-account-execution-v0.1.json'
];
const protectedBindings = protectedPaths.map(p => {
 const current=bind(p), prior=start.protectedArtifacts.find(a=>a.path===p);
 if(!prior || prior.rawSha256!==current.rawSha256) throw Error('reviewed protected source drift: '+p);
 return {...current, matchesRootStartProtectedSet:true};
});
const sourceBindings = [
 'docs/protocol-freeze/signed-account-journal-candidate.md',
 'superfas-node/internal/protocol/accountjournal/bootstrap_identity.go',
 'tests/protocol/account-signed-journal-candidate/journal.go',
 'tests/protocol/account-signed-journal-candidate/codec.go',
 'tests/protocol/account-signed-journal-candidate/go.mod',
 'tests/protocol/account-signed-journal-candidate/go.sum',
 'tests/protocol/account-signed-journal-candidate/README.md',
 'tests/vectors/transactions/signed_journal_reference.py',
 'tests/vectors/transactions/signed-journal-v0.1.json',
 '.github/workflows/foundation.yml'
].map(bind);
const checks = [
 ['API-OWNERSHIP','Public Open constructs its own executor/bootstrap and actual log; no supplied verifier, Match, Prepared, approval flag, mutable old store, context change or signing operation. Store copies share one mutex/core/lifetime.'],
 ['BOOTSTRAP','The new pure helper validates namespace and clones/sorts all given accounts through old accountledger before the unchanged canonical bootstrap encoder. It returns only an unverified hash, not a live state or funds capability.'],
 ['SIGNED-DOMAIN','JournalID hashes the exact 44-byte SFASJID1/version1/suite1/base layout, binding the fixed proof suite and separating unsigned journal headers. A framing domain clarification was resolved before fixture generation.'],
 ['COMPLETE-BYTES','Payload stores exact full envelope, fixed candidate TxID, revision and exact length; bounded complete parsing rejects unknown domain/version, length mismatch and trailing bytes. Candidate ID and proof facts come from old opaque cryptographic Match, not stored booleans or caller projections.'],
 ['REPLAY','Open validates the complete actual outer log then every full frame, strictly ordered payload/outer sequence, full signature, candidate ID, duplicate/collision and owned shadow accounting. No replay prefix is exposed; failed Open closes its private log.'],
 ['SHADOW','Private executor Prepare/Inspect/Commit finishes before IO. Full envelope/raw/projection raw, public key, digest, candidate ID, live scope/parameters, fee total and local revision are checked. The old executor performs sequence/generation and account rules; there is no second funds-rule implementation.'],
 ['PUBLICATION','All new-layer next account snapshot, immutable history map, entry bytes, frame and receipt data exist before Append. Append success is followed only by private state-pointer publication and opaque receipt value; no live Commit/Verify or second balance file follows IO.'],
 ['DUPLICATE','Full byte equality accompanies candidate-ID lookup. Exact duplicate rejects without append/account mutation; different valid signatures cannot evade the account nonce checks by changing candidate IDs.'],
 ['RESOURCE','398-byte cap precedes input copy, revisions cannot wrap, and payload/record/total-file budgets are checked with subtractive overflow-safe arithmetic before Append. Limits are local development budgets, not chain population rules.'],
 ['POISON','Only exact durablelog.ErrLimits is classified as known prewrite resource refusal. All other Append errors latch shared poison; Submit/Lookup/Snapshot reject thereafter. Close latches shared closed before closing the old log, including on close failure.'],
 ['VIEWS','State snapshots and each receipt/replay access copy public slices. Live opaque receipts can arise only after this instance receives actual Append success. Reopened/query views remain separate historical data and cannot manufacture a receipt.'],
 ['AUTHORITY','Only explicit local-durability and complete-envelope cryptographic matching facts are true. Given state trust remains unverified; Finalized, ProductionAccepted and FundsAuthorized remain false. StateView has no cryptographic-match flag.'],
 ['REFERENCE-SCOPE','The independent Python directly constructs new framing/bootstrap bytes using unchanged public fixed signed/account facts; it neither reads new Go nor runs old proof/ledger algorithms. Seven reused signed state facts, five bootstrap associations, twelve new replay refusals and four literal anchors are accurately scoped, not seven newly generated signatures or new crypto tests.'],
 ['CI','The added Linux-only step sets the absolute fixed signed-vector path and invokes only the new module vet/test with a finite timeout. It does not restore Windows jobs or import production funding APIs. Prior job content remains historical; remote CI has not run.']
].map(([id,judgement])=>({id,result:'reviewed',judgement}));
const report = {
 format:'superfast.f3.signed-journal-source-review.v1',
 status:'passed_scoped_static_review', reviewedAtUtc:new Date().toISOString(),
 reviewer:'/root/freeze_account_decision_scope', independentOfImplementationAuthor:true,
 reviewMethod:'Human-readable AI source reasoning against the fixed contract; writer only captures file hashes and writes this authored judgement. No suite/model execution.',
 sourceBindings, protectedBindings,
 protectedSetObservation:{artifactCount:start.protectedArtifacts.length,rootStartBinding:bind(evidence+'/start.json'),hashListRawDigest:digest(Buffer.from(JSON.stringify(start.protectedArtifacts.map(a=>({path:a.path,rawSha256:a.rawSha256}))))), scope:'Root-start declared protection set plus six reviewed actual old source/data matches; complete current-set recheck belongs to root validation.'},
 checks,
 workflowPriorBinding:bind(evidence+'/workflow-before.snapshot'),
 closedDesignClarifications:[{id:'SC-01',summary:'Bind fixed proof suite1 in the separate signed JournalID domain; 44-byte contract and code agreed before independent corpus generation.',resolvedBeforeReferenceGeneration:true}],
 unresolvedFindings:[],
 limitations:['Independent consumer source and actual new Linux run are pending and will be reviewed separately before the engineering evidence association.','Reviewer ran no behavior, model, app, old suite, native build or device operation.','This static review does not establish returned-error fault execution, physical power loss, race testing, rollback/fencing or hostile same-UID resistance.','Given state and whole-log initial-state replacement are not authenticated; this is not a production transaction, user authorization, finality, complete protocol freeze or professional approval.','Old durablelog retains its documented post-sync allocation/runtime/OOM boundary; new-layer preallocation does not erase it.'],
 professionalApproval:false, fundsAuthorized:false, productionEntryConnected:false,
 writerBinding:bind('.build/saj-independent-source-review.cjs')
};
const md = '# 完整签名账户日志：独立源码工程审查\n\n'
 + '审查者 `/root/freeze_account_decision_scope`，与实现作者不同。范围为固定契约、新 journal/codec、纯 bootstrap helper、旧接口依赖与独立资料来源。结论：`passed_scoped_static_review`，未发现本范围阻断源码问题；这不是专业批准。\n\n'
 + checks.map(c=>' - **'+c.id+'**：'+c.judgement).join('\n')
 + '\n\n固定签名套件已补入独立 JournalID 域，44 字节契约在独立资料生成前确定；没有据测试失败修改期待。\n\n'
 + '独立消费者与 root 实际新 Linux 运行尚待另外审查。审查者未运行功能套件、模型、APP 或构建；路径 guard／进程终止证据不能自动当作 write/sync 失败注入、物理断电或完整恢复批准。\n\n'
 + '所有源文件原始 SHA256、旧受保护依赖六项匹配与 root 起点保护集合摘要见同名 JSON。初态/历史未认证，Finalized、ProductionAccepted、FundsAuthorized 保持 false；professionalApproval=false。\n';
for(const [name,value] of [['source-review.json',JSON.stringify(report,null,2)+'\n'],['source-review.md',md]]) fs.writeFileSync(path.join(root,evidence,name),value,{flag:'wx'});
console.log(JSON.stringify({status:report.status,sourceBindings:sourceBindings.length,protectedActualMatches:protectedBindings.length,unresolvedFindings:0,professionalApproval:false}));
