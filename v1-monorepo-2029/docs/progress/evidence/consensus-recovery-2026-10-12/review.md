# F1 Recovery 独立工程审查

日期：2026-10-12（Asia/Shanghai）。审查者：Codex 独立 AI 工程检查代理 `/root/windows_toolchain_review`。本记录只审查有限恢复模型与候选的对应关系，不是具名专业共识、密码学或真实存储审查批准。

## 当前观察与权限

已读根 AGENTS、AI_HANDOFF、生成 NEXT_TASK，运行 `npm run handoff:status` 和 `npm run handoff:check`，真实 exit 0；交接检查观察到 226 个源码文件无漂移，摘要为 `1aa6e6c8df42fd681e7c5d98cc7687480a6149ddbb8883effcafa12ec501fe96`。这只证明当时交接一致，不能提升业务或安全状态。

审查输入为候选 v0.1.1 第 4/5/7/8 节和模型规格 v0.1.1 的 I02/I03/I06/I08/I10、T07/T09/T15 及错误变体任务。当前规范仍 draft，完整 F1–F8、Recovery/Pacemaker/Handoff、真实宿主与专业审查尚未闭合。Windows 工作继续取消。

本代理只拥有此 `review.md`。不修改模型、候选、manifest、package、current、日志或旧证据，不重复旧通过模型，不运行 Windows 构建、手机操作或真实节点/账本。

## 独立恢复验收条件

| 要求 | 必须观察的事件/状态 | 不可放宽的边界 |
| --- | --- | --- |
| 写入开始不等于已耐久 | BeginWrite 与 DurableACK 独立；未 ACK 写入和 volatile cache 可在 Crash 丢失 | 在 ACK 前没有获准签名；内存队列接受不作为耐久证据 |
| 锁/意图与退出承诺原子 | 第二票 lock + unique intent 同一耐久事务；EXIT target + intent 同一事务 | 分开 ACK 不能制造“意图已持久但锁未持久”或丢失退出承诺 |
| 签名前置在输出时仍成立 | 真正 Sign 重新核验上下文、entry、view/floor/EXIT、phase journal、Safe1 或 COMMIT 锁/QC | 先前验证/写意图不能授权退出后新签或锁变更后不安全签名 |
| 签名/发送外部历史保留 | 产生签名立即进入独立 global history；发送也保留外部观察历史 | Crash 只能失去本地未耐久缓存，不能撤回已输出签名或网络包 |
| 恢复先验证，再投票 | RECOVERING/SYNCING；可信历史/规则/集合、ledger root/appliedHead、journal/lock/EXIT、entry、独占、完整块验证 | Restart 不能直接置 Ready；EXIT target 不代表具有目标 view 的 TC 入口 |
| COMMIT 不强制自己的 PREPARE | 成员可以没发第一票，但已验证正确 QC1/完整块，匹配锁和 COMMIT 意图已 ACK | 不能通过虚构自己第一票简化恢复；第二票仍绑定正确逻辑 qc1ID |
| 原字节重发与新签分开 | Resend 使用本地已产生且保留的同一签名字节/耐久 outbox；新 Sign 是独立事件 | 不通过 checker 的 global 历史取回节点已丢的签名，也不把旧 journal 触发的新旧 view 签名改名为 Resend |
| 最终提交可恢复、幂等 | 合法完整 FinalProof、durable commitIntent、完整原子应用/完成标志、durable appliedHead、Publish 分开 | 应用同块不能再次记账；未完整 ACK 前公开高度/资金结果仍在旧已应用状态 |
| 已知回滚/克隆疑点停签 | 恢复检查取得本地可用疑点后 HALTED/只读，保留历史 | 单个管理员/远端 QC 不能补回丢失 journal 或改变链上分母 |
| 隐匿假设破坏如实展示 | 单独配置无已知检测输入的旧备份/第二签名宿主，外部 checker 检查同 key 全局签名历史 | 不能用全局全知检查者给节点凭空报警，再把未知 rollback/clone 写成已检测通过 |

