const fs=require('node:fs');
const folder='docs/progress/evidence/native-custody-publication-2026-10-16';
const file='docs/progress/current.json',state=JSON.parse(fs.readFileSync(file));
if(state.session.lastLogEntry!=='NATIVE-HOST-NODE-REVIEW-CLOSE-20261016')throw Error('another global writer moved state');
const id='NATIVE-CUSTODY-PUBLICATION-20261016',now=new Date().toISOString();
const evidence=[
 {id:'E-NATIVE-CUSTODY-PUBLICATION-PUBLIC-20261016',path:folder+'/closure.json',result:'passed',scope:'新增异步draft/认证绑定/create-only发布前置；WSL23组268断言、JDK14、旧同步重构路径1新组合，双ABI/JNI/Java编译；同版旧恢复/AEAD/store/host不重跑，非Android认证或钱包完成。'},
 {id:'E-NATIVE-CUSTODY-PUBLICATION-ANDROID-20261016',path:folder+'/handoff.json',result:'not_run',scope:'真实Android Context/JNI/AppUID/Keystore和原CryptoObject、owner UI/后台/睡眠/备份/导入/逐笔签名、当前版本独立/专业/侧信道及真实资金未验。实体11785d69只读ADBoffline，无安装或配置数据修改。'},
 {id:'E-NATIVE-RECOVERY-PEER-20261016',path:'docs/progress/collaboration/node-infra/reviews/native-recovery-cross-author-20261016/review-result.json',result:'passed',scope:'另作者AI工程有限复核锁定minimum/full recovery；52交付hash、36锁定源及1显式排除漂移核对，原7事实/30probe/11命令，仅关联不重跑。排除host和本批005，非专业/Android/侧信道批准。'},
 {id:'E-NATIVE-HOST-V1-PEER-20261016',path:'docs/progress/collaboration/node-infra/reviews/custody-host-cross-author-20261016/review-result.json',result:'passed',scope:'另作者AI工程有限复核旧v1，30锁定源/32旧产物/15交付hash核对；新增构建/测试0，未见可复现actionable finding。不覆盖当前异步发布、真实Android/AppUID/认证或专业。'},
 {id:'E-NODE-IDENTITY-CONSUMER-20261016',path:folder+'/external-review-association.json',result:'passed',scope:'node010直接复用共享DevelopmentIdentity，61源/7交付/2binary/原10命令与4主10含子raw有限续审核对，未改node路径或重跑producer。原35保护摘要34不变/1授权变化保持；不认证链或资金。'},
 {id:'E-NODE-IDENTITY-CI-20261016',path:folder+'/node-identity-ci-plan.json',result:'not_run',scope:'root CI 0.1.6新增DevelopmentIdentityConsumer选择器，语法/格式/plan通过；实际wrapper/race/remote未执行。节点012独立race补证据尚未交，不预先批准。'}
];
for(const e of evidence){if(state.evidence.some(x=>x.id===e.id))throw Error('duplicate evidence');state.evidence.push(e);}
const wp=state.workPackages.find(x=>x.id==='M0.04');
if(wp.status!=='in_progress')throw Error('unexpected stage');
wp.evidence.push(...evidence.map(x=>x.id));
wp.note+=' 2026-10-16 MANAGER-WALLET-005异步native创建草稿及真实认证后密文create-only发布前置已保存，23/268、JDK14、改动旧同步1组合和双ABI/JNI/Java通过；Android认证/受保护owner/备份/导入/资金仍未完成。旧recovery/hostv1另作者复核只适用精确旧版；node010 direct helper消费61源及原验证有限核对并补CI selector，仅plan。candidate0.63.0/514draft，7显式修订6新登记，501旧对象/LF保持，software0.0.1，无完成里程碑。';
state.updatedAt=now;state.session.lastLogEntry=id;
state.session.runtimeResources='本批仅只读ADBdevices核11785d69offline；无APK构建/安装、配置/数据/凭据/PIN或系统/Windows工具链操作。WSL /tmp/superfast-custody-publication-bTn0Jj 两新消费者已退出，公开现场/产物和旧v1归档保留，无后台测试进程。';
state.summary.implemented.push('native-only异步创建草稿跨认证等待、同native期限/取消自动清理、完整AAD绑定和create-only密文发布已实现，durable/conflict/unknown/durable-revoked分开；公开WSL23/268、JDK14、旧同步改动路径1组合与双ABI/Java通过；产品UI/认证/备份/导入/资金未完成。');
state.summary.implemented.push('锁定旧恢复和hostv1两份跨作者AI工程复核已精确关联；node010薄adapter直接消费共享DevelopmentIdentity，61源和原10命令/4主10含子有限续审，无producer重跑。新CI selector仅静态plan，当前005独立/专业/Android审查未通过。');
state.resume.step='MANAGER-WALLET-005异步native草稿和认证后create-only密文发布前置已保存；23组268断言/JDK14/旧同步新组合1与双ABI/JNI/Java通过，不重复。下一补受保护native owner/备份确认/导入，待真机具备正当认证前置再验证Android Context/JNI/AppUID。完整冻结/可信账户模拟/本笔签名/节点真实回执仍未完成，Windows取消。';
state.resume.firstActions=[
 '读native-custody-publication-2026-10-16.md/closure/handoff及candidate：固定256bit/index0/空附加口令、native秘密跨认证等待/清理和create-only事实分类已实现；Android实际认证/受保护owner/备份/导入/RN产品未完成，不用bool或旧公开测试代替。仅推进尚未验证依赖。',
 '读external-review-association.json：旧minimum/full recovery与旧hostv1各自独立AI工程复核仅锁定版本，不能套用当前005。node010 direct helper61源原10命令有限续审已关联，rootCI已补选择器但实际CI/race未跑，节点012新补证据待其交付再核对。',
 ...state.resume.firstActions.slice(2)
];
state.resume.requiredReads.unshift({path:'docs/progress/evidence/native-custody-publication-2026-10-16.md',focus:'005实际代码/23与14及兼容1新组合，未知落盘/撤销后耐久结果、旧版review不适用、真实认证备份导入未完成'}, {path:folder+'/handoff.json',focus:'精确版本/复用/验证边界与下一原生owner/受保护备份导入前置，旧套件不重跑'});
state.resume.doNotRepeat.push('005公开native23/JDK14/改动旧同步兼容1和双ABI/JNI/Java已过；同源无新失败不重跑，不打APK。旧v1与recovery peer有界复核不重复执行producer。');
state.collaboration.coordinatorBatch={id,status:'native_async_publication_precursor_saved_real_android_and_product_pending',evidence:folder+'/closure.json',nodeEvidence:folder+'/external-review-association.json',milestoneCompleted:false,productFundingEnabled:false};
const node=state.collaboration.nodeInfrastructureObservation;
node.reviewedBatches.push('NODE-INFRA-DEVELOPMENT-IDENTITY-CONSUMER-20261016');
node.review=folder+'/external-review-association.json';node.currentOwnerBatch='MANAGER-NODE-012 race evidence follow-up';node.currentOwnerStage='in_progress_report_pending';node.newOwnerCodeApproved=false;
node.lastBoundedReviewedSource={batch:'NODE-INFRA-DEVELOPMENT-IDENTITY-CONSUMER-20261016',sourceCount:61,sourceManifestSha256:'a3fc0d5ea9f9588231473bea398106e99e59b3b3287d76560e5598cc1fd671cc',scope:'bounded direct-consumer source and original evidence association only; no full/professional/funds approval'};
fs.writeFileSync(file,JSON.stringify(state,null,2)+'\n');
const log='docs/progress/SESSION_LOG.md';
const entry=`\n## 2026-10-16 · ${id} · M0.04\n\n任务/范围：MANAGER-WALLET-005，原生创建/密文前置，复用既有RNG/recovery/codec/AEAD/noBackup/store，固定256bit/index0/空附加口令，不扩大生产资金范围。HEAD b700eac9ef5d79be8cd49340fe6ef2711cebe108/他人dirty保留。\n\n- 实际代码：host native持有跨异步认证payload，原ID/期限不续期；idle超期自动清理、active撤销后worker清理。Java/JNI只接实际AuthenticationResult/原CryptoObject，完整nativeAAD+系统nonce绑定，明文不出私有worker；只调用旧vs_create并区分durable/conflict/write_unknown/durable_revoked，不因取消虚称未落盘，不自动重试覆盖。无getter/外部熵/JS秘密/backup bool。\n- 修改：host C/h/CMake、JNI、NativeVaultHost/AndroidVaultKeys，新VaultPublicationResult及3新消费者、candidate/专用CI；根CI仅补DevelopmentIdentityConsumer selector。7旧明确修订/6新登记，candidate0.63.0/514draft，501旧对象/LF和16原raw preimages保持。软件0.0.1，不完成里程碑/提交/tag/推送。\n- 适用验证passed：新C23组268断言，1658为清零调用观测；JDK14；旧同步重构路径另1正常archive新组合；API24两ABI正常库/JNI及新consumer、API36Java编译。WSL/Bionic与JDK不是Android认证，正常符号无test seam/softwareGCM。原恢复/host30与9/AEAD/store/producer套件不重跑。新CI语法格式plan和registry一致性通过、ready=false；远程/实际CI未跑。\n- 初runner shell引用/文件缺失仅留工具history，保存build.cjs后实际编译成功；不伪造初始raw。23组包含注入IO错误，不称物理故障/掉电。\n- 审查：本005仅自审，独立/专业/侧信道not_run。另外仅关联旧minimum/full recovery独立作者52交付/36锁定源/1明确排除，以及旧hostv1的30源/32产物/15交付；均无可复现actionable finding，不能覆盖005。Java elapsedRealtime/C MONOTONIC各自检查，不称同源。node010直接消费共享helper61源/7交付/2binary/原10命令4主10含子有限核对，不重跑；34旧保护不变/1授权共享变化保持，012 race待新交付。\n- 未完成：真实Android Context/JNI/AppUID/Keystore认证、受保护native owner/后台睡眠/备份/导入、产品启用、本笔签名、可信账户模拟/提交真实回执、全协议/具名专业。取消/准备失败可留包装key别名，本前置不删/重建。资金授权不提升。\n- 设备/资源：先实际ADBdevices核11785d69offline；无安装/配置数据/凭据/PIN操作，旧APK/UID数据保持。WSL两公开consumer已退出，/tmp/superfast-custody-publication-bTn0Jj保留，无后台进程。未恢复Windows构建/打包/工具链安装。\n- 恢复/下一：先读native-custody-publication-2026-10-16.md、closure/handoff与external-review-association；补native受保护owner/备份确认/导入，真机可用及正当认证前置满足再验，完整阶段依赖保持。所有权旧797→804仅本批与已核node010，未知0；更新交接后sync/check，不把源码快照作业务批准。\n`;
if(fs.readFileSync(log,'utf8').includes('## 2026-10-16 · '+id+' ·'))throw Error('log duplicate');
fs.appendFileSync(log,entry);
console.log(JSON.stringify({lastLog:id,newEvidence:evidence.length,workPackage:wp.status}));
