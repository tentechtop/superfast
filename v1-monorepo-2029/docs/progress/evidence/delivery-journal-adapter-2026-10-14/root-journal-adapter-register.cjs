const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dir='docs/progress/evidence/delivery-journal-adapter-2026-10-14',json=p=>JSON.parse(fs.readFileSync(p)),lf=p=>crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replaceAll('\r\n','\n')).digest('hex');
const save=(p,v,flag='w')=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag});
const old=json(dir+'/manifest-before.json'),m=json('docs/protocol-freeze/manifest.json');assert.deepEqual(m,old);assert.equal(m.candidateVersion,'0.42.0');
const artifacts=old.domains.flatMap(d=>d.artifacts);assert.equal(artifacts.length,318);
const changed=['packages/wallet-ui/src/transactionDelivery.ts','docs/protocol-freeze/transaction-delivery-candidate.md'];
for(const a of artifacts.filter(a=>!changed.includes(a.path)))assert.equal(lf(a.path),a.sha256,a.path);
const review=json(dir+'/coordinator-association.json'),inc=json(dir+'/incremental-validation.json');
assert.equal(review.status,'passed_coordinator_file_association');assert.equal(review.independentReview,false);assert.equal(inc.result,'passed');
for(const b of review.bindings)assert.equal(lf(b.path),b.sha256LF,b.path);
const f8=m.domains.find(d=>d.id==='F8');for(const path of changed){const a=f8.artifacts.find(a=>a.path===path);assert(a);a.version='0.1.1';a.sha256=lf(path);a.status='draft';}
const added=['docs/protocol-freeze/delivery-journal-adapter-candidate.md','packages/wallet-ui/src/deliveryJournal.ts','tests/wallet-delivery-journal.test.cjs','tests/wallet-delivery-journal-cancellation.test.cjs'];
for(const path of added){assert(!artifacts.some(a=>a.path===path));f8.artifacts.push({path,version:'0.1.0',status:'draft',sha256:lf(path)});}
assert.equal(m.domains.flatMap(d=>d.artifacts).length,322);
for(const d of old.domains){const now=m.domains.find(x=>x.id===d.id);for(let i=0;i<d.artifacts.length;i++)if(!changed.includes(d.artifacts[i].path))assert.deepEqual(now.artifacts[i],d.artifacts[i]);}
const rows=[
 ['CONSUMER','validation-first.json','passed','Five changed-path commands0 and one new scripted-port consumer61/61 before stop-count guard tightening. No native/real-chain/independent review; old67/C/codec/crypto not replayed.'],
 ['FIRST-CANCEL','cancellation-first.json','failed','Only new persisted-stop attempt-count regression actually failed with missing expected rejection; original source/compiled snapshot/raw retained.'],
 ['CANCEL','cancellation-fixed.json','passed','New1/1 regression after only one stop-count condition tightened; current compiled snapshot saved before test, previous61 not rerun.'],
 ['INCREMENTAL','incremental-validation.json','passed','Affected format/shared compile/single-filelint/new cancellation regression; no Android or old behavior replay.'],
 ['ASSOCIATION','coordinator-association.json','passed','Coordinator file/output/current8sources association only; same author is not independent reviewer.'],
 ['REVIEW','review-pending.json','not_run','Independent engineering and professional review of new adapter/test outputs not_run. Prior independent C review does not approve this adapter.']
];
const checks=rows.filter(r=>r[0]!=='ASSOCIATION').map(r=>({result:r[2],report:dir+'/'+r[1],scope:r[3]}));f8.modelCheck.boundedChecks.push(...checks);
m.checks.deliveryJournalAdapterPrerequisite={result:'not_run',report:dir+'/review-pending.json',scope:'Shared adapter code/current targeted consumer evidence saved; independent engineering review, actual JNI/APP/native integration and funds/chain acceptance incomplete.'};
m.candidateVersion='0.43.0';m.updatedAt=new Date().toISOString();m.scope='All F1-F8 remain draft. Strict shared public journal task/revision/immutable-bytes/cancel binding candidate,61new scripted checks plus1targeted cancellation fix; independent review/JNI/APP/native/finality/funds incomplete. Old316 objects/LF intact,two owned delivery artifacts revised0.1.1,four added,322total. User again confirms wallet/node business not closed; prioritize real transfer integration with stage gates, no Windows work.';
const c=json('docs/progress/current.json'),pack=c.workPackages.find(p=>p.id==='M0.04');assert.equal(pack.status,'in_progress');
for(const[suffix,file,result,scope]of rows){const id='E-F8-DJA-'+suffix;assert(!c.evidence.some(e=>e.id===id));c.evidence.push({id,path:dir+'/'+file,result,scope});pack.evidence.push(id);}
const integrationID='E-WALLET-TRANSFER-INTEGRATION-STATUS';assert(!c.evidence.some(e=>e.id===integrationID));c.evidence.push({id:integrationID,path:'docs/wallet-transfer-integration.md',result:'not_run',scope:'Current source/evidence mapping: node main is runtime-only, account store is isolated memory/no RPC; wallet native signatures and actual finalized receipt flow absent. Full Android transfer acceptance not_run.'});pack.evidence.push(integrationID);
c.blockers.push({id:'B-F8-JOURNAL-ADAPTER-REVIEW',workPackage:'M0.04',detail:'新strict共享日志适配已保存61新消费者与停止计数1补充，代码/测试同作者；独立工程审查未完成，JNI/实际APP UID/noBackup及真实C端口尚未接入。',unblock:'由独立审查者核对当前8源码、原取消失败/仅一条件修订、两份实际输出及native宿主义务；再做真实JNI/APP目录/原生CAS联调。自查和脚本不能替代独立或专业批准。',evidence:['E-F8-DJA-REVIEW','E-F8-DJA-CONSUMER','E-F8-DJA-CANCEL']});
c.summary.implemented.push('F8 strict deliveryJournal共享日志适配：复用原记录校验，规范ASCII JSON/task-step/native修订完整绑定、CAS前当前任务核对/不可替换签名原字节/取消与终态保持/坏ACK停止；新脚本61与新增停止计数回归修复1通过。未接JNI/APP/C真实端口，独立审查及真实链钱包闭环未完成。');
pack.note='candidate0.43/322draft；316旧artifact对象/LF保持，2提交候选仅导出既有validator并升0.1.1，4新adapter/测试资料。61首消费者通过后发现停止仍增次数，新1反例真实失败/仅一条件修复后1通过，旧61不重跑。独立review/JNI/APP/可信账户/节点持久提交/最终回执未完成；用户再次指出未闭环，以转账交付为主线，M0.04in_progress/software0.0.1/41pending/readyfalse，锁暂缓/Windows取消。';
c.session.activeWorkPackage=null;c.session.lastLogEntry='F8-DELIVERY-JOURNAL-ADAPTER-20261014';c.session.runtimeResources='共享源码/新Node消费者与文件关联，仅只读核对node启动入口和另一对话交付；未启动/安装APP、未操作模拟器/安全锁/API设置，未改nodeowner及Windows产品。构建JS/本批helper留.build，无运行helper。';
c.collaboration.coordinatorBatch={id:'F8-DELIVERY-JOURNAL-ADAPTER-20261014',status:'saved_candidate_awaiting_independent_review_and_native_integration',evidence:'docs/progress/evidence/delivery-journal-adapter-2026-10-14.md',milestoneCompleted:false,productFundingEnabled:false};
c.resume.step='集中推进普通原生币转账闭环：节点持久状态/查询模拟/验证提交/最终回执与钱包原生创建导入/逐笔签名按同一功能接线；先闭合对应完整协议和阶段前置。';
c.resume.reason='用户2026-10-14再次明确钱包与节点未闭环。当前启动入口只提供runtime、账户提交未接生产RPC和持久链、钱包未接原生签名；新增日志适配是必要前置，不是业务交付，后续成果按完整转账路径验收。';
c.resume.firstActions.unshift('读docs/wallet-transfer-integration.md和实际node main/API入口：围绕同一笔普通原生币转账闭合状态权威、查询/模拟/提交/回执接口与持久提交恢复契约；生产运行接线遵守M0完整冻结→M1→M2→M3，不把dev内存提交包装成链最终确认。复用已审账户codec/匹配/Plan/store，nodeowner文件保持。','复用本批deliveryJournal及C日志，补独立工程审查和实际JNI/APP noBackup/native counter接线；原hardlinkguard与设备安全锁正路径仍未完成，不重跑旧61/67/120或催PIN。');
c.resume.requiredReads.unshift({path:'docs/wallet-transfer-integration.md',focus:'用户最新指出未闭环；实际node启动/隔离store/钱包原生签名与最终回执缺项，以同一功能六步实际验收，阶段和安全前置保持。'},{path:'docs/protocol-freeze/delivery-journal-adapter-candidate.md',focus:'严格共享记录/native修订/身份/不可替换原交易/停止次数，new61+1仅脚本，独立审查与JNI/实际产品保持未完成。'});
c.resume.requiredReads.find(r=>r.path==='docs/protocol-freeze/manifest.json').focus='candidate0.43/322draft/316old保持/两owned delivery0.1.1/41pending/readyfalse；新adapter独立review/JNI/产品资金未通过，旧C硬链接阻断与锁暂缓保持。';c.updatedAt=m.updatedAt;
save('docs/protocol-freeze/manifest.json',m);save('docs/progress/current.json',c);
save(dir+'/registration.json',{at:m.updatedAt,previousCandidate:'0.42.0',candidate:m.candidateVersion,previousArtifacts:318,artifacts:322,old316ObjectsAndLFHashesPreserved:true,changedOwnedArtifacts:changed,newPaths:added,independentReview:'not_run',softwareVersion:json('package.json').version,milestoneCompleted:false,productFundingEnabled:false},'wx');
fs.appendFileSync('docs/module-map.md','\n\n## 2026-10-14 严格任务日志与转账接线主线\n\n`packages/wallet-ui/src/deliveryJournal.ts` 复用transactionDelivery记录校验，固定任务/步骤/原生修订和完整ASCII资料，未知ACK停止，签名原字节不可替换、取消不可解除或增加次数；两新消费者61+1、独立审查not_run。尚无JNI/APP/native实际端口或资金。见 `docs/progress/evidence/delivery-journal-adapter-2026-10-14.md`。用户再次指出钱包与节点未闭环，实际node启动与产品缺项/六步验收集中在 `docs/wallet-transfer-integration.md`，后续按转账功能接线及阶段前置推进。\n');
fs.appendFileSync('docs/progress/SESSION_LOG.md',[ '',
 '- 实际实现：deliveryJournal.ts固定journalID/taskID/stepID、规范ASCII JSON与双revision、CAS前读原任务/原生CAS宿主义务；原交易不可替换、尝试次数/取消/终态保持，输入/方法拥有、16队列及固定错误，坏ACK后实例停机。transactionDelivery只新导出copyDeliveryRecord，原校验/执行正文LF完全保持；index/shared编译加入，集中候选同步。',
 '- 实际验证：validation-first五cmd0（format/sharedcompile/workspacetypes/lint/newconsumer），61/61=11top50sub；新增source/input/native-packet/identity/ACK/queue/scripted-CAS/executor恢复场景，无真实签名/链/原生耐久。初大patch因doc上下文不匹配被工具拒绝，Test-Path/rg实际确认未写入，修正精确上下文后应用；不是代码编译失败。',
 '- 自查发现persistedstop仍能增次数。只新增取消测试实际exit1/Missingexpectedrejection，原源码/compiledJS/原始流保存；仅一停止次数条件加严，incremental4cmd0及new1/1，旧61未重跑。旧67delivery/C原生126/codec/crypto/store同版套件不重跑。coordinator-association核对8源/双流/实际compiled快照和精准变化，只是自查；两新consumer同作者，独立工程/专业review未交付not_run，不用旧C独立审查代替。',
 '- 用户本批明确到现在钱包与区块链没有闭环。只读main和节点另一对话handoff确认runtime-only入口/开发内存store/noRPC/no持久，产品native签名未接；docs/wallet-transfer-integration.md保存创建导入→可信账户模拟→逐笔签名→节点验证持久提交→真实最终回执→余额历史六步任务与实际缺项。后续按此功能推进对应集中协议/接口/实现，而非统计候选数量当完成；M0完整冻结及M1→M2→M3依赖保持。',
 '- 登记0.43/322draft：316旧对象/LF完全保持，2自有提交资料0.1.1只增加validator导出，4新资料；readyfalse/41pending/M0.04in_progress/software0.0.1，无完成里程碑commit/tag/push/发布。新B-F8-JOURNAL-ADAPTER-REVIEW保留独立审查和真实JNI/APP缺项，旧C整套失败/三hardlinkguardnot_run、设备锁暂缓保持。公开测试和源码之外无用户数据，APP前台/设置/安全锁及nodeowner未改，Windows未恢复。',
 '- 收尾：证据delivery-journal-adapter-2026-10-14.md/目录；metadataformat/freezecheck/ready预期拒绝/git观察/handoff sync-check独立捕获并保存摘要。恢复最少读transfer-integration、当前adapter/旧native契约及node实际入口；复用现成codec/验证/Plan/store，接完整业务接口/原生宿主，未冻结/未审/未实测资金保持未完成。无运行helper，.build产物保留。',''].join('\n'));
console.log(JSON.stringify({candidate:m.candidateVersion,artifacts:322,preserved:316,independentReview:'not_run',walletTransferClosed:false}));