这里的“真实签名”是有限模型中的实际 Sign 事件，不是生产 BLS 或钱包密钥。原子 ACK 可以作为明确抽象前提，但不代表已证明真实 fsync、WAL、跨文件或系统安全存储。

## 必须覆盖的崩溃切点与负向行为

至少逐条保存以下切点的可重放 witness，而不是只记录“Crash 动作有执行”：

1. 验证后、BeginIntent 前；BeginIntent 后 ACK 前；ACK 后 Sign 前。
2. Sign 后本地 outbox 保存前；BeginOutbox 后 ACK 前；outbox ACK 后 Send 前；Send 后。
3. 验证 QC1 后、lock + COMMIT intent 的 Begin/ACK/Sign 间隙，含无自身 PREPARE 的 COMMIT。
4. EXIT Begin/ACK/Sign/Send 间隙，TC/进入 view 的 floor 保存与当前 view 更新前后；恢复后禁止新旧票，同字节 Resend 另行验证。
5. FinalProof/commitIntent Begin 与 ACK 间隙，Apply 开始/完成 ACK 前，完整应用后 Publish 前以及 Publish 后；多次 crash/replay 不重复记账。
6. 恢复规则、entry、历史、独占、journal/锁和 applied root 校验前后；未满足的任一条件都不得签票。
7. 已知旧备份/克隆与未暴露的假设破坏分别运行。后者若产生冲突，是安全假设失效的证据，不是正常配置承诺通过。

匹配断言应直接检查动作前的 durable 事实、跨 Crash 保留的全局输出和发布历史，不调用被变更的 admission/guard 函数作为自己的真值。需要独立可达反例：ACK 前签、第二票 lock 未 ACK、恢复缺门禁、EXIT 后新签旧票、Crash 清全局签名或 rollback 导致同 key 冲突、应用未完成先发布、同块重复应用。每条反例都要包含真实启用动作、失败位置和前后状态；用 assert 构造非法状态而不经过转换不能冒充可达反例。

## 有限抽象审查方案

状态键须保留 durable/pending/volatile 的区分、原子事务种类与内容、每 phase/view 意图和原签名字节、局部 mode/entry/floor/EXIT/lock、所有全局签名/发送/发布输出、commitIntent/ledger complete/appliedHead/应用次数。Crash 不能将它们全部清空为同一个初始状态。

重复发送同一字节可抽象为 stuttering，前提是已经保留所有不同命题/字节的全局输出。循环 crash/restart 若有次数上限，须明确为模型边界；若没有上限而使用状态去重，须解释为何状态等价保留了未来签票/提交行为。局部一个签名宿主的恢复检查不能替代多人加权安全或跨高度集合交接。

工具必须记录版本、完整命令、各配置、LF 源摘要、状态/边/深度、耗时、预算、非空事件和未覆盖。预算中断或深度前沿不得标完整通过；预置合法证书/历史必须明确是输入抽象，不宣称它已经验证加权广播、执行、网络或字节编码。

## 恢复契约交叉核对

已只读审查 `docs/protocol-freeze/recovery-contract.md` draft 0.1。R03 明确未 ack 写可恢复为旧映像或完整新映像，已经 ack 的安全前缀不能回退；R07 把产生签名与保存 outbox 分开；R12 将已知可观察回滚/clone 与隐蔽假设破坏分开，符合候选要求且未宣称真实磁盘或 fencing 已验证。独立建议将 R09 的“完整旧 QC2”统一为完整 FinalProof（匹配 QC1/QC2、完整块及父上下文），owner 已采纳，并明确单独 QC2 不授权提交。契约的动作映射仍为待模型核对，未来宿主验收保留 `not_run`。

已向模型 owner 提交补充审查要求：一个 pending safety write 的旧整份映像不能在后来的 lock/EXIT 更新之后 ack 并覆盖已确认前缀；模型必须串行或显式核验请求/版本。Crash 后旧实例的迟 ack/签名回调必须失效；若实例代际/真实回调未抽象，报告应保留未覆盖。同 key 克隆宿主必须共享签名唯一性维度，不能用 hostId 区分为合法身份。CLI/unit 测试的递归临时目录清理须先核验 resolved 绝对路径、固定临时根和本任务前缀。

