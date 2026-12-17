const fs = require('node:fs');
const dir = 'docs/progress/evidence/voice-system-choice-2026-10-16';
const file = 'docs/progress/current.json';
const c = JSON.parse(fs.readFileSync(file, 'utf8'));
if (c.session.lastLogEntry !== 'NATIVE-FULL-SYSTEM-VOICE-CLOSE-20261016') throw Error('progress drift');
const entries = [
  { id: 'E-VOICE-PROVENANCE-CORRECTION-20261016', path: `${dir}/provenance-correction.json`, result: 'passed',
    scope: 'read_thread原人类ID/question与原始rollout到达时间核对：system旧回复10/15 20:00:55.428，较新API直接消息21:25:50.020；10/16处理轮无新human。旧答案误当新授权已纠正，非新增人类授权。' },
  { id: 'E-VOICE-API-SOURCE-RESTORED-20261016', path: `${dir}/provenance-correction-restoration.json`, result: 'passed',
    scope: '3份API语音TS/Kotlin源码精确恢复，匹配旧5db批次原SHA；API包hash核对保持，复用其既有适用验证，不重跑同版检查或打包。旧3da系统包/源码/错误历史保留，设备/真实API仍未验。' },
];
for (const e of entries) {
  if (c.evidence.some((x) => x.id === e.id)) throw Error('duplicate evidence');
  c.evidence.push(e);
}
const mistaken = c.evidence.find((e) => e.id === 'E-VOICE-SYSTEM-CHOICE-20261016');
mistaken.result = 'failed';
mistaken.scope = '历史代码/包构建分项通过，但“10/16最新直接用户决定”来源前提误判，不能作已授权方向验收。原证据保留，原人类ID/时间纠错及API恢复见E-VOICE-PROVENANCE-CORRECTION-20261016/E-VOICE-API-SOURCE-RESTORED-20261016。';
const pendingSystem = c.evidence.find((e) => e.id === 'E-VOICE-SYSTEM-DEVICE-20261016');
pendingSystem.scope = '历史3da系统包未安装的记录保留，不作为当前验收包；实际11785d69最近核实offline。当前恢复5db API包，真实麦克风/API/最终UI和AppUID均未验，无设备/配置操作。';
const wp = c.workPackages.find((x) => x.id === 'M0.04');
wp.evidence.push(...entries.map((e) => e.id));
wp.note += ' 2026-10-16来源纠正：同question旧10/15回复被误认新授权，真实后继API消息更晚；已还原3份精确API源/5db包方向并保留3da历史，不重复构建。candidate0.61.1/493draft，4项patch/489不动；资金/完整冻结/专业与设备仍未完成。';
c.summary.implemented = c.summary.implemented.filter((x) => !x.startsWith('2026-10-16最新直接选择：key仅聊天'));
c.summary.implemented.push('2026-10-16语音来源纠正：系统回复是10/15旧question答案，较新直接人类消息要求API；已按原始ID/到达时间恢复3份精确API源和既有5db包方向，旧3da及误判记录保留，无重复打包/设备/凭据操作。');
c.session.lastLogEntry = 'VOICE-PROVENANCE-CORRECTION-20261016';
c.session.runtimeResources = '最近实体11785d69 ADB offline，无本批设备操作。当前API语音源码精确恢复5db25b4f既有包方向，包未装；旧3da系统包/590已装及UID10209配置数据均保持。native full公开消费者已退出，无秘密/PIN/工具链/新后台进程。';
c.resume.step = '语音来源核对完成：旧question系统回复10/15 20:00:55早于直接API要求21:25:50，10/16无新human，已纠正误判并恢复3份原API源/5db包方向，无重复打包。native完整恢复公开分项已过，下一补CSPRNG/秘密lifetime/JNI/noBackup/AEAD身份与认证创建导入；设备offline/真实服务/资金和节点enrollment后继仍未验。';
c.resume.firstActions[0] = '先读voice-system-choice-2026-10-16/provenance-correction.json及restoration.json；不要把旧question call_84c7b62...回复当10/16新授权。当前按较新原人类01a13fbd...要求API语音，复用精确5db已验证源/包，无重打包；3da只保留历史。先核ADB再设备操作，不读取凭据/清数据/重复询问USB。';
c.resume.requiredReads.unshift({ path: `${dir}/provenance-correction.json`, focus: '原始人类/内部message ID、question ID及真实到达时间、处理轮无新human；系统选择误判已纠正，较新API方向恢复' });
for (const r of c.resume.requiredReads) {
  if (r.path === 'docs/progress/evidence/voice-system-choice-2026-10-16.md') r.focus = '系统候选历史误判记录已追加顶部纠错；3da不安装，当前按provenance恢复API源/5db包';
  if (r.path === 'docs/progress/evidence/agent-api-voice-2026-10-15.md') r.focus = '当前恢复的准确API语音/Agent源及5db包有限验证，真实设备/API/工具/AppUID/专业仍未验；旧系统回复更早不覆盖其授权';
}
const device = c.blockers.find((b) => b.id === 'B-AGENT-API-DEVICE');
device.detail = '实体11785d69最近ADB offline，5db API包未安装，真实麦克风/API转写/所选模型搜索/AppUID持久化及最终键盘底栏未验。来源核对已纠正：system-only旧question答复早于较新直接API决定，3da系统包仅保留历史。无本批设备/凭据/PIN操作，旧590及UID10209数据保持。';
device.evidence.push('E-VOICE-PROVENANCE-CORRECTION-20261016');
c.collaboration.coordinatorBatch = { id: c.session.lastLogEntry, status: 'provenance_verified_old_reply_misclassification_corrected_api_sources_restored',
  evidence: `${dir}/provenance-correction.json`, sourceRestoration: `${dir}/provenance-correction-restoration.json`,
  nativeEvidence: 'docs/progress/evidence/native-recovery-full-2026-10-16/closure.json',
  milestoneCompleted: false, productFundingEnabled: false };
