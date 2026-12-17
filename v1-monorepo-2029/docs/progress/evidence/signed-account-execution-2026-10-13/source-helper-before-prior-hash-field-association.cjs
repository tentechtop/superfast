// Reviewer association helper: file/JSON/hash only; never loads reviewed code.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),folder='docs/progress/evidence/signed-account-execution-2026-10-13';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const absolute=file=>path.isAbsolute(file)?file:path.join(root,file);
const read=file=>fs.readFileSync(absolute(file));
const json=file=>JSON.parse(read(file).toString('utf8'));
function binding(file,kind='reviewed_source') {const raw=read(file);return {path:file,kind,bytes:raw.length,rawSha256:hash(raw),sha256LF:hash(raw.toString('utf8').replace(/\r\n?/g,'\n'))};}
function verify(item) {const got=binding(item.path);assert.equal(got.bytes,item.bytes);assert.equal(got.rawSha256,item.rawSha256??item.sha256);return got;}
const sourcePaths=[
 'docs/protocol-freeze/signed-account-execution-candidate.md',
 'tests/protocol/account-execution-candidate/execution.go',
 'tests/protocol/account-execution-candidate/execution_test.go',
 'tests/protocol/account-execution-candidate/go.mod',
 'tests/protocol/account-execution-candidate/go.sum',
 'tests/protocol/account-execution-candidate/README.md',
 'tests/vectors/transactions/signed_account_execution_reference.py',
 'tests/vectors/transactions/signed-account-execution-v0.1.json',
 'tests/protocol/account-execution-client/run.cjs',
 '.github/workflows/foundation.yml',
 'tests/protocol/account-proof-candidate/proof.go',
 'tests/protocol/account-proof-candidate/go.mod',
 'tests/protocol/account-proof-candidate/go.sum',
 'superfas-node/internal/protocol/accountplan/plan.go',
 'superfas-node/internal/protocol/accountledger/store.go',
 'superfas-node/go.mod',
 'tests/vectors/transactions/account_proof_reference.py',
 'tests/vectors/transactions/account_plan_reference.py',
 'packages/wallet-ui/src/accountEnvelope.ts',
 'packages/wallet-ui/src/accountIntent.ts',
 '.build/shared/wallet-ui/src/accountEnvelope.js',
 '.build/shared/wallet-ui/src/accountIntent.js',
 'docs/protocol-freeze/account-proof-candidate.md',
 'docs/protocol-freeze/account-plan-candidate.md',
 'docs/protocol-freeze/account-ledger-candidate.md',
 'docs/protocol-freeze/account-wire-candidate.md',
];
const bindings=sourcePaths.map((file,index)=>binding(file,index<10?'new_candidate_source':file.startsWith('.build/')?'reused_compiled_artifact':'readonly_existing_dependency'));
assert.equal(bindings[0].rawSha256,'764b39b0e313dd4231d52316e5f40ebb7546da1ee7a2304ba38312ed0d75b22d');
const author=json(`${folder}/code-author-observations.json`);for(const item of author.sources)assert.equal(binding(item.path).rawSha256,item.sha256);
assert.equal(bindings[0].rawSha256,author.contract.sha256);assert.equal(author.originalRawStreamFilesSaved,false);
const corpus=json(sourcePaths[7]),reference=json(`${folder}/reference-generate.json`),referenceCommand=json(`${folder}/reference-generate-command.json`);
assert.equal(corpus.publicTestDataOnly,true);assert.equal(corpus.fixtures.length,6);assert.equal(corpus.givenStates.length,3);assert.equal(corpus.cases.length,31);assert.equal(reference.result,'passed');assert.equal(referenceCommand.actualExitCode,0);
for(const item of reference.sourceBindings)verify(item);
assert.deepEqual(referenceCommand.sourceBindingsBefore,referenceCommand.sourceBindingsAfter);
assert.equal(binding(sourcePaths[6]).rawSha256,binding(`${folder}/reference-generate-source.py.snapshot`).rawSha256);
assert.equal(binding(sourcePaths[7]).rawSha256,binding(`${folder}/reference-generate-corpus.json.snapshot`).rawSha256);
let operations=0,positive=0,refused=0,receipts=0;
const ids=new Set();
for(const scenario of corpus.cases){assert(!ids.has(scenario.id));ids.add(scenario.id);for(const op of scenario.operations){operations++;if(op.expected.ok)positive++;else refused++;if(op.expected.receipt){receipts++;const r=op.expected.receipt;assert.equal(r.cryptographicMatch,true);assert.equal(r.localCommitted,true);assert.equal(r.trust,'unverified_development_state');for(const key of ['durable','finalized','productionAccepted','fundsAuthorized'])assert.equal(r[key],false);assert.deepEqual(r.scope,op.expected.state.scope);assert.deepEqual(r.parameters,op.expected.state.parameters);}if(op.expected.snapshot){assert.equal(op.expected.snapshot.cryptographicMatch,true);assert.equal(op.expected.snapshot.projection.applied,false);assert.equal(op.expected.snapshot.projection.signatureVerified,false);}}}
assert.deepEqual({operations,positive,refused,receipts},{operations:70,positive:31,refused:39,receipts:10});
assert.equal(reference.counts.operations,operations);assert.equal(reference.counts.commitReceipts,receipts);
const client=json(`${folder}/client-validation.json`),packets=json(`${folder}/client-packets.json`);assert.equal(client.actualExitCode,0);assert.equal(client.priorSharedSourceAndCompiledHashesUnchanged,true);assert.equal(client.repeatedCompiler,false);assert.equal(client.repeatedOldTests,false);
for(const item of client.sourceBindings)verify(item);for(const item of packets.sourceBindings)verify(item);assert.deepEqual(JSON.parse(read(client.stdout.path)),packets);assert.equal(packets.packets.length,6);
for(const packet of packets.packets){const fixture=corpus.fixtures.find(item=>item.id===packet.fixtureID);assert(fixture);assert.equal(packet.envelopeHex,fixture.envelopeHex);}
for(const key of ['signedByClient','recoveredByClient','productionAccepted','fundsAuthorized','chainExecuted'])assert.equal(packets[key],false);
const prior=json(client.priorValidatedCompiledArtifact);
for(const item of client.sourceBindings.slice(2)){const oldSources=[...(prior.sourceBindings??[]),...(prior.actualPacket?.sourceBindings??[]),...(prior.result?.sourceBindings??[])];const old=oldSources.find(source=>source.path===item.path||path.normalize(source.path)===path.normalize(absolute(item.path)));if(old)assert.equal(old.rawSha256,item.rawSha256);}
const properties=[
 'Executor can only be initialized from an explicitly unverified DevelopmentState and always creates its own new store. No caller Store/Match/Projection/verified/approved boolean enters the API. Executor copy shares one private core/mutex; zero/nil wrappers have no ability.',
 'Prepare locks the executor, actually invokes old VerifyEnvelope before any store Prepare, and uses only the opaque Match Snapshot owned full envelope. Raw is sliced from that owned envelope; fixed private arrays bind full envelope/raw/public key/digest/candidate ID and underlying owned-store Prepared.',
 'Opaque handle live check tests nil and owner identity before reading mutable used. Foreign handles never require foreign locks/used reads; every operation uses executor then private store lock order with no reverse callbacks or exposed store.',
 'Inspect requires old-store live/revision checks and returns detached envelope, raw, projection.Raw and value arrays. CryptographicMatch means the exact supplied sender signature matched; old projection Applied/SignatureVerified/Trust retain their false/unverified meaning.',
 'Commit checks owner/used then bounded whole input and exact equality of every envelope byte before the child live check. Mismatch or oversize returns whole zero and leaves both handles usable. It never accepts digest-only/raw-only/txID-only equality or a caller verification claim.',
 'Before store publication, Commit inspects the live projection under the same executor mutex and preallocates independent public receipt carriers including same-revision Scope/Parameters. The old store recomputes Plan, fees/revision/account bounds and clones the whole state before its one pointer publish. Afterwards the wrapper only assigns public values and marks used; no postpublish fallible IO, replan or context Snapshot.',
 'Every constructor/prepare/inspect/commit failure returns nil/whole zero as appropriate. Error translation accepts concrete expected old error types with fixed whitelist/prefixes; unknown/foreign/typed nil becomes fresh INTERNAL without provider/caller strings. Old rule/error priority is preserved inside proof/ledger.',
 'Success receipt has exact envelope/raw/candidate ID/public key/digest/live Scope/Parameters/accounts/fee/revision. CryptographicMatch and LocalCommitted true identify the volatile local candidate; Trust is unverified_development_state and Durable/Finalized/ProductionAccepted/FundsAuthorized remain false. No fake finalized block hash or real receipt.',
 'Independent Python reads only written contracts and old pure mathematical proof/plan functions, imports existing py-ecc from the declared library root, and signs only fixed PUBLIC_TEST scalars1/2. It does not read Go or Go output, replay old corpora, run old main/build_cases/generation, or load user keys. Six signed fixtures have explicit semantic given-state associations; 31 scenarios/70 operations/10 full receipts plus12 literal statements model new state/handle behavior.',
 'New Go tests assert complete six crypto/projection fixtures and every70 step actual whole state/snapshot/receipt/zero-refusal. They cover398 per-byte and carrier-length mismatch without consumption, zero/foreign/used/copied boundaries, input/inspect/receipt/state alias isolation and two-goroutine single publication.',
 'Actual client producer performs existing shared decode/encode/decode on six new fixtures and checks full byte identity. The Go optional env loader requires all six distinct fixtureIDs and exact independently fixed envelopes, stores packet-origin hex and actually uses that branch in fixture/scenario Prepare/Commit; six CLIENT_PACKET_USED markers distinguish actual env path from plain no-env tests.',
 'Existing proof/plan/store/wire/node-owned runtime sources are dependencies only and were not edited by this reviewer. New module is isolated under tests; no Sign, secret output, network/RPC/disk API, production entry, native wallet operation or default parameter choice was added.',
];
assert(bindings.every(item=>binding(item.path).rawSha256===item.rawSha256));
const report={format:'superfast.signed-account-execution.source-review.v1',reviewedAt:new Date().toISOString(),reviewer:'/root/native_review_lifecycle_review',status:'passed',professionalApproval:false,unresolvedFindings:[],scope:'Independent static new signed-account execution contract/core/test/independent Python/client producer/CI review with existing read-only proof/plan/store and reused compiled codec association. Reviewer ran only file/hash/JSON helper; no Go/Python/functional suite/build/device operation.',bindings,sha256LFBindingDigest:hash(bindings.map(item=>`${item.path}:${item.sha256LF}`).join('\n')),sourceStableDuringReview:true,reviewedProperties:properties,
 producerAssociation:{codeAuthor:binding(`${folder}/code-author-observations.json`,'author_tool_observation'),authorDurableRawAvailable:false,reference:binding(`${folder}/reference-generate.json`,'producer_reference_result'),referenceCommand:binding(`${folder}/reference-generate-command.json`,'producer_actual_command'),referenceCounts:reference.counts,referenceSourceAndCorpusSnapshotsExact:true,client:binding(`${folder}/client-validation.json`,'root_actual_client_command'),packets:binding(`${folder}/client-packets.json`,'actual_shared_codec_output'),clientCounts:client.counts,allSixPacketBytesEqualIndependentFixtures:true,reusedCompiledCodecSourceAndArtifacts:true,compilerOrOldSuiteRepeated:false},
 concurrencyScope:{sameHandle:'Two goroutines released via start channel; require one success/ALREADY_USED and revision1',sameNonce:'Two prepared handles of identical complete envelope released via start channel; require one success/LEDGER_STALE and revision1',differentCandidateSameNonce:'Independent sequential scenario uses two different signed candidate envelopes; concurrent different-candidate matrix not claimed',instrumentedRace:'not_run',observedCriticalSectionOverlap:'not instrumented; mutex serializes publication'},
 reviewerHelperCorrection:{record:binding(`${folder}/source-helper-node-sum-association.json`,'reviewer_file_only_observation'),snapshot:binding(`${folder}/source-helper-before-node-sum-association.cjs`,'preserved_reviewer_first_helper'),actualExitCode:1,toolChunk:'71ee0c',durableRawArchived:false,reason:'Reviewer assumed nonexistent node/go.sum; remove that optional/nonexistent binding. Existing node go.mod and real isolated-module sums are bound. No source defect or functional run.'},
 limitations:['Source pass is bounded static/association approval, not professional security or production/funds acceptance. Actual new Go/Linux execution remains pending here.','Initial balances/history/rules/height are explicitly unverified givens. Real per-transaction user permission, trusted state/simulation, durable restart/atomic storage, consensus finality, production receipt/transaction submission and full chain/wallet are missing.','Plain Go tests without SUPERFAST_SIGNED_EXECUTION_PACKETS consume fixed independent fixture bytes; only the later actual env run and markers can establish shared-client input usage.','Client canonical envelope syntax is not signing, cryptographic recovery or authority. Reused old compiled artifacts are associated to their prior actual validation; no fresh compilation/old122 suite is claimed.','Two-goroutine functional single-publication checks are not race instrumentation, complete scheduler overlap proof, every interleaving or all different-candidate concurrency.','Library assumes ordinary trusted Go package realm and no concurrent caller mutation during input copy; unsafe reflection/malicious same-process dependencies, OOM/process-kill durability and device secrets are outside scope.','Author formatting/offline tidy observations have no saved original stream files; root formal actual raw is separate.','No Android/iOS/Hermes/ARM/product APP/device wallet signing or Windows delivery was performed; remote CI source was reviewed but not executed.'],
 actualLinuxExecutionReviewedHere:false,reviewerExecutedCombination:false,fullProtocolFrozen:false,productionAccepted:false,fundsAuthorized:false,walletNativeSigningImplemented:false,fullChainComplete:false,milestoneAcceptance:false};