## 实际源码与运行结果

已读初版 `core.mjs`、`checker.mjs`、`scenarios.mjs`、`configs.json`、README，以及后来落盘的 CLI 与 unit。初读未发现正常转换提前签名、Crash 撤销全局已签/已发历史或检查者把全局信息反馈给节点的路径。`stateKey` 序列化完整状态，含 physical disk、local caller snapshot、pending/flushed、required ack obligations、cache、signed/sent、effects/published、hazard 和次数边界；没有用删除风险历史降低状态空间。一个 pending safety write 串行化正常写与签名；模型不抽象真实异步回调/实例代际。

初读发现并要求 owner 修补两个报告边界问题：非 explore 模式场景实际固定 `maxCrashes=2`/views 0..1，却以 requested options/default crashes 1 写 configurations/semanticBounds；`prepare` slice 的参数允许 view 1，而 README/report 无条件排除 view 1。最终 CLI 已从实际场景配置汇总 configurations/semanticBounds，并另列 requestedOptions/applicability；prepare 要求 maxView 0。根代理另发现检查者未留存已 ack 最终/应用承诺以及已 flush 应用效果的完整映像关系。最终检查者已经补 R08：逐字段保留 final/intent/state/receipt/complete/applied，effects > 0 要有 disk.complete；这些仅供外部观察，不给节点检测隐藏回滚的能力。

稳定源码后的独立 `node --test tests/models/consensus/recovery/model.test.mjs` 实际 exit 0，28/28、无跳过/失败，耗时 1725.6809 ms。其中手工修改错误 context 的 unit 是局部拒绝测试，不能当正常转换可达反例。unit/CLI 没有临时目录递归删除；子 CLI 调用有 10 秒超时，没有本批自有常驻进程。

### 独立直接事实断言

以下 PowerShell 命令在仓库根 `F:\workSpace2029\superfast` 实际 exit 0，Node `v24.16.0`；A/B 合计 10 个场景族通过。不导入 checker 或 scenarios，仅从公共 actions/transition 读取直接状态事实，再由 `node:assert` 独立判断。输入 core LF SHA256 为 `b65aa3670528b5e9f92ab0fc3833ab3b5847245e6feacfc81872e3db8c6d74d2`（owner 随后格式整理可能改变摘要；正式来源核对另列）。这不是全调度探索或独立模型实现。

