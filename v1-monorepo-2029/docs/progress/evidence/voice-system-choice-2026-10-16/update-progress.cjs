const fs = require('node:fs');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const save = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const file = 'docs/progress/current.json';
const c = read(file);
const voiceDir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const nativeDir = 'docs/progress/evidence/native-recovery-full-2026-10-16';
if (c.session.lastLogEntry !== 'NODE-ANCHOR-FAULT-INTEGRATION-20261016') throw Error('progress concurrently changed');
save(`${voiceDir}/current-before.json`, c);
const added = [
  { id: 'E-NATIVE-RECOVERY-FULL-20261016', path: `${nativeDir}/closure.json`, result: 'passed',
    scope: '隔离完整C恢复前置；官方19074行/95370归一化对照、固定101/24官方熵种子地址、取消/容量/实际KDF后及地址后期限清零；双ABI编译。WSL静态非Android/AppUID/真实秘密；独立专业未验。' },
  { id: 'E-NATIVE-RECOVERY-FULL-HOST-20261016', path: `${nativeDir}/handoff.json`, result: 'not_run',
    scope: '真实CSPRNG/秘密生命周期宿主、JNI/noBackup/AEAD认证身份、真实设备恢复及认证创建导入/本笔签名与资金未完成；产品入口未开放。' },
  { id: 'E-NODE-RESOURCE-FAULT-REVIEW-20261016', path: 'docs/progress/evidence/node-recovery-review-2026-10-16/resource-review.json', result: 'passed',
    scope: '49份精确归档有限跨作者续审；v1/v2分类、先停止再一次锁存、constructor/intent/clean后DB.Close错误顺序；生产者15命令25主115含子/24kill/44拒绝原raw核对，不重跑。后继enrollment及完整F7/专业未批准。' },
  { id: 'E-NODE-RESOURCE-FAULT-CI-20261016', path: 'docs/progress/evidence/node-recovery-review-2026-10-16/ci-resource-race-plan.json', result: 'not_run',
    scope: '独立resource参考及3参数实际进程consumer按生产者范围接线，仅语法/plan；真实wrapper/race/remote CI未运行。' },
  { id: 'E-VOICE-SYSTEM-CHOICE-20261016', path: `${voiceDir}/closure.json`, result: 'passed',
    scope: '最新直接用户选择系统识别/key仅聊天；恢复旧native模块并补有限ID/最终前台检查/去历史长度拒收，服务页只检查系统；类型/静态/ARM64 offline/签名和JS资源对应通过，23其他Agent源保持。' },
  { id: 'E-VOICE-SYSTEM-DEVICE-20261016', path: `${voiceDir}/handoff.json`, result: 'not_run',
    scope: '实际11785d69 ADB offline；新3da16362未安装，键盘页面/底栏提供商最终交互和系统识别正路径未验。旧590f8195/UID10209配置数据保持，无录音/API/凭据/PIN操作。' },
];
for (const e of added) {
  if (c.evidence.some((x) => x.id === e.id)) throw Error('duplicate evidence');
  c.evidence.push(e);
}
const wp = c.workPackages.find((x) => x.id === 'M0.04');
wp.evidence.push(...added.map((x) => x.id));
wp.note += ' 2026-10-16完整native BIP39/NFKD15/PBKDF2→exact BIP32公开前置分项通过，真实秘密宿主/认证创建导入和资金仍未完成；node resource49有限续审/CI仅plan，enrollment后继未审。用户最新直接回复语音仅系统、key仅聊天，已恢复入口并保存3da16362新包，设备offline未安装。candidate0.61/493draft，软件0.0.1，无完成里程碑。';
c.summary.implemented.push(
  '原生完整恢复算法前置：熵/英文BIP39/原口令pure NFKD15/PBKDF2→旧精确BIP32；95370官方对照、101固定/24官方锚与真实后置期限清零、两ABI编译分项通过；无真实秘密/JNI/认证创建导入或资金。',
  '2026-10-16最新直接选择：key仅聊天，语音仅系统识别。API语音历史决定被替代；系统服务状态页/按住到草稿与3da16362 ARM64包及源码对应已保存，手机offline未装，现有配置数据保持。'
);
c.session.activeWorkPackage = 'M0.04';
c.session.lastLogEntry = 'NATIVE-FULL-SYSTEM-VOICE-CLOSE-20261016';
c.session.runtimeResources = '实体11785d69本批前后ADB均offline，无手机操作/后台子进程；系统识别新包3da16362已本地保存未安装，旧590f8195/UID10209配置数据保持。native公开WSL /tmp/superfast-recovery-full-rPravk消费者已退出；无真实秘密/PIN/Windows工具链操作。';
c.resume.step = 'native完整BIP39/pure NFKD15/PBKDF2→旧exact BIP32公开前置已过，下一补CSPRNG/秘密lifetime宿主、可信JNI/noBackup及AEAD身份核对，认证创建导入与逐笔签名仍未开放。最新用户直接选择语音仅系统、key仅聊天，3da16362新包待实体恢复；键盘/底栏/供应商最终真机未验。resource49已有限审阅，后继enrollment-resume ready_for_review尚未批准。';
c.resume.firstActions = [
  '先读voice-system-choice-2026-10-16.md/closure/handoff；2026-10-16本对话最新直接回复优先，语音仅系统/key仅聊天，勿恢复API语音或使用聊天凭据转写。3da16362构建/签名/JS对应已过不重复；ADB先核，离线不安装、不再重复询问USB。',
  '读native-recovery-full-2026-10-16.md/closure/handoff；95370/101/24与后置期限/容量/双ABI已过不重复，不把WSL静态当Android/AppUID。下一复用现有payload/store/provider，补真实熵和原生秘密宿主/JNI/noBackup/AEAD认证身份；真实创建导入和资金仍受完整冻结及安全前置约束。',
  '读node-recovery-review-2026-10-16/resource-review.json及ci-resource-race-plan.json；49精确源有限审阅、根CI只语法/plan，真实wrapper/race/remote未跑。后继enrollment-resume由节点owner交付ready_for_review，先精确归档/审阅再接线，不拿49旧源批准新实现。',
  ...c.resume.firstActions.filter((x) => !/native-recovery-provider-2026-10-15|agent-api-voice-2026-10-15|node-recovery-review-2026-10-15/.test(x)),
];
c.resume.requiredReads.unshift(
  { path: 'docs/progress/evidence/voice-system-choice-2026-10-16.md', focus: '最新直接系统识别决定、3da包未安装、数据不改、最终UI和服务待真机' },
  { path: 'docs/progress/evidence/native-recovery-full-2026-10-16.md', focus: '准确源和公开执行/容量修订/两ABI；秘密宿主、原生认证创建导入与资金仍缺' },
);
for (const r of c.resume.requiredReads) {
  if (r.path === 'docs/progress/evidence/agent-api-voice-2026-10-15.md')
    r.focus = '历史Agent/任务/记忆/搜索证据；API语音决定现已由2026-10-16直接系统识别回复替代，勿按旧摘要恢复';
}
const device = c.blockers.find((x) => x.id === 'B-AGENT-API-DEVICE');
device.detail = '历史ID保留：2026-10-16直接用户选择系统识别/key仅聊天，API语音不再作为当前验收目标。实体11785d69 ADB offline，3da16362新包未安装；最终键盘/底栏/供应商、实际系统语音正路径、所选模型搜索及AppUID持久化重启仍未验。旧590f8195配置和UID10209数据保持。';
device.evidence.push('E-VOICE-SYSTEM-DEVICE-20261016');
c.collaboration.coordinatorBatch = { id: c.session.lastLogEntry,
  status: 'native_full_public_prerequisite_and_system_voice_apk_saved_host_device_pending',
  evidence: `${voiceDir}/closure.json`, nativeEvidence: `${nativeDir}/closure.json`,
  milestoneCompleted: false, productFundingEnabled: false };