fs.writeFileSync(path.join(root,folder,'source-review.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(path.join(root,folder,'source-review.md'),`# 完整签名到账户提交候选独立源码审查\n\n本有界范围通过（passed），专业批准 false；${bindings.length} 个源码、旧只读依赖与复用编译产物绑定一致。仅文件/JSON/哈希关联，没有执行Go/Python、功能套件、构建或设备操作。\n\n真正完整envelope验签先于owned store。私有core/handle绑定完整bytes、raw、公开key/digest/ID；复制包装共享同一锁，foreign owner先于used读取。提交必须完整字节一致；错配不消费，失败整个零输出且状态不变。same-revision live projection提供Scope/Parameters，公开回执缓冲在一次底层原子publish前分配，成功后仅值复制与used标记，无发布后可失败操作。\n\n旧投影Applied/SignatureVerified仍false；新CryptographicMatch/LocalCommitted仅描述给定开发状态的密码学匹配和内存发布，Durable/Finalized/ProductionAccepted/FundsAuthorized全false。独立资料6签名/31场景/70操作/10回执与客户端实际decode12/encode6材料已做文件关联；Go组合实际结果需后续工程记录，不从源码推定通过。\n\n测试源码涵盖全部398byte错配、副本/外部/零/已用边界、whole-state失败相等和两goroutine一次发布。并发同nonce使用相同envelope双prepared；不同candidate竞争另有顺序场景，不宣称race或全部并发矩阵。实际client env分支与6CLIENT_PACKET_USED将在真实执行材料核对。\n\n没有源码阻断。未经认证初始状态、用户本笔许可、持久提交/恢复、最终确认、生产RPC回执和设备秘密签名仍未完成。完整绑定与范围详见 [JSON](source-review.json)。\n`,{flag:'wx'});
console.log(JSON.stringify({status:report.status,bindings:bindings.length,scenarios:31,operations,receipts,digest:report.sha256LFBindingDigest}));