c.updatedAt = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(c, null, 2) + '\n');
fs.appendFileSync('docs/progress/SESSION_LOG.md', `
## 2026-10-16 · VOICE-PROVENANCE-CORRECTION-20261016 · M0.04

- 按MANAGER-VOICE-PROVENANCE-008只定位授权事实。read_thread与两份精确本对话/节点rollout选定用户事件核对：旧system答复人类ID01a13f6f-d284-7923-bb35-895e4fcc6bae、question call_84c7b62df48e4dc0817ff7a6c0636984，实际2026-10-15T12:00:55.428Z（北京20:00:55.428）。较新API直接人类ID01a13fbd-8f44-7173-a9f3-24df32e4d001，实际13:25:50.020Z（北京21:25:50.020）。内部raw msg ID与UI人类ID分开保存；无全rollout/凭据复制。
- 10/16先前处理轮01a14229-010a-7bb2-b06a-d69178d60d12由send_message_to_thread触发，read_thread无human，存在context compaction。我把恢复上下文中的旧异步答案误当新授权，已明确承认纠正；不是10/16新的人类决定，不要求用户重复确认。原user-decision/closure/日志/3da包及源码快照保留，current把错误来源选择标failed，先前构建分项不抹除。
- 恢复3份精确API语音Kotlin/TS源码，逐一匹配原5db批次raw SHA，沿用现有权限/取消/后台/超时/录音松开API到可编辑草稿和秘密保护。AGENTS/候选/当前恢复点追加来源纠错，原system误判段明确历史。5db包SHA保持，3da保存但不安装；不重跑同版类型/原生/业务测试、不重复打包、不操作手机/配置/凭据/PIN。
- candidate0.61.1/493draft，4项0.2.1显式patch，489其他对象保持；软件0.0.1、HEAD/其他owner代码、native full通过及资金/完整冻结/专业未完成范围不动。provenance-correction/restoration机器证据在原voice目录；收尾审计后sync/check另存纠错closing，不覆盖旧观察点。
`);
fs.writeFileSync(`${dir}/provenance-correction-handoff.json`, JSON.stringify({
  batch: c.session.lastLogEntry, status: 'verified_later_api_restored', provenance: `${dir}/provenance-correction.json`,
  restoration: `${dir}/provenance-correction-restoration.json`, currentDirection: 'hold to record, release API transcription to editable unsent draft',
  exactPriorApk: '.build/agent-api-voice-2026-10-15/wallet-agent-api-voice.apk',
  newPackageBuilt: false, deviceOperations: false, milestoneCompleted: false,
  next: ['native recovery CSPRNG/secret host/JNI/noBackup/AEAD identity prerequisites', 'node enrollment successor exact source review remains separate', 'ADB must be verified before any physical work'],
}, null, 2) + '\n');
console.log(JSON.stringify({ evidenceAdded: entries.length, correctedChoice: mistaken.result, active: c.session.activeWorkPackage }));
