const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const prefix = 'docs/progress/evidence/consensus-core-candidate-2026-10-16/';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const read = p => fs.readFileSync(path.join(root,p));
const json = p => JSON.parse(read(p));
const describe = p => ({path:p,bytes:read(p).length,sha256:sha(read(p))});
const save = (n,v) => fs.writeFileSync(path.join(__dirname,n),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const sources = json(prefix+'source-manifest.json');
const execution = json(prefix+'execution-association.json');
const review = json(prefix+'review-result.json');
if (review.disposition !== 'bounded_internal_source_review_no_new_actionable_finding') throw new Error('Internal final review incomplete');
for (const f of sources.files) if (sha(read(f.path)) !== f.sha256) throw new Error('Reviewed source drift');
for (const f of sources.preservedGlobal) if (sha(read(f.path)) !== f.sha256) throw new Error('Global baseline drift');
const currentPath = 'docs/progress/current.json', logPath = 'docs/progress/SESSION_LOG.md';
save('pending-state-before-close.json',{current:describe(currentPath),log:describe(logPath)});
fs.copyFileSync(path.join(root,currentPath),path.join(__dirname,'current.json.before-close'),fs.constants.COPYFILE_EXCL);
fs.copyFileSync(path.join(root,logPath),path.join(__dirname,'SESSION_LOG.md.before-close'),fs.constants.COPYFILE_EXCL);
const closure = {
  batch:'CONSENSUS-CORE-CANDIDATE-20261016',dispatch:'MANAGER-WALLET-020',at:new Date().toISOString(),
  status:'isolated_code_and_selected_runtime_delivered_pending_external_review',
  sources:describe(prefix+'source-manifest.json'),execution:describe(prefix+'execution-association.json'),
  protocolMap:describe(prefix+'protocol-map.json'),internalReview:describe(prefix+'review-result.json'),
  newSourceFiles:sources.files.length,newConsumerProcesses:1,
  topLevelPasses:execution.topLevelPasses,subcasePasses:execution.subcasePasses,
  independentSafe1:5,independentSequenceStateMappings:10,independentSequenceTotal:11,
  unmappedSequence:execution.independentSequenceFacts.unmapped,
  implemented:'Executable given-context single-height Safe1, QC1/lock, EXIT/TC, phase-unique candidates and exact per-request acknowledgement sequence; actual reused BLS/canonical-codec/strict quorum path',
  positivePersistence:'assumed structural test ACK only; no positive production full-state durability store',
  actualLegacyStore:'real Linux file rejection before append, exact file/state unchanged',
  registration:{manifest:'0.69.0',artifacts:556,sourceSnapshotFiles:845,sourceSnapshotDigest:'37c3068bfdd59188f7547cf4820865b3ee492f8d8fdc8ee2c252078b69dece47',
    status:'pending external fixed-source review and node029 independent review; no sync or snapshot/manifest refresh'},
  softwareVersion:'0.0.1',milestoneCompleted:false,localCommit:false,tag:false,push:false,release:false,
  existingEvidence:'All original source inputs, old suites, fixed witness evidence and initial review findings/preimages retained; no historic test credit rewritten',
  limitations:['given members/context/history/block premises','no physical full-state ACK or trusted recovery/fencing','in-memory HALT evidence only','no production signer/outbox','no slow leader handover/pacemaker/liveness proof','no QC2/FinalProof/apply/cross-height/P2P','no real multi-node votes/blocks/finality','no Android/device or funds verification','no professional or full protocol approval'],
  actualConsensusAvailable:false,F001:'open',original015Retried:false,credentialOrUserDataOperations:0,
  oldConsumersExecuted:0,downloads:0,installs:0,WindowsDeliveryResumed:false,
  collector:describe(prefix+'close.cjs')
};
save('closure.json',closure);
const c = json(currentPath);
if (c.collaboration.coordinatorBatch.id !== closure.batch) throw new Error('Coordinator ownership changed');
c.updatedAt = closure.at;
c.session.lastLogEntry = closure.batch;
c.session.runtimeResources = '020独立Linux Go1.24.6/CGO1/race新包一次执行14top/28sub，89固定源与实际编译输入前后无漂移；私有root /tmp/superfast-consensus-core-20261016-NXw3Le，无常驻进程/网络监听。未执行旧套件/015/设备/API/钱包/C/JNI/资金；配置和数据未读未改。';
c.resume.step = '020实际Go单高度共识安全候选已写入并一次Linux-race通过14组/28子例；5Safe1预期与10/11序列状态字段对照，非网络共识。完整原子安全状态store缺口已由真实旧日志适配器在append前拒绝；内部源审三项修正已测。先审固定source-manifest/closure/protocol-map；本批外部独立复核及node029组合模型未审，manifest0.69.0/556和845源码快照保持，handoff sync/check仍pending。不得宣称节点已能投票出块；下一实现完整原子责任/可信历史与块/合法交接接口，保留原F001/015/全冻结和资金门。';
c.resume.firstActions.unshift('读consensus-core-candidate-2026-10-16/closure、source-manifest、execution-association与protocol-map：020已交可运行候选而非节点共识，14top/28sub不重复。先独立复核精确新源与node029，再决定登记；完整原子安全state/可信父历史块/生产签名和QC2应用未完成。');
c.resume.requiredReads.unshift(...['closure.json','source-manifest.json','execution-association.json','protocol-map.json'].map(n=>({path:prefix+n,focus:'020固定源码/实际Linux-race/显式开发假设与未验范围；不重复旧检查，不授共识/签名/资金许可，登记pending'})));
c.resume.doNotRepeat.push('020新包一次Linux-race14top/28sub与5Safe1/10序列状态对照已过；同源无新失败不重复。旧六race/crypto模型/015/设备未跑；新完整原子store尚无实现，不能把fixture结构ACK当耐久许可，不刷新未审node029与020源摘要。');
c.collaboration.coordinatorBatch = {...c.collaboration.coordinatorBatch,status:closure.status,evidence:prefix+'closure.json',sourceManifest:prefix+'source-manifest.json',internalSourceReview:'bounded_completed_not_professional',externalSourceReview:'pending',newRuntime:'14top/28sub one Linux race consumer',node029:'delivered finite offline scope per manager dispatch; independent review and global registration pending',handoffSync:'deferred_external_source_review_and_node029'};
c.evidence.push({id:'E-CONSENSUS-CORE-CANDIDATE-20261016',path:prefix+'closure.json',result:'passed_selected_new_consumer_pending_external_review',scope:'isolated candidate; given-set cryptography and assumed ACK only; no production consensus/funds'});
const wp = c.workPackages.find(w=>w.id==='M0.04');
if (!wp.evidence.includes(prefix+'closure.json')) wp.evidence.push(prefix+'closure.json');
wp.note += ' 020新增实际Go单高度安全状态候选，Safe1/锁/EXIT/TC/唯一候选与receipt顺序已运行14top/28sub/race0；5独立Safe1与10/11序列状态字段有限对照，非完整模型/真实耐久/共识。旧safetylog完整原子state不适用并在append前拒绝，下一实现真实完整责任接口与可信历史块/交接。内部源审修正已测，外部复核/node029未审时不sync/manifest/source摘要；全冻结、F001/015、资金未完成。';
const log = '\n## 2026-10-16 · CONSENSUS-CORE-CANDIDATE-20261016 · M0.04\n\n'+
'- MANAGER-WALLET-020按真实共识代码优先派工，在唯一新增tests/protocol/consensus-core-candidate独立Go module实现串行单高度内核。复用完整七字段codec/binding/规范ID、严格整数quorum、真实BLS PoP/聚合验签与safetyrecord；没有复制JS toy/编码/签名或接P2P/main/RPC。旧规范/源码/配置及其他开发者改动保持。\n'+
'- Safe1/当前或旧QC1单调锁、三入口同view冲突HALT留完整证明、EXIT/TC保锁、阶段唯一意图、完整typed责任→私有receipt→候选意图及Recheck已写。内部源审发现callback panic仍Development、冲突证据缺失、普通提议/旧Commit拒绝先吞冲突三项，均在首次执行前修正；原前像与review-notes保留。HALT证据仅内存/Stop不排空IO，无受信恢复或签名许可。\n'+
'- 现有真实safetylog只Bind/Intent/Halt，无法完整原子保存lock/highQC/entry。最小适配器先核绑定、在AppendIntent前明确unsupported并HALT；实际Linux文件/状态前后完全相同。正向测试ACK只是显式结构假设，不称物理耐久或生产事务。未知写/篡改/panic保留pending并失效，Stop旧终态不复活。\n'+
'- 缓存Linux Go1.24.6+Zig/CGO1、私有缓存、GOPROXY/GOSUMDB off；最终4Go gofmt后一次新包-race ELF 14top/28sub全部PASS，无race报告。89 staged源/资料、选定编译依赖前后hash相同，精确工具/ELF/source/raw保存；ELF74258b...。5/5独立Safe1预期，10/11序列仅mode/view/floor/EXIT/lock表字段核对，其他候选/字节/ACK/副本断言单列；late-final固定lock2A无现成proof未执行，Unsupported另组不冒充其重放。\n'+
'- 内部辅助源审和根对证书适配有界审，不是独立专业批准。外部固定源复核和node029组合模型仍pending；按派工不sync/manifest/source snapshot，0.69.0/556和845摘要37c306...完全保持。标准check仅报告生成视图过期，保存观察、不重复。current/log保存恢复点；closure/protocol-map列出下一完整原子store、可信父历史/合法块/交接、生产签名/outbox和QC2/apply最小接口。\n'+
'- 未执行旧六race/crypto/模型矩阵/钱包015/C/JNI/ADB/设备/API；未读取凭据、用户配置或数据，无安装下载/Windows交付。现节点仍无真实多节点投票/出块/最终确认，创建导入/逐笔签名/可信模拟提交回执资金、F001/原015/专业和全冻结仍未完成。软件0.0.1，本批非完整里程碑，无commit/tag/push/发行。\n';
if (fs.readFileSync(path.join(root,logPath),'utf8').includes('## 2026-10-16 · '+closure.batch)) throw new Error('Log already saved');
fs.writeFileSync(path.join(root,currentPath),JSON.stringify(c,null,2)+'\n');
fs.appendFileSync(path.join(root,logPath),log);
save('handoff.json',{batch:closure.batch,at:closure.at,status:'saved_pending_registration',current:describe(currentPath),log:describe(logPath),source:describe(prefix+'source-manifest.json'),closure:describe(prefix+'closure.json'),handoffSync:'not_run_by_dispatch020_dependency',handoffCheck:'observed stale generated view; intentionally not repeated',next:'Independent exact-source review of020 plus node029 delivery before joint registration; then implement reviewed full atomic safety-state persistence and authenticated history/block interfaces; no production activation',manifestAndSnapshotUnchanged:true});
console.log(JSON.stringify({saved:true,files:sources.files.length,top:execution.topLevelPasses,subcases:execution.subcasePasses,registration:'pending',productionConsensus:false}));