```powershell
@'
import assert from 'node:assert/strict';
import { actions, initialState, makeConfig, signatureBytes, transition } from './tests/models/consensus/recovery/core.mjs';
let checks = 0;
for (const world of ['A', 'B']) {
  const cfg = makeConfig({world,maxCrashes:2}); const b = world === 'A' ? 1 : 2;
  let s = initialState();
  const step = m => { const a = actions(s,cfg).find(x => Object.entries(m).every(([k,v]) => x[k] === v)); assert.ok(a, JSON.stringify(m)); s=transition(s,a,cfg); return a; };
  const noSign = () => assert.equal(actions(s,cfg).some(a=>a.type==='Sign'),false);
  const boot = () => { step({type:'VerifyHistory'}); noSign(); step({type:'Enable'}); };
  const restart = () => { step({type:'Crash'}); step({type:'Restart'}); noSign(); boot(); };
  const write = m => { step({type:'BeginWrite',...m}); step({type:'FlushCommit'}); step({type:'ReceiveAck'}); };
  noSign(); boot();
  step({type:'BeginWrite',kind:'intent',phase:'PREPARE',view:0,block:b,justify:-1});
  assert.equal(s.disk.journal[0],0); noSign();
  step({type:'FlushCommit'}); assert.equal(s.disk.journal[0],b); assert.equal(s.local.journal[0],0); noSign();
  restart(); assert.equal(s.disk.journal[0],b); const prepAtom=b-1;
  step({type:'Sign',atom:prepAtom}); const oldSigned=s.signed;
  restart(); assert.equal(s.signed,oldSigned); assert.equal(s.cache,0); assert.equal(s.disk.outbox,0);
  assert.equal(actions(s,cfg).some(a=>a.type==='Send'),false);
  assert.equal(actions(s,cfg).some(a=>a.type==='BeginWrite'&&a.phase==='PREPARE'),false);
  write({kind:'exit',target:1}); assert.equal(s.disk.entry,0); assert.equal(s.disk.exit,1);
  assert.equal(actions(s,cfg).some(a=>a.type==='Sign'&&a.atom<8),false); checks++;

  s=initialState(); boot();
  step({type:'BeginWrite',kind:'intent',phase:'COMMIT',view:0,block:b}); step({type:'FlushCommit'});
  assert.equal(s.disk.journal[0],0); assert.equal(s.disk.journal[1],b); assert.equal(s.disk.lock,b); noSign();
  step({type:'ReceiveAck'}); const commitAtom=2+b-1;
  step({type:'Sign',atom:commitAtom}); step({type:'BeginWrite',kind:'outbox',atom:commitAtom}); step({type:'FlushCommit'});
  restart(); assert.equal(s.cache,0); assert.ok(s.disk.outbox&(1<<commitAtom));
  write({kind:'exit',target:1}); assert.equal(actions(s,cfg).some(a=>a.type==='Sign'&&a.atom===commitAtom),false);
  const beforeSend=s.signed; const send=step({type:'Send',atom:commitAtom});
  assert.equal(send.bytes,signatureBytes(commitAtom)); assert.equal(s.signed,beforeSend); checks++;

  s=initialState(); boot();
  step({type:'BeginWrite',kind:'finalIntent',block:b}); step({type:'FlushCommit'}); restart();
  step({type:'BeginWrite',kind:'apply'}); assert.equal(s.effects,0); assert.equal(s.published,0);
  step({type:'FlushCommit'}); assert.equal(s.effects,1); assert.equal(s.published,0);
  assert.equal(actions(s,cfg).some(a=>a.type==='PublishApplied'),false);
  restart(); assert.equal(s.effects,1); assert.equal(s.disk.state,b); assert.equal(s.disk.receipt,b);
  assert.equal(s.disk.complete,b); assert.equal(s.disk.applied,b);
  assert.equal(actions(s,cfg).some(a=>a.type==='BeginWrite'&&a.kind==='apply'),false);
  step({type:'PublishApplied',block:b}); assert.equal(s.effects,1); assert.equal(s.published,b); noSign(); checks++;
  for(const hazard of ['known-rollback','clone-signal']) {
    s=initialState(); boot(); write({kind:'intent',phase:'PREPARE',view:0,block:b,justify:-1});
    step({type:'ObserveHazard',hazard}); assert.equal(s.mode,'halted'); noSign();
    step({type:'Crash'}); step({type:'Restart'}); step({type:'VerifyHistory'}); assert.equal(s.mode,'halted'); noSign(); checks++;
  }
}
console.log(JSON.stringify({result:'passed',independentFamilies:checks,worlds:['A','B'],oracle:'direct node:assert state facts; no checker/scenarios imports',node:process.version}));
'@ | node --input-type=module
```

真实 stdout：`{"result":"passed","independentFamilies":10,"worlds":["A","B"],"oracle":"direct node:assert state facts; no checker/scenarios imports","node":"v24.16.0"}`。

## 最终报告与独立重放

正式输入使用本目录 `final-*` JSON/exit/stdout。owner 实际运行，本审查只读核对完整命令、边界和结果，不重复已完成穷尽。开发及无 final 前缀的中间证据保留原观察。正式命令由各 JSON 的 `model.command` 保存，模型/来源摘要为 UTF-8 LF SHA256，Node `v24.16.0`，工具为本仓库 Node stdlib explicit DFS/replay。

