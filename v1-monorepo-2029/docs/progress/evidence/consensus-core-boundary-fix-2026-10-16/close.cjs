const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../../../..'),prefix='docs/progress/evidence/consensus-core-boundary-fix-2026-10-16/';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(path.join(root,p));
const json=p=>JSON.parse(read(p)),describe=p=>({path:p,bytes:read(p).length,sha256:sha(read(p))});
const save=(n,v)=>fs.writeFileSync(path.join(__dirname,n),JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const m=json(prefix+'source-manifest.json'),e=json(prefix+'execution-association.json'),review=json(prefix+'review-result.json');
if(review.disposition!=='bounded_internal_review_no_new_actionable_finding')throw new Error('Final internal review pending');
for(const f of [...m.files,...m.retainedInputs])if(sha(read(f.path))!==f.sha256)throw new Error('Fixed source/input drift: '+f.path);
const statePath='docs/progress/current.json',logPath='docs/progress/SESSION_LOG.md';
for(const [p,n] of [[statePath,'current.json.before-close'],[logPath,'SESSION_LOG.md.before-close']])fs.copyFileSync(path.join(root,p),path.join(__dirname,n),fs.constants.COPYFILE_EXCL);
const closure={
 batch:'CONSENSUS-CORE-BOUNDARY-FIX-20261016',dispatch:'MANAGER-WALLET-021',at:new Date().toISOString(),
 status:'author_boundary_repairs_and_related_runtime_delivered_pending_external_review',
 sources:describe(prefix+'source-manifest.json'),execution:describe(prefix+'execution-association.json'),
 runtimeSummary:describe(prefix+'runtime-summary.json'),internalReview:describe(prefix+'review-result.json'),
 beforeSourceFiles:8,finalSourceFiles:m.files.length,changedSourcePaths:m.changes.map(c=>c.path),
 findings:{
  '030-Q1':{authorStatus:'repaired_and_public_regressions_passed',oldObserved:'Is panic escaped Persist; selector failed exit1',change:'Store call and one external Is/Unwrap classification run without kernel lock inside recover; only private outcome and fixed internal errors reach failure handler/caller; terminal state rechecked',limits:'Old reentrant deadlock not executed; new reentry cases pass. Does not terminate arbitrary hanging external methods/IO or guarantee physical durability.'},
  '030-Q2':{authorStatus:'repaired_and_public_regressions_passed',oldObserved:'Pending conflict ignored and original request still ACK/Recheck succeeded; selector failed exit1',change:'Complete-context valid conflict observation precedes busy at all three QC entrances, compares accepted and verified pending proofs, retains both, HALTs and invalidates epoch/receipts/candidate recheck',limits:'Mutex-linearized action validity only; cannot erase previously completed calls/signatures or interrupt IO. No production Sign API exists.'}
 },
 schemaCorrections:[describe(prefix+'evidence-schema-correction.json'),describe(prefix+'evidence-reference-correction.json')],
 preliminaryReview:'030 remains needs_changes for its fixed intermediate snapshot; manager verified same paths in020 final. Neither is rewritten as021 final review.',
 oldReproductionExecutions:2,oldReproductionExitCodes:[1,1],repairedExecutions:1,
 topLevelPasses:e.repairedExecution.topLevelPasses,subcasePasses:e.repairedExecution.subcasePasses,
 groups:{newBoundary:14,affectedExistingLocal:14,externalOldSuites:0},raceWarnings:0,
 actualConcurrentOrder:e.repairedExecution.observedConcurrentOrder,
 reviewScope:'Internal bounded source/evidence review only; external independent fixed final-source review pending, professional not_run',
 persistence:'Positive full-state ACK remains an explicit structural test echo. No real complete atomic persistence/recovery adapter; actual old safetylog rejection remains.',
 preserved:'020 evidence and030 snapshots, old protocol/crypto/log/model/native sources, root CI, manifest0.69.0/556 and source snapshot845 unchanged',
 handoffSync:'not_run_by_dispatch021_unreviewed_source_dependency',
 nextRequiredInterfaces:['real complete atomic safety-state transaction/durable receipt and unknown/restart/fencing recovery','authenticated parent/history/member context and complete block validity','legal leader handover, production signer/outbox recheck','QC2/FinalProof/atomic apply, real node P2P and multi-node votes/blocks/finality'],
 softwareVersion:'0.0.1',milestoneCompleted:false,localCommit:false,tag:false,push:false,release:false,
 productionConsensus:false,fundsEnabled:false,fullProtocolFrozen:false,professionalApproved:false,F001:'open',original015Retried:false,
 credentialOrUserDataOperations:0,deviceOperations:0,downloads:0,installs:0,WindowsDeliveryResumed:false,
 collector:describe(prefix+'close.cjs')
};
save('closure.json',closure);
const c=json(statePath);
if(c.collaboration.coordinatorBatch.id!==closure.batch)throw new Error('Coordinator ownership changed');
if(c.evidence.find(e=>e.id==='E-CONSENSUS-CORE-CANDIDATE-20261016')?.result!=='passed')throw new Error('Owned schema correction lost');
c.updatedAt=closure.at;c.session.lastLogEntry=closure.batch;
c.session.runtimeResources='021私有Linux /tmp/superfast-consensus-boundary-20261016-UudEe6，缓存Go1.24.6/CGO1/race。固定020源+新回归两selector各exit1；修后一次相关包28top/79sub通过/race0，单barrier实际ACK先于conflict。无常驻服务或监听，无旧外部套件/015/设备/凭据/配置数据操作。';
c.resume.step='021已真实复现020最终源的030-Q1 Is panic及Q2 pending漏冲突，并修无锁受保护错误归一、busy外有效冲突观察与终态粘性。修后相关包一次Linux-race28top/79sub通过，实际只观察一次ACK先于conflict的竞争，非全调度。证据result及ID引用已纠正，旧值/失败保留。先审本批固定source-manifest/closure/两旧失败与修后raw；030只是中间预审，021外部最终源码复核/029独立复核仍pending，不sync/manifest/source摘要。下一真实完整责任原子存储/恢复、可信历史与块，再节点接线/多节点，F001/015/全冻结/资金门保持。';
c.resume.firstActions.unshift('读consensus-core-boundary-fix-2026-10-16/closure、source-manifest、execution-association及review-result：021源修正/28top79sub与两个旧失败按准确源分开；030预审历史不覆盖。先外部固定最终源复核，不重复新同版或旧无关套件，不提前登记/启用。');
c.resume.requiredReads.unshift(...['closure.json','source-manifest.json','execution-association.json','review-result.json'].map(n=>({path:prefix+n,focus:'021两问题的真实修前失败/精确源差异/修后相关race，结构ACK与实际持久化缺口、外部复核pending，不是节点共识或资金许可'})));
c.resume.doNotRepeat.push('021已在固定020源各一次复现Q1/Q2失败，修后一次28top/79sub-race通过；原新回归函数体关联与源码/ELF/raw保持。无新变化不重跑；旧deadlock未动态复现、单barrier只ACK-first，不能抬成全调度。无原015/设备/外部旧crypto或模型执行，不同步未审源摘要。');
c.summary.implemented.push('021隔离Go共识候选修复外部错误方法重入/panic与pending冲突终止边界；两个旧源新回归失败留证，修后相关Linux-race28top/79sub，结构ACK/无生产共识及资金权限，待外部最终源复核。');
c.collaboration.coordinatorBatch={...c.collaboration.coordinatorBatch,status:closure.status,evidence:prefix+'closure.json',sourceManifest:prefix+'source-manifest.json',preliminary030:'needs_changes_intermediate_snapshot_retained',internalReview:'bounded_no_new_actionable_finding',externalFinalSourceReview:'pending',softwareMilestoneCompleted:false,productFundingEnabled:false,handoffSync:'deferred_unreviewed_final_source_and_node029'};
const wp=c.workPackages.find(w=>w.id==='M0.04');
function addEvidence(item){if(c.evidence.some(e=>e.id===item.id))throw new Error('Duplicate evidence');c.evidence.push(item);if(!wp.evidence.includes(item.id))wp.evidence.push(item.id);}
addEvidence({id:'E-CONSENSUS-CORE-PREFLIGHT030-20261016',path:'docs/progress/collaboration/node-infra/reviews/consensus-core-source-preflight-20261016/findings.json',result:'failed',scope:'030固定中间快照源码预审needs_changes，无执行/非020或021最终验收；Q1/Q2管理者核020最终仍在，本批作者修后尚待外部复核，保留原审查结论'});
addEvidence({id:'E-CONSENSUS-CORE-BOUNDARY-FIX-20261016',path:prefix+'closure.json',result:'passed',scope:'021作者相关Linux-race一次28top/79sub含14新边界/14受影响旧组；给定proof集合与假设结构ACK，无物理完整事务/专业或生产共识资金批准，独立最终源复核pending'});
wp.note+=' 021两旧源回归各exit1复现030-Q1 Is panic与Q2 pending漏冲突后可ACK/Recheck。无锁recover错误归一/私有outcome、busy外accepted+pending证明冲突停机与终态粘性已修，相关Linux-race28top/79sub一次通过；单barrier仅ACK-first。030中间needs_changes保留，外部最终源复核pending。纠正020 result和证据ID引用，旧值保留；不sync/manifest/source摘要，不提升全冻结/真实共识/物理耐久/资金或里程碑。';
const log='\n## 2026-10-16 · '+closure.batch+' · M0.04\n\n'+
'- MANAGER-WALLET-021按030中间快照预审与管理者对020最终源的直接核对修Q1/Q2。先固定8旧源及13输入/全局前像；030原needs_changes/closing观察与020源/证据不改，不能称030已评定最终交付。HEAD仍b700eac...、软件0.0.1，保留整仓其他dirty。\n'+
'- 固定020 kernel90c073.../respons2bde10...加新公开回归，Linux-race同一旧ELF两selector各运行一次exit1：Is panic逃出Persist；pending冲突被busy吞掉，原请求仍ACK/Recheck成功。原raw/ELF/source保存，未超时，无旧14组执行；旧重入死锁只静态依据不称动态复现。\n'+
'- 仅改kernel/responsibility/README并新增kernel_test.go。Q1把store调用和一次errors.Is分类放同一无锁recover内，归一私有outcome和固定内部错误，锁内不执行外部Error/Is/Unwrap；合法包装unsupported保留，Stop/Unknown终态不覆盖。Q2三入口先终态/完整context/accepted和pending已验QC冲突观察，再普通busy；HALT保双完整证明、原pending和epoch失效，不应用pending锁，不撤回已完成调用或排空IO。\n'+
'- 新测试foreign第一夹具误把改ctx未重签字节当有效proof，内部只读审在修后执行前发现并修为真实原opaque QC对foreign Machine；原草稿留在旧对照源，仅两selector运行未触该helper。另加ACK-first及单barrier竞争；两旧selector在最终fmt前函数段字节相同，关联保存。\n'+
'- 仅3改动Go最终gofmt后，修后一次相关包-race28top/79sub全部PASS/race0，含14新边界+14因共用qc/Persist改变受影响旧组；90 staged/93非标准编译输入前后0漂移，原/新ELF与工具身份/raw/hash保存。单竞争实际ACK before conflict，非穷举；Is/Unwrap panic/重入、先Stop/包装unsupported、5种pending×3QC入口、pending-only证明、blocked IO/issued receipt、invalid/foreign及终态分项覆盖。\n'+
'- 020登记result非法值先纠正为passed并限制作者14/28；标准status/check随后暴露同条wp引用误写path，保存失败再改为证据ID。针对性标准check只剩生成视图过期；新收尾标准结果见handoff，不sync压过未审源。新增030 failed源码预审及021 passed作者运行证据分列，整体M0.04仍in_progress。manifest0.69.0/556、845source快照精确保持，根CI/旧规范/crypto/log/模型/native不改。\n'+
'- 内部有界源/差异/原始证据复读非专业批准，021外部固定最终源/029独立审查仍pending。正向ACK仍公开结构假设，真实完整责任原子存储/unknown与重启恢复、可信父历史/块/交接、生产签名和QC2/apply/节点多节点最终性未完成。无外部旧suite/015/C/JNI/设备/API/凭据数据操作，无下载安装或Windows恢复；F001/原015/完整冻结及逐笔资金门保持。无完成里程碑/commit/tag/push/发行。\n';
if(read(logPath).toString('utf8').includes('## 2026-10-16 · '+closure.batch))throw new Error('Log already appended');
fs.writeFileSync(path.join(root,statePath),JSON.stringify(c,null,2)+'\n');fs.appendFileSync(path.join(root,logPath),log);
const r=spawnSync(process.execPath,['scripts/handoff.mjs','check'],{cwd:root,shell:false,maxBuffer:64*1024*1024});
const check={program:process.execPath,args:['scripts/handoff.mjs','check'],exitCode:r.status,signal:r.signal,spawnError:r.error?.code??null};
for(const k of ['stdout','stderr']){const b=r[k]??Buffer.alloc(0),name='handoff-final-check.'+k+'.raw';fs.writeFileSync(path.join(__dirname,name),b,{flag:'wx'});check[k]={...describe(prefix+name)};}
save('handoff-final-check.metadata.json',check);
save('handoff.json',{batch:closure.batch,at:closure.at,status:'saved_pending_external_final_source_review',current:describe(statePath),log:describe(logPath),closure:describe(prefix+'closure.json'),sourceManifest:describe(prefix+'source-manifest.json'),handoffCheck:check,handoffSync:'not_run_by_dispatch021',next:'Independent fixed021 final-source review before registration; implement complete atomic state persistence/recovery and authenticated history/block interfaces next, no production activation',manifestAndSourceSnapshotUnchanged:true});
console.log(JSON.stringify({saved:true,top:closure.topLevelPasses,subcases:closure.subcasePasses,finalCheckExit:r.status,checkDiagnostic:(r.stderr??Buffer.alloc(0)).toString('utf8').trim(),registration:'pending'}));