const node = c.collaboration.nodeInfrastructureObservation;
node.reviewedBatches = [...new Set([...node.reviewedBatches, 'NODE-INFRA-REPLAY-ENABLED-ANCHOR-20261015',
  'NODE-INFRA-TERMINAL-FAULT-LATCH-20261016', 'NODE-INFRA-RESOURCE-FAULT-LATCH-20261016'])];
node.review = 'docs/progress/evidence/node-recovery-review-2026-10-16/resource-review.json';
node.currentOwnerBatch = 'NODE-INFRA-ENROLLMENT-RESUME-20261016';
node.currentOwnerStage = 'ready_for_review';
node.newOwnerCodeApproved = false;
node.ciExecution = 'not_run';
c.updatedAt = new Date().toISOString();
save(file, c);
fs.appendFileSync('docs/progress/SESSION_LOG.md', `
## 2026-10-16 · NATIVE-RECOVERY-FULL-20261016 · M0.04

- 实际C管线复用payload/wordlist/旧provider，接通entropy及英文BIP39 checksum、原口令pure NFKD Unicode15、PBKDF2-HMAC-SHA512和exact BIP32；固定utf8proc2.8.0及Unicode15官方资料，非平台Normalizer，CGJ不插入/删除。全部owned暂存和失败输出清理，KDF单次不支持内部抢占，不承诺瞬时取消或全流程恒定时间。
- WSL Linux内核NDK static公开消费者：19074官方行/95370对照、固定101（66有效35拒绝）/24官方熵种子地址及取消清理通过；新consumer实际在KDF及完整地址输出后过期拒绝清零，超大分解拒绝。572653断言/9605141期限轮询不是同等业务案例。容量审查后生产normalizer改变才重跑适用新suite；旧72/Go/Python恢复/AEAD/store不重复。初expected=null失败与容量修订前源保留。
- Android API24双ABI编译、两正常库无nr_test_/nrf_test_通过；Linux静态执行非Android/AppUID，ARM64只编译。下载helper语法/CI YAML通过，实际helper/remote CI未运行。独立工程/专业/侧信道、CSPRNG/秘密生命周期/JNI/noBackup/AEAD身份、认证创建导入/本笔签名/资金未验收，产品入口未开放。
- resource-fault49精确归档续审：v1/v2、一次尝试/停止顺序、constructor/intent/clean后DB.Close、原producer15命令25主115含子/24kill/44拒绝核对不重跑，文档1项漂移单列。根CI新增matching资源参考/进程与范围，语法plan通过，真实wrapper/race/remote未跑；后继enrollment-resume ready_for_review尚未审。
- candidate0.60/493draft，6旧显式修订+7新，480其他旧对象不变；后续系统语音修订另记。closure准确13源/8复用/10二进制。软件0.0.1、完整冻结/安全/资金门槛不提升，无完成里程碑/提交/tag/推送。

## 2026-10-16 · NATIVE-FULL-SYSTEM-VOICE-CLOSE-20261016 · M0.04

- 用户最新直接回复“只用于聊天，语音仍仅用系统识别”，覆盖此前转交API语音决定；根/钱包AGENTS及候选、当前恢复点同步，历史不抹去。恢复既有SpeechRecognizer，补finite ID/最终前台检查并去历史8000字拒收；语音页仅实际service检查/可展开帮助，无API设置入口或聊天凭据复用，原配置/加密域和历史helpers保留。
- 受影响类型/静态/格式、ARM64 offline包、模板签名/Hermes/JS资源对应通过，新3da16362209fca055fc9ad5bcd82376ba88c8f358560a6d5e45f545f9698bd9e已保存未装。编译module静态反汇编只有system recognizer无API/recorder依赖；23其他Agent源核对保持。首次关联检查发现另批rootCI版本差异，改为引用native完整批次的明确修订，不混作本批未改源；不是业务失败。
- 实体11785d69开始/收尾均ADB offline，无安装/录音/API请求/凭据读取或改写、清数据/PIN/认证更改。旧590f8195/UID10209数据保持。最终键盘/页面/底栏/供应商交互、系统识别正路径和真实Agent/重启/iOS、独立专业仍not_run；旧controller9/native95k/Agent12及旧同源套件不重复。
- candidate0.61/493draft，4项0.1→0.2修订、489其他对象保持；软件/HEAD及其他开发者dirty保留，节点enrollment未批准。后续先核ADB与真实服务，再常规同UID更新验证；主线补原生熵/秘密host/JNI/noBackup/AEAD身份及受保护创建导入必要前置。收尾源码所有权审计后handoff:sync/check，快照不是节点新源码批准。
`);
console.log(JSON.stringify({ evidenceAdded: added.length, active: c.session.activeWorkPackage, last: c.session.lastLogEntry }));