| 正式报告 | 真实边界 | 结果（A/B 每项） | 可支持的结论 |
| --- | --- | --- | --- |
| `final-narrow-explore.json` | prepare、view 0、crash ≤ 1、每 atom send ≤ 2 | exit 0；各 2600 states / 3651 edges / depth 25，完整 | 此窄 PREPARE/EXIT/outbox 子空间内无模型断言违例 |
| `final-allphase-view0-explore.json` | recovery、view 0、crash ≤ 1、每 atom send ≤ 1 | exit 0；各 49468 states / 67548 edges / depth 38，完整 | 固定输入前提下全部抽象阶段的单轮有限恢复检查；不涵盖重复发送的全空间 |
| `final-main-explore.json` | recovery、view 0..1、crash ≤ 1、每 atom send ≤ 2 | exit 2；各 100000 states / 118731 edges / depth 57，state_budget 中断 | 已探索前缀无违例；全空间未完成，不能记 passed |
| `final-witnesses.json` | A/B，各场景 crash ≤ 2，view 0..1/send ≤ 2 | exit 0；每 world 34、共 68 witnesses；每 world 24 个命名 crash cuts | 真实可达且非空的恢复/签/发/应用示例，不是全调度证明 |
| `final-mutations.json` | world A，7 个错误变体 | exit 0，7 条各抓到预期外部违例 | 负向断言灵敏度，不是错误版本正常安全通过 |
| `final-assumptions.json` | world A，同 key/context，4 条隐藏假设破坏 | exit 0，各抓预期违例 | 回滚/clone 前提失效的风险见证；不是生产检测能力 |

已对六正式报告逐一核对 10 个输入摘要，共 **60/60 当前匹配**。已经独立重放无 final 前缀的 68 normal + 7 mutation + 4 assumption 共 **79 traces / 840 enabled edges**，终态与记录一致；重放脚本独立读取耐久/输出/应用事实，不导入 checker/scenarios 作为断言 oracle。随后直接比对三个 final 场景报告：源码摘要、每条配置、trace、finalState、failures 与上述实际重放的版本全部相同，79/79；因此引用 final 文件不会把未经运行的新行为换进旧结果。未重复全空间探索。

### 源码固定摘要

| 文件 | LF SHA256 |
| --- | --- |
| `tests/models/consensus/recovery/core.mjs` | `07de822f13f30ae29cc23a6e29e5a2ec9196c88a93559743b092eed194928aa1` |
| `tests/models/consensus/recovery/checker.mjs` | `4edf9f13d0ea08b7e157c757ee5f43a22a7d5d21ca54e72cbb39570c9bf7a43e` |
| `tests/models/consensus/recovery/scenarios.mjs` | `e001029116f0a57d9759602585e739e63b8e3876086eaab99496e5d60fdfdefb` |
| `tests/models/consensus/recovery/run.mjs` | `3c85ce7cd509d0ad2416242a0ab07117a84069ffd2ae68e81e053d972930c29c` |
| `tests/models/consensus/recovery/model.test.mjs` | `312d45ee6b5fbf7b493e803d2143a9c71c483c9c093a8beb9af4843445d8a5c9` |
| `tests/models/consensus/recovery/configs.json` | `28ec496736089d3a6bde38d20d1812590a72055e0056ec129e5850be89fe7a67` |
| `tests/models/consensus/recovery/README.md` | `3775cd9215dc2eda236552451c368febe716dd8fe32e4ceca3e831f173b85f1d` |
| `docs/protocol-freeze/consensus-state-machine.md` | `6a984dce361287a21199cfe78574afb8521ad40de7e4ec716698addf31a91cb1` |
| `docs/protocol-freeze/consensus-model-spec.md` | `24356c7efb3ea0e3ac6ae6010fbd04cd0ca251a99cb724f00fe7a5cc9e6c7a1e` |
| `docs/protocol-freeze/recovery-contract.md` | `f3274dc360eb3c26bd5d84e73a1cc209d5d9696f28beb6e19ab78b8013b70e0e` |

### 负向轨迹的独立观察

以下编号指模型检查者 R01–R10，不能与恢复契约 R01–R16 相互替代。每条 mutation 的转换均真实启用；断言直接针对输入动作前耐久状态和动作后不可撤销事实，未调用被变更的 guard 作为真值。

