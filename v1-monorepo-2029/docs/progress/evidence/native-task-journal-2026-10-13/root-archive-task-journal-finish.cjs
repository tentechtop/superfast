// Interrupted batch closure. File association only; no candidate execution or device operation.
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const dir = 'docs/progress/evidence/native-task-journal-2026-10-13';
const read = p => fs.readFileSync(p), json = p => JSON.parse(read(p));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const lf = p => sha(read(p).toString('utf8').replaceAll('\r\n', '\n'));
const binding = p => ({path:p, bytes:read(p).length, sha256:sha(read(p)), sha256LF:lf(p)});
const save = (p,v,flag='wx') => fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag});
const stable = b => {assert.equal(lf(b.path),b.sha256LF,b.path);};
const checkStream = s => {assert.equal(read(s.path).length,s.bytes,s.path);assert.equal(sha(read(s.path)),s.sha256??s.rawSha256,s.path);};
const source=json(dir+'/source-review.json'), ps=json(dir+'/probe-source-review.json');
assert.equal(source.status,'passed');assert.equal(ps.status,'passed');
assert.equal(source.professionalApproval,false);assert.equal(ps.professionalApproval,false);
source.bindings.forEach(stable);ps.bindings.forEach(stable);
const association=json('.build/task-journal-first-associated.json');
assert.equal(association.status,'passed-evidence-association');assert.equal(association.nativeAcceptance,'failed');
association.sourceBindings.forEach(stable);
for(const b of association.raw){assert.equal(sha(read(b.path)),b.sha256,b.path);}
fs.copyFileSync('.build/task-journal-first-associated.json',dir+'/first-association.json',fs.constants.COPYFILE_EXCL);
const first=json(dir+'/native-first-observation.json');
assert.equal(first.actualExit,1);assert.deepEqual(first.nativeResult.counts,{cases:126,passed:120,failed:6,wholeFailureZeroChecks:36,independentFileFacts:16});
assert.deepEqual(read('tests/native/task-journal/task_journal_test.c'),read(dir+'/consumer-first-source.snapshot'));
const probe=json(dir+'/hardlink-probe-validation.json');
assert.equal(probe.result,'blocked');assert.equal(probe.actualProbeExit,2);assert.equal(probe.fullNativeSuitePassed,false);
assert.equal(probe.foregroundUnchanged,true);assert.equal(probe.sourceStable,true);
assert.equal(probe.former120CasesReplayed,false);assert.equal(probe.entire126SuiteReplayed,false);
assert.equal(probe.originalFirstFailureCauseBackfilled,false);
probe.sourceBindings.forEach(stable);
assert.equal(probe.commands.length,9);
for(const c of probe.commands){assert.equal(c.actualExitCode,c.id==='run'?2:0);checkStream(c.stdout);checkStream(c.stderr);}
const run=probe.commands.find(c=>c.id==='run');
const markers=read(run.stdout.path).toString('utf8').split(/\r?\n/).filter(l=>l.startsWith('SUPERFAST_TASK_JOURNAL_HARDLINK_PROBE_RESULT:'));
assert.equal(markers.length,1);assert.deepEqual(JSON.parse(markers[0].slice('SUPERFAST_TASK_JOURNAL_HARDLINK_PROBE_RESULT:'.length)),probe.nativeResult);
assert.deepEqual(probe.nativeResult.counts,{cases:3,passed:0,failed:0,blocked:3,notRun:3});
for(const c of probe.nativeResult.cases){assert.equal(c.link.errno,13);assert.equal(c.link.errnoCode,'EACCES');assert.equal(c.actualHardlinkConstructed,false);assert.equal(c.guard.status,'not_run');assert.equal(c.guard.actualCode,null);assert.equal(c.targetStat.exists,false);assert.equal(c.targetStat.errno,2);}
assert.equal(sha(read(probe.binary.path)),probe.binary.sha256);
assert.equal(sha(read(probe.reusedCoreLibrary.path)),probe.reusedCoreLibrary.sha256);
assert.deepEqual(read(probe.reusedCoreLibrary.path),read(dir+'/reused-x86-core-library.snapshot'));
const allBindings=[...source.bindings,...probe.sourceBindings.filter(b=>!source.bindings.some(s=>s.path===b.path))];
save(dir+'/continuation-association.json',{
  at:new Date().toISOString(),status:'passed_coordinator_file_association',independentReview:false,professionalApproval:false,
  bindings:allBindings,firstIndependentEvidence:binding(dir+'/first-association.json'),probeReport:binding(dir+'/hardlink-probe-validation.json'),
  originalSuite:{result:'failed',cases:126,passed:120,failed:6,rerun:false},
  probe:{result:'blocked',exit:2,blocked:3,guardsNotRun:3,originalCauseBackfilled:false},
  finalIndependentProbeEvidenceReview:'not_run: original reviewer is absent from the current live-agent inventory; no final review artifact was delivered',
  resumedHandoff:{status:{toolChunk:'36c32a',exit:1},check:{toolChunk:'25acd7',exit:1},error:'会话日志/运行资源记录缺失',rawStreamsCaptured:false},
  fundsAuthorized:false,productJournalConnected:false,milestoneCompleted:false
});
const old=json(dir+'/manifest-before.json'), m=json('docs/protocol-freeze/manifest.json');
assert.deepEqual(m,old);assert.equal(m.candidateVersion,'0.41.0');
const oldArtifacts=old.domains.flatMap(d=>d.artifacts);assert.equal(oldArtifacts.length,306);
for(const a of oldArtifacts)assert.equal(lf(a.path),a.sha256,a.path);
const paths=allBindings.map(b=>b.path);assert.equal(paths.length,12);
const f8=m.domains.find(d=>d.id==='F8');
for(const path of paths){assert(!oldArtifacts.some(a=>a.path===path));f8.artifacts.push({path,version:'0.1.0',status:'draft',sha256:lf(path)});}
const rows=[
 ['SOURCE','source-review.json','passed','Separate static C journal/contract/consumer review; no professional or product approval.'],
 ['REFERENCE','reference-generate.json','passed','One independent public 16-file/5-anchor reference generation; original facts not recomputed.'],
 ['FIRST','native-first-observation.json','failed','Actual whole Android shell UID suite126/120passed/6failed; hardlink fixture setup failed, original errno unknown. ARM64 build only.'],
 ['ASSOCIATION','first-association.json','passed','Separate first-run source/ELF/generated-header/raw association only. Native acceptance remains failed; dependency hashes are review-time observations.'],
 ['PROBE-SOURCE','probe-source-review.json','passed','Separate static hardlink-probe review: only actual constructed links run guards.'],
 ['PROBE','hardlink-probe-validation.json','not_run','New actual probe exit2/blocked: three linkat EACCES and absent targets; all three guards not_run. No original error backfill or old suite replay.'],
 ['CONTINUATION','continuation-association.json','passed','Coordinator current file/raw association only; final independent probe-evidence review not_run, professional false.']
];
const checks=rows.filter(r=>r[0]!=='CONTINUATION').map(r=>({result:r[2],report:dir+'/'+r[1],scope:r[3]}));
f8.modelCheck.boundedChecks.push(...checks);
m.checks.nativeTaskJournalPrerequisite={result:'failed',report:dir+'/native-first-observation.json',scope:'Source implemented, partial Android shell-UID positives; full native suite failed, hardlink guards and production bridge not_run, final independent probe evidence review pending.'};
m.candidateVersion='0.42.0';m.updatedAt=new Date().toISOString();
m.scope='All F1-F8 remain draft. Android C journal/CAS prerequisite plus independent public facts and partial native evidence; full suite failed6 hardlink fixture/refusal cases, new probe3guards not_run/EACCES. APP/noBackup/JNI/trusted payload/finality/funds and final probe independent evidence review incomplete. Old306 artifacts preserved,318total; no Windows product work.';
assert.equal(m.domains.flatMap(d=>d.artifacts).length,318);
for(const d of old.domains)assert.deepEqual(m.domains.find(x=>x.id===d.id).artifacts.slice(0,d.artifacts.length),d.artifacts);
const c=json('docs/progress/current.json'),pack=c.workPackages.find(p=>p.id==='M0.04');assert.equal(pack.status,'in_progress');
for(const [suffix,file,result,scope]of rows){const id='E-F8-NTJ-'+suffix;assert(!c.evidence.some(e=>e.id===id));c.evidence.push({id,path:dir+'/'+file,result,scope});pack.evidence.push(id);}
assert(!c.blockers.some(b=>b.id==='B-NATIVE-TASK-JOURNAL-HARDLINK'));
c.blockers.push({id:'B-NATIVE-TASK-JOURNAL-HARDLINK',workPackage:'M0.04',detail:'首实际native suite126/120passed/6failed，硬链接样本未构造；新shellUID探测三linkat即时EACCES/目标ENOENT，三个真实hardlink guard保持not_run。原suite未捕获errno，不反填原因；最终probe独立证据审查未交付。',unblock:'在实际APP UID/noBackup或已授权能真实构造hardlink的同ABI环境验证三个拒绝路径并完成独立证据审查；不提权、改SELinux、伪造nlink或删测试。继续不依赖该阻断的原生桥接/设备创建导入与可信节点必要前置。',evidence:['E-F8-NTJ-FIRST','E-F8-NTJ-PROBE','E-F8-NTJ-CONTINUATION']});
c.summary.implemented.push('F8 Android C任务日志/CAS候选：固定ID/严格UIDmode单链接/独立flock/完整文件及目录同步与重开；独立16文件事实，actual shellUID126中120通过/6硬链接样本相关失败，新增probe3EACCES/guardnot_run。真实APP/JNI/可信payload/最终回执资金未接，最终probe独立证据审查未完成。');
pack.note='candidate0.42/318draft/old306保持；native任务日志真实双ABI编译、x86shell126/120passed/6failed，竞争与ACK后kill重开分项通过；新probe3guardnot_run/EACCES。source及首证据关联独立审查已完成，最终probe证据独立审查未完成。M0.04in_progress/software0.0.1/41pending/readyfalse；生产APP/逐笔签名/可信账户和真实链回执未完成，用户安全锁暂缓、Windows取消。';
c.session.activeWorkPackage=null;c.session.lastLogEntry='F8-NATIVE-TASK-JOURNAL-20261013';
c.session.runtimeResources='本批既有NDK交叉Android双ABI，shellUID公开CLI及单独hardlink probe；未安装/启动诊断APP、未操作钱包/API配置/安全锁，钱包前台保持。公开测试文件/锁留在各自fresh /data/local/tmp目录，源码helper/ELF留在.build/task-journal-*，无当前运行helper。接续仅文件关联/元数据收尾；nodeowner保持，无Windows产品工作。';
c.collaboration.coordinatorBatch={id:'F8-NATIVE-TASK-JOURNAL-20261013',status:'closed_bounded_candidate_with_native_failures',evidence:'docs/progress/evidence/native-task-journal-2026-10-13.md',milestoneCompleted:false,productFundingEnabled:false};
c.resume.step='接入钱包原生任务日志的严格记录/修订桥接并补实际APP目录验证；继续原生创建/导入与逐笔签名、可信账户/模拟和真实节点回执完整前置。';
c.resume.reason='已保存C日志实现和真实native部分结果，整套失败及hardlink环境/最终独立证据审查保持未完成；不重跑120旧正例或把shellUID持久化当完整产品。用户暂不设安全锁，先推进无锁依赖的工作。';
c.resume.firstActions.unshift('读native-task-journal证据与契约，复用已有C/CAS和delivery；设计实现严格DeliveryRecord/native counter/JNI桥接及APP自有noBackup目录，实际hardlink拒绝与最终probe独立证据审查保持未完成。不重跑旧126/67/codec/crypto，不降低权限或催PIN。');
c.resume.requiredReads.unshift({path:'docs/progress/evidence/native-task-journal-2026-10-13.md',focus:'整套126/120passed/6failed、新probe3blocked/guardnot_run和首报告初始化纠错；独立static/首证据已审、最终probe证据独立未审，生产桥接和资金未接。'},{path:'docs/protocol-freeze/native-task-journal-candidate.md',focus:'固定C journal/CAS契约、opaque公开payload、APP目录和严格宿主修订绑定义务；CRC不是认证或反回滚。'});
c.resume.requiredReads.find(r=>r.path==='docs/protocol-freeze/manifest.json').focus='candidate0.42/318draft/old306保持/41pending/readyfalse；日志整套nativefailed/3hardlinkguardnot_run，生产资金/专业未通过。';c.updatedAt=m.updatedAt;
save('docs/protocol-freeze/manifest.json',m,'w');save('docs/progress/current.json',c,'w');
save(dir+'/registration.json',{at:m.updatedAt,previousCandidate:'0.41.0',candidate:'0.42.0',previousArtifacts:306,artifacts:318,newPaths:paths,old306ObjectsAndLFHashesPreserved:true,softwareVersion:json('package.json').version,milestoneCompleted:false,professionalApproval:false,fullNativeSuitePassed:false,finalIndependentProbeReview:'not_run'});
const map='docs/module-map.md';fs.appendFileSync(map,'\n\n## 2026-10-13 Android 原生任务日志前置\n\n`native/wallet-task-journal/` 实现固定ID的完整文件/CAS、独立flock、UID/mode/单链接检查以及文件和目录同步；`tests/native/task-journal/`、`tests/vectors/wallet/task-journal-v0.1.json` 为独立公开消费者。Android双ABI编译；实际x86 shellUID全套126中120通过、6硬链接样本相关失败，新probe三EACCES/真实guard not_run。并发和ACK后kill重开仅为分项；APP/noBackup/JNI、严格任务记录/修订桥接、最终probe独立证据审查及资金未完成。见 `docs/progress/evidence/native-task-journal-2026-10-13.md`。\n');
const log='docs/progress/SESSION_LOG.md',id='F8-NATIVE-TASK-JOURNAL-20261013';assert(!read(log).toString('utf8').includes('· '+id+' ·'));
fs.appendFileSync(log,[
 '', '## 2026-10-13 实施 / 2026-10-14 接续收尾 · F8-NATIVE-TASK-JOURNAL-20261013 · M0.04','',
 '- 范围：集中F8已签任务恢复的Android原生文件/CAS前置；用户暂不设置安全锁、Windows取消和nodeowner边界保持。起始HEAD b700eac9ef5d79be8cd49340fe6ef2711cebe108/其他dirty保留，原handoff check0/503源/a6bb2aad85a8646488a4176b1855b08c8eb0a4b16d96fa15fdb7fc2c42f91a74。中断后接续status/check实际exit1（缺会话日志/运行资源），未伪称已通过；本次补齐记录后sync/check。',
 '- 实现：native/wallet-task-journal四文件与集中契约，固定非零ID/opaque非秘密payload、严格UID0700/0600/regular/nlink1、完整header/CRC、独立非阻塞flock、CAS修订与pending/filefsync/rename/dirfsync/全部成功durable。CRC不认证/防回滚，宿主严格记录、修订绑定、APPUID/noBackup/JNI及JSON不在本批；EXT2/3/4共magic依据安装NDK澄清，旧README保存。',
 '- 独立资料：Python一次generate+selfverify16whole-file事实4正12拒/5literal，exit0；fixture只转录。consumer完整原126源码/原资料保持，未为失败删测试。scopeformat无语义改变，source-review/probe-source-review另一作者静态通过/professionalfalse。',
 '- 原生实际：19cmd中18exit0，x86 native运行exit1/126case120passed6failed，36wholefailurezero与16独立事实；真实twofork/BUSY竞争和ACK后SIGKILL/rootFD重开分项过。ARM仅build/readelf16KB，未运行。首6失败为三hardlink创建失败与absent-path OK不符；原errno未知，不能认定真hardlink被接受。首helper失败早退的x86 actualRun初始化not_run历史保留，raw/独立首证据确认为executed_failed。',
 '- 只新增hardlink probe两个文件，复用原x86.a/no core重编/原126和120不重跑；9cmd中runexit2/resultblocked，PID8806 UID2000 magic0xef53，own0700root/600nlink1source，三linkat即时errno13EACCES且目标ENOENT，三guardnot_run/0passed0failed。不能反填原errno或证明SELinux具体原因，不提权/改权限/造nlink。首after被动观测及新probe前后钱包前台不变，无新APP/用户API数据或PIN操作。',
 '- 审查：独立首关联已完成source/ELFs/38raw/16wholeheader，存first-association.json；工具/依赖哈希仅review-time。原reviewer不在当前代理列表、最终probe独立证据审查未交付，保持not_run；continuation-association只协调者文件核对，不冒充独立专业批准。',
 '- 登记新12draft/0.42/318，old306对象/LF保持，41pending/readyfalse/M0.04in_progress/software0.0.1；B-NATIVE-TASK-JOURNAL-HARDLINK保留真实APP或可构造环境验证及审查条件。无完整里程碑commit/tag/push/发布，不把新native模块/聊天/开发回执当完整链钱包。证据native-task-journal-2026-10-13.md/目录，原失败/新blocked及helper双流保持。',
 '- 恢复：读本批契约/证据，接原生严格DeliveryRecord/revision桥接和APP noBackup目录；继续创建导入/逐笔签名、可信账户模拟及真实节点回执前置，安全锁用户暂缓不催PIN。IO故障/掉电/全切点/反回滚/foreignUID/iOS/professional均未过。旧67delivery、codec/crypto/store不重跑。公开shell测试目录和.build输出保留，无运行helper；收尾format/freezecheck/ready预期拒绝/git观察/handoff sync-check归档。',''
].join('\n'));
console.log(JSON.stringify({result:'closed_partial_candidate',candidate:m.candidateVersion,artifacts:318,nativeSuite:'failed',hardlinkGuards:'not_run',finalIndependentProbeReview:'not_run'}));