| 轨迹 | 首个实际违例位置/事实 |
| --- | --- |
| sign-before-durable | step 4 / R03：pending intent 尚未耐久确认就实际 Sign |
| restart-clear-journal | step 7 / R04：Restart 撤销已 ack journal |
| restart-clear-lock | step 7 / R05：Restart 撤销已 ack COMMIT 锁 |
| restart-clear-exit | step 7 / R06：Restart 撤销已 ack EXIT 承诺 |
| publish-before-commit | step 6 / R08：只有 finalIntent，无完整应用即公开 |
| recovery-reapply | step 14 / R09：同高同块产生第二次应用效果 |
| send-before-outbox | step 7 / R07：真实 Send 前没有 durable 原签名 outbox |
| hidden-rollback-cannot-be-locally-detected | step 8 首先 R04（丢已 ack journal）；继续至 step 15 得 R02（同 key/context/view/phase 签 A/B）；本机无检测信号仍重新 ready |
| hidden-same-key-clone-cannot-be-locally-detected | step 8 / R02：另一同 key 宿主的冲突签名注入；hostDetected=false。这里只检验全局唯一性观察，第二宿主完整写/ack/sign pipeline 未建模 |
| hidden-rollback-loses-acknowledged-application-before-publish | step 10 / R08：已 ack 完整应用后、尚未公开，disk 被回滚但 effect 保留 |
| hidden-rollback-loses-flushed-application-before-caller-ack | step 9 / R08：完整应用物理 flush 后、尚未 caller ack，disk 被回滚但 effect 保留 |

假设破坏 trace 故意在外部首次违例之后继续，用来显露风险；不能将它们归入正常存储假设。已知 rollback/clone 信号的两个正向见证则跨 Crash/Restart 保持 HALTED。节点只使用本地状态与已知信号，不能读取 required/signed/effects 这些检查者全局历史来检测隐蔽破坏。

### 可复跑的独立轨迹检查

以下为已经实际执行的完整命令（仓库根，PowerShell）。它核对无 final 前缀但源码与 final 完全相同的四报告；真实 exit 0：40 个 LF 摘要匹配、79 traces / 840 edges 重放、68 normal 无独立事实违例，11 negative 抓到预期。`facts` 是独立缩小 oracle，只检查这里列出的事实，不声称单独实现所有 R01–R10 或新的完整恢复模型。

```powershell
@'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { actions, initialState, transition } from './tests/models/consensus/recovery/core.mjs';
const dir='docs/progress/evidence/consensus-recovery-2026-10-12/';
const names=['narrow-explore','witnesses','mutations','assumptions'];
let hashes=0,traces=0,edges=0; const negatives=[]; const summaries=[];
const has=(n,i)=>!!(n&(1<<i));
const lv=n=>n?Math.floor((n-1)/2):-1;
const lb=n=>n?((n-1)%2)+1:0;
function facts(s,p,a){
 const ids=new Set(), d=s.disk,r=s.required; const fail=x=>ids.add(x);
 for(let i=0;i<8;i+=2)if(has(s.signed,i)&&has(s.signed,i+1))fail('R02');
 for(let i=0;i<4;i++)if(r.journal[i]&&d.journal[i]!==r.journal[i])fail('R04');
 if(d.floor<r.floor||d.exit<r.exit||(d.exitJournal&r.exitJournal)!==r.exitJournal)fail('R06');
 if(lv(d.lock)<lv(r.lock)||(lv(d.lock)===lv(r.lock)&&lb(d.lock)!==lb(r.lock)))fail('R05');
 if((d.outbox&r.outbox)!==r.outbox||(s.signed&p.signed)!==p.signed||s.sent.some((n,i)=>n<p.sent[i]))fail('R07');
 for(const k of ['final','intent','state','receipt','complete','applied'])if(r[k]&&d[k]!==r[k])fail('R08');
 if([d.state,d.receipt,d.complete,d.applied].some(n=>n!==d.state)||(d.complete&&(d.complete!==d.intent||d.complete!==d.final))||(s.effects>0&&!d.complete)||(s.published&&(s.published!==d.applied||s.published!==d.receipt||!d.complete)))fail('R08');
 if(s.effects>1)fail('R09');
 if(a.type==='Sign'){
  const i=a.atom,phase=i>=8?'EXIT':i%4>=2?'COMMIT':'PREPARE',v=Math.floor(i/4),b=i%2+1;
  const l=p.local;
  if(p.pending||!l||(phase==='EXIT'?!(l.exitJournal&(1<<(i-8)))||!(p.disk.exitJournal&(1<<(i-8))):l.journal[2*v+(phase==='COMMIT'?1:0)]!==b||p.disk.journal[2*v+(phase==='COMMIT'?1:0)]!==b))fail('R03');
  if(p.mode!=='ready'||p.knownHazard)fail('R10');
  if(phase!=='EXIT'&&l&&(v!==l.entry||v<l.floor||v<l.exit||l.final))fail('R06');
  if(phase==='COMMIT'&&(lb(p.disk.lock)!==b||lv(p.disk.lock)<v))fail('R05');
  if(phase==='PREPARE'&&l&&l.lock&&lb(l.lock)!==b&&(l.justify[v]<0?-1:Math.floor(l.justify[v]/2))<=lv(l.lock))fail('R05');
 }
 if(a.type==='Send'&&!has(p.disk.outbox,a.atom))fail('R07');
 if(a.type==='PublishApplied'&&(p.pending||!p.local?.complete))fail('R08');
 return [...ids].sort();
}
for(const name of names){
 const report=JSON.parse(readFileSync(dir+name+'.json','utf8'));
 for(const h of report.model.sourceHashes){assert.equal(createHash('sha256').update(readFileSync(h.path,'utf8').replace(/\r\n/g,'\n')).digest('hex'),h.sha256,h.path);hashes++;}
 const scenarios=report.reports.flatMap(r=>r.trace?[r]:(r.results??[]));
 const actual=[...new Map((scenarios.length?scenarios:report.reports).map(r=>[JSON.stringify(r.configuration),r.configuration])).values()];
 assert.deepEqual(report.model.configurations,actual);
 assert.equal(report.model.semanticBounds.maxCrashes,Math.max(...actual.map(c=>c.maxCrashes)));
 for(const r of scenarios){
  let s=initialState(),steps=0,own=[];
  for(const a of r.trace){assert.ok(actions(s,r.configuration).some(x=>JSON.stringify(x)===JSON.stringify(a)),`${name}:${steps+1}`);const p=s;s=transition(s,a,r.configuration);steps++;edges++;const ids=facts(s,p,a);if(ids.length)own.push({step:steps,ids});}
  assert.equal(JSON.stringify(s),JSON.stringify(r.finalState),name);traces++;
  if(r.expectedAssertion){assert.ok(own.some(x=>x.ids.includes(r.expectedAssertion)),name);negatives.push({name:r.mutation??r.name,steps,expected:r.expectedAssertion,first:own[0],last:own.at(-1)});}
  else assert.deepEqual(own,[],r.name);
 }
 summaries.push({name,result:report.result,exit:report.actualExitCode,complete:report.completeWithinBounds,actualBounds:report.model.semanticBounds,exploration:report.mode==='explore'?report.reports.map(r=>({world:r.configuration.world,states:r.states,transitions:r.transitions,depth:r.depth,complete:r.completeWithinBounds})):undefined,scenarios:scenarios.length});
}
console.log(JSON.stringify({result:'passed',node:process.version,matchingLfHashes:hashes,replayedTraces:traces,replayedEdges:edges,oracle:'direct independent facts; no checker/scenarios import',summaries,negatives},null,2));
'@ | node --input-type=module
```

六 final 输入摘要与最终场景同一性检查也实际 exit 0。完整命令如下（只读；输出 `matchingSourceHashes:60`、`finalTracesIdenticalToIndependentlyReplayed:79`）：

```powershell
@'
import assert from 'node:assert/strict';import { readFileSync } from 'node:fs';import { createHash } from 'node:crypto';
const dir='docs/progress/evidence/consensus-recovery-2026-10-12/';
const names=['final-narrow-explore','final-allphase-view0-explore','final-main-explore','final-witnesses','final-mutations','final-assumptions'];let matched=0;
for(const name of names){const r=JSON.parse(readFileSync(dir+name+'.json','utf8'));for(const h of r.model.sourceHashes){assert.equal(createHash('sha256').update(readFileSync(h.path,'utf8').replace(/\r\n/g,'\n')).digest('hex'),h.sha256,h.path);matched++;}console.log(JSON.stringify({name,exit:r.actualExitCode,result:r.result,reports:r.reports.map(p=>({world:p.configuration?.world,bounds:p.configuration,states:p.states,transitions:p.transitions,depth:p.depth,result:p.result,complete:p.completeWithinBounds,interruption:p.interruption,scenarios:p.results?.length}))}));}
let equalTraces=0;
for(const [final,old] of [['final-witnesses','witnesses'],['final-mutations','mutations'],['final-assumptions','assumptions']]){const a=JSON.parse(readFileSync(dir+final+'.json','utf8')),b=JSON.parse(readFileSync(dir+old+'.json','utf8'));assert.deepEqual(a.model.sourceHashes,b.model.sourceHashes);const aa=a.reports.flatMap(p=>p.trace?[p]:p.results),bb=b.reports.flatMap(p=>p.trace?[p]:p.results);assert.equal(aa.length,bb.length);for(let i=0;i<aa.length;i++){assert.deepEqual(aa[i].trace,bb[i].trace);assert.deepEqual(aa[i].configuration,bb[i].configuration);assert.deepEqual(aa[i].finalState,bb[i].finalState);assert.deepEqual(aa[i].failures,bb[i].failures);equalTraces++;}}
console.log(JSON.stringify({matchingSourceHashes:matched,finalTracesIdenticalToIndependentlyReplayed:equalTraces,node:process.version,sourceHashes:JSON.parse(readFileSync(dir+'final-witnesses.json','utf8')).model.sourceHashes},null,2));
'@ | node --input-type=module
```

## 审查结论与仍未完成项

本批可以接受为 **窄 AI 工程审查与有限恢复贡献**：实际区分写开始、物理 flush、caller ack、Sign、outbox、Send、应用与发布；全局签名/输出事实跨 Crash 保留；恢复重新检查 toy 本地一致性；EXIT 禁止旧新票且可重发已有原字节；无自身 PREPARE 的合法 COMMIT 路径非空；同块应用幂等，未完整确认不公开。发现的报告元数据问题和根提出的 R08 留存观察缺口已修复并通过真实回归/独立重放。

以下仍未完成且不能由该批消除：

- view 0..1/send 2 的完整 Recovery 探索预算中断；任意次数 Crash/Send、更多 view/height/key/context、完整 T07/T15 和全部 I01–I12/T01–T16 未完成。
- SafetyCore 与 Recovery/Pacemaker/Handoff 组合、不同证书 world 的全局可行性、qc1ID/线格式/BLS/加权证书/完整块和父历史真实验证未覆盖。当前可信父/规则/独占都是前提；未来 QC 缓存与多请求/错误 ack/同步失败/迟回调/代际未建模。
- 隐藏 clone 是同 key 冲突签名注入，不含两个宿主完整 write/ack/sign 过程；已知信号跨重启持有是模型前提，真实获取/持久化/跨设备 fencing 没有实现或验收。
- 原子整映像、toy receipt/state/complete/applied 不证明真实数据库、WAL、fsync、断电、磁盘满、撕裂、独立存储文件、RPC 可见性、业务守恒或实际钱包账本。未知完整回滚无法凭本地一致性保证检测，当前实验不增加生产防回滚能力。
- 同命题重复 Sign 的发生位图保留命题存在性，不保留无关重复计数；每条 action 的独立签前检查保留旧票风险。重复同状态发布作为 observational stutter 排除，不表示丢失新的资金效果。真实签名确定性/取回能力待 F2，不以类型化重复 JSON 字节证明密码学性质。
- 本记录不是具名专业共识/密码学/存储批准；冻结、真实验证者、交易执行、钱包资金、主网及发布门槛仍开放。Windows 工作保持取消；本批无实际链/资金或手机操作。
