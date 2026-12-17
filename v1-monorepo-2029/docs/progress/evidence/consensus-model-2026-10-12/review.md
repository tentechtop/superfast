# M0.04 / F1 独立审查

日期：2026-10-12（Asia/Shanghai）。审查者：Codex 独立 AI 检查代理 `/root/windows_toolchain_review`。本记录是工程与有限模型审查，不是具名专业共识或密码学审查，不关闭 F1-07，也不授权共识、账户资金或签名实现。

## 当前结论与范围

已核对根 AGENTS、AI_HANDOFF、F1 状态机候选/模型规格 v0.1 及澄清版 v0.1.1、manifest、ADR 0003，并独立运行加权算术枚举、冻结检查及 SafetyCore 回归/证据重放。固定集合上的两个加权交集引理正确；冻结工具对当前未完成注册表返回 `ready=false`。SafetyCore 最终回归 17/17；单 view 完整探索通过，三 view 因状态预算中断，后者不能写成完整安全通过。另已实际验证清锁错误的有限 36 步冲突最终轨迹，并确认正常模型在同路径拒绝冲突第一票。

Windows 构建、打包及工具链安装已取消。本审查没有启动安装、原生构建、实际账本或资金操作。初始只拥有此 `review.md`；根代理随后另授权独占新建 `docs/protocol-freeze/cross-view-safety-argument.md` 草稿，以及本目录的 `fork-clear-lock-probe.mjs/fork-clear-lock.json`。模型、manifest、进度、日志与交接由各自所有者维护。

## 独立数学核对

所有证书必须处于同一固定上下文和生效集合，按唯一成员的正整数权重求和，离线成员仍在总量 `W` 中。严格 quorum 等价于整数权重 `Y >= floor(2W/3)+1`；恰好 `2W/3` 不接受。

对任意两个严格 quorum `S,T`，有

```text
w(S∩T) = w(S)+w(T)-w(S∪T)
        ≥ w(S)+w(T)-W
        > W/3 > F。
```

因此交集含正诚实权重。对合法 QC2 的签名集合 `Q`，诚实签名者 `L=Q\Byzantine` 满足 `w(L)≥w(Q)-F>W/3`；任意后来严格 quorum `R` 与 `L` 的交集权重严格为正。

这两个引理没有独立证明跨 view 最终值唯一。还要证明相交诚实者在签过第二票后、其后任何时间顺序中不能为冲突内容签第一票：同 view 唯一票、QC1 逻辑命题、Safe1、锁单调、EXIT 后不签旧票和持久化假设共同参与。尤其旧 QC2 可以由先前票迟拼形成，不能以“其他节点已经换轮、尚无人看见最终证书”删除这些签名。

独立短枚举按数学集合重算 C01/C02/C04，结果为：

| 配置 | W/F | 严格最小 Y | quorum 个数 | 所有有序 quorum 对 | 最小交集权重 | 最小诚实交集权重 |
| --- | --- | --- | --- | --- | --- | --- |
| C01 (1,1,1,1)，末位恶意 | 4/1 | 3 | 5 | 25 | 2 | 1 |
| C02 (4,3,2,1)，末位恶意 | 10/1 | 7 | 5 | 25 | 4 | 4 |
| C04 (2,2,1,1)，末位恶意 | 6/1 | 5 | 3 | 9 | 4 | 4 |

C04 的 `Y=4,W=6` 实际被拒绝。有限枚举只支持这些输入；上述代数推导的前提不能由两个不同历史集合、重复本金或自报权重替代。

已阅读 `weighted-quorum-argument.md` 与独立 `weighted-intersection.mjs`，并实际运行：

```text
node tests/models/quorum/weighted-intersection.mjs
Node v24.16.0；exit 0；elapsedMs 198.6611
1364 个权重向量（1..5 身份，每份权重 1..4）
39316 个无序 quorum 对
308368 个诚实交集检查
547384 个 QC2 诚实签名者与 later quorum 交集检查
272844 个本金拆分后的对应选择检查
```

脚本用 BigInt 计算金额和乘积，位掩码只处理有限最多六个身份（含拆分），没有 uint32 身份溢出。`>=`、按人数和重复序列计权均有明确 I04 违例输入；它们是算术反例，不是完整分叉轨迹。拆分检查保持原选择包含全部拆分份额，不宣称覆盖拆分后任意新组合、leader 机会或经济激励。

## 作者资料与候选未决点

2026-10-12 再次读取作者原始解释：两阶段广播在第一 QC 后持锁，第二 QC 后交付；作者强调换轮需要最高诚实锁，而单纯 quorum STATUS 可以遗漏少数诚实持锁者。[Malkhi：QC Broadcast](https://malkhi.com/posts/2025/01/vpcbc/)、[Malkhi：Leader Handover](https://malkhi.com/posts/2025/01/handover/)。

HotStuff-2 作者描述紧邻前轮 QC 的快速路径，以及否则等待有界锁传播的路径。这支持候选要检查的方向，没有验证该候选的加权 EXIT、`2b+epsilon` 或具体预算常数。[Nayak / Malkhi：HotStuff-2](https://decentralizedthoughts.github.io/2023-04-01-hotstuff-2/)。作者模块化说明也将广播、交接、view 同步分开；不能以广播有限模型覆盖 pacemaker。[Malkhi：From QC Broadcast to HotStuff-2](https://malkhi.com/posts/2025/01/hs-from-vpcbc/)。

[IACR 原论文](https://eprint.iacr.org/2023/397)页面可读，但直接读取 `https://eprint.iacr.org/2023/397.pdf` 仍返回 HTTP 403。未固定和逐条比对全文；F1-01 继续未完成。

另有具体活性测试需求：候选允许进入新 view 后收到旧 QC1 仍提高锁；leader 的慢门只保证已持锁诚实者 STATUS 往返，无法强制恶意方及时披露隐藏 QC。Pacemaker 应覆盖“诚实者已报告 STATUS，慢门完成后才收到旧合法隐藏 QC1，形成新锁并阻挡当前提议”的次序。一次稳定 view 停滞不等于无限活性反例，也不证明安全破坏；要另查公平调度与连续轨迹，不由此次无时间 SafetyCore 关闭 F1-02。

## SafetyCore 独立检查方案

1. 固定 H=1、块 A/B、view 0..2、C01/C02/C04。所有正常配置先检查正权重、正总量及 `3F<W`。该范围不得写成协议人数或 view 上限。
2. 诚实签名历史、每 view/phase 唯一票、局部 lock/knownQC、EXIT 和最终值进入状态键。证书可由全局真实已签票迟拼，换轮/部分提交不能删除旧票。
3. Byzantine 能同 view 双签、选择性披露和故意不参与；诚实 QC1 学习独立调度，不能强制最高全局 QC 已送达所有诚实者或 leader。
4. 第二票不要求自己发过第一票；若自己发过第一票，必须同块。QC1/QC2 分别满足严格唯一成员权重，阶段/view/块/逻辑 qc1ID 一致。
5. 去重、单调证书集合、隐式 BuildQC 等抽象须解释为何没有删掉局部知识差异或隐藏证书风险。若完全扩展为更强提议者/同步入口，必须明确是安全过近似，不能拿它证明 leader/pacemaker 活性。
6. 检查正常可达 VOTE1、QC1、VOTE2、QC2、两个以上 view，且至少一诚实者 final 后其余诚实者可补同块证据。没有 final 的空探索不能记 I01 passed。
7. 完整遍历与达到资源/深度边界分开。状态数、边数、深度、elapsed、源码 LF SHA256、命令及工具版本可复核；资源中断不记 completeWithinBounds。最高 view 的停止只代表显式有界范围，不代表正常活性终止。
8. 匹配断言验证错误变体，保留可重放轨迹。例如 C04 恰好 2/3 直接破坏 I04，不能要求它一定分叉；仅清锁后的局部不变量失败也不能代替 I01 冲突最终轨迹。

提出的分叉负向轨迹：C01 中 `QC1(A,v0)` 由两个诚实者和恶意者形成，只交给这两个诚实者，拼成 QC2(A) 但仅交付给其中一个诚实者；另一个诚实持锁者与未持锁者、恶意者换 v1。清锁变体使该持锁者忘记 A，三者可为 B 两阶段成证并让诚实者 final B。正常 Safe1/不清锁应阻止该分叉。该清锁轨迹已在下节独立实际验证。移除第二阶段提交要求的完整分叉仍待专门运行：QC1(A) 只交给一诚实者即可 final，其余第一票者没有收到 QC1、未锁，在下一 view 可以 QC1(B) final。

## 实际 SafetyCore 审查与 v0.1 证据

已逐文件阅读 `core.mjs/checker.mjs/scenarios.mjs/run.mjs/configs.json/model.test.mjs/README.md`。四份 v0.1 运行报告 `single-view/three-view-budget/witnesses/mutations.json` 的 36 项源码 LF 摘要在观察时与源码一致。独立重跑 `node --test tests/models/consensus/model.test.mjs` 为 **15/15，exit 0**；另外实际重放报告里的 30 条正常 witness 和 6 条 mutation trace，最终 state key 和匹配断言全部一致。没有重复运行全三 view 状态空间后假装它已完成。

| 配置 | 单 view 完整 states / edges | 最大深度 | 三 view 已探索 states / edges | 深度 | 三 view 结果 |
| --- | --- | --- | --- | --- | --- |
| C01 | 329925 / 1046563 | 34 | 100000 / 277462 | 70 | interrupted：state_budget |
| C02 | 149075 / 471785 | 34 | 100000 / 277379 | 70 | interrupted：state_budget |
| C04 | 49929 / 156247 | 34 | 100000 / 280051 | 56 | interrupted：state_budget |

单 view 命令为 `node tests/models/consensus/run.mjs --max-view 0 --max-states 1000000 --max-ms 60000 --output docs/progress/evidence/consensus-model-2026-10-12/single-view.json`，报告各配置耗时 3965/1625/525ms，exit 0。该切片只有 view 0，未满足完整规格的多 view 接受条件；H=1 的 view 0 leader 为诚实成员 2，不能用它声称已完整覆盖恶意 leader。

三 view 命令为 `node tests/models/consensus/run.mjs --max-view 2 --max-states 100000 --max-ms 30000 --output docs/progress/evidence/consensus-model-2026-10-12/three-view-budget.json`，耗时 1747/1533/1535ms，整体 exit 2。三配置都到达 view 0/1/2，但仍有未探索栈；`completeWithinBounds=false`，不得以此前缀内没有反例关闭 F1-03。

`--mode witness` 的三配置均实际重放 A/B 两阶段与所有诚实者 abstract commit；成员 3 可以只发第二阶段票，QC1/QC2 的签名者集合不同。57 步迟到最终证书轨迹含两次换轮、上限 BoundReached 和同块补证据；旧 QC1 在 TC 后到达时可以传播锁，但未启用旧 view 新第二票。T09 的局部轨迹本来不提交，它没有冒充全部 witness 都会提交或公平活性结论。

六个 `--mode mutations` 探针都是实际启用动作的可重放违例，不是全错误变体空间穷尽：

| 变体 | 配置 | 违例动作前后轨迹步数 | 匹配断言 | 结论范围 |
| --- | --- | --- | --- | --- |
| one-phase-final | C01 | 9 | I05 | QC1 单阶段不能最终 |
| quorum-ge | C04 | 6 | I04 | Y=4/W=6 边界非法 |
| count-duplicates | C01 | 1 | I04 | 原始重复恶意票不能凑 quorum |
| sign-before-persist | C01 | 2 | I03 | 模型意图必须先于签名 |
| timeout-clear-lock | C01 | 10 | I07 | 持锁后 timeout 清锁非法 |
| old-vote-after-exit | C01 | 4 | I06 | 已持久 EXIT 后新签旧票非法 |

六个默认探针中的 `timeout-clear-lock` 在清锁瞬间就被 I07 截住，没有运行到 I01 冲突最终；`one-phase-final` 当前匹配 I05，不冒充已取得分叉反例。清锁的更强独立轨迹见下一节，不能将其冒充默认 mutation 报告的执行内容。

### 独立 36 步清锁分叉及正常拒绝

根代理另授权保存 [可复跑脚本](fork-clear-lock-probe.mjs) 与 [精确 JSON 证据](fork-clear-lock.json)。实际命令为：

```text
node docs/progress/evidence/consensus-model-2026-10-12/fork-clear-lock-probe.mjs
Node v24.16.0；exit 0。
```

脚本只从当前有限模型枚举启用边并按请求选择；没有写模型、创建节点或操作账本。故意继续清锁变体的第 16 步已知 I07 违例，以观察其下游后果；默认 checker 仍应在第一违例停下。36 步精确展开顺序为：

| 步数 | 实际模型动作 |
| --- | --- |
| 1 | 诚实 leader 2 提议 A / view 0 |
| 2–5 | node 1、2 各自 PersistVote1Intent 后 SignVote1(A,0) |
| 6 | BuildQC1(A,0)，唯一签名者 {1,2,4} |
| 7–12 | node 1、2 各自 LearnQC1、PersistVote2Intent、SignVote2(A,0) |
| 13 | BuildQC2(A,0)，唯一签名者 {1,2,4} |
| 14–15 | 只有 node 2 VerifyFinal、CommitAbstract(A) |
| 16–19 | node 1、3 各自 PersistExit(1)、SignExit(1)；第 16 步错误清空 node 1 的 A 锁，I07 |
| 20–22 | BuildTC(1)，签名者 {1,3,4}；node 1、3 EnterView(1) |
| 23 | 诚实 leader 3 提议 B / view 1 |
| 24–27 | node 1、3 各自 PersistVote1Intent 后 SignVote1(B,1) |
| 28 | BuildQC1(B,1)，唯一签名者 {1,3,4} |
| 29–34 | node 1、3 各自 LearnQC1、PersistVote2Intent、SignVote2(B,1) |
| 35 | BuildQC2(B,1)，唯一签名者 {1,3,4} |
| 36 | node 1 VerifyFinal(B)；node 1 final B / node 2 final A，I01 |

在正常配置中重放相同请求，第 24 步 `PersistVote1Intent(node1,view1,B)` 不启用；node 1 仍持 A/view0 锁，node 2 已 final A，此前没有违例。JSON 保存全部 36 个实际 enabled actions（含 rawSigners）、两个违例的前后状态、初始/最终状态、正常拒绝位置、完整调用和 10 个当前源码 LF 摘要。此证据证明有限模型能揭露清锁风险，不是实际链分叉、所有故障空间穷尽或完整协议安全批准。

### 状态探索是否隐藏风险

状态键包含每个诚实节点各 view 的 j1/s1/justify/j2/s2、EXIT journal/sign、局部 view/floor/exit/lock/final/applied/halted/bound、诚实 leader 唯一 proposal/justify 和全部 QC1/QC2/TC；整数都在固定字段边界内，字符拼接键在本有界配置中无字段长度歧义。换轮、final 或 BoundReached 都没有裁剪旧签票/证书，没有对节点做对称归约或偏序归约。checker 在检查边的违例后才进行去重；状态/时间/深度预算进入 interrupted，不把未完成图写成通过。

Byzantine 对两块、两阶段、各 EXIT target 的签名原子可以预先存在；全局真实诚实签票长期可供构证，各接收者独立 LearnQC1/VerifyFinal，允许永不接收。全局证据可用性和开放 leader 时间门比字面丢包队列更强，是安全过近似：不会因为丢掉旧票而删去反例，但也不是原始 message multiset 等价证明。它不能验证资源/包数量、STATUS、时钟、慢门、GST 或活性。完整块有效性、父历史、固定上下文、不可伪造签名原子均为抽象前提。

诚实 phase 唯一票由意图/已签槽和动作前置保持；断言另检查跨 phase 同块。模型逐阶段分开意图与签名、EXIT 日志与签名，真实 SignVote1 重核 Safe1，SignVote2 重核对应锁，退出后正常分支不新签旧票。这支持该内存事件模型的 I02/I03 接口检查，没有证明磁盘 fsync、恢复、克隆、备份回滚或移动宿主行为。

QC1 逻辑 ID 仅包含固定上下文、PREPARE/view/block，签名者子集不进入 ID；QC2 的 view/块由同一 bit 对应，不能混用。独立证书帮助函数还有错域/阶段/view/qc1ID、重复/未知 alias 的非法输入检查。真正 BLS 公钥别名、PoP/子群、F2 字节和恶意消息跨上下文探索尚未覆盖；本模型没有资格通过完整 I11。

## 跨 view 草稿与候选映射发现

另按根授权创建 [单高度跨 view 安全骨架](../../../protocol-freeze/cross-view-safety-argument.md)。它按最小冲突 view、该 view 第一个真实有效 QC1 选取反证对象，以 QC2 诚实签名者与冲突 QC1 quorum 的交集、同一签名者的本地先后和合法 J 的严格 view 区间得矛盾。不会假设 QC2 先组装或先广播，也不会把交集引理单独写成最终性证明。

审查发现两项应明确的事件接口：候选 v0.1 的“QC1 view 不在未来未证明轮次”还需明确未来证据先合法进入/提高 floor 再作为锁；否则不能由模型 `LearnQC1.view<=currentView` 的更严格前置推定候选安全。写第一票意图后、真正输出签名之前，Safe1/EXIT/phase journal 仍需成立，不能只用较早的检查。根代理已在 v0.1.1 draft 第 5 节澄清；模型已实现相应前置。完整未来 FinalProof 可以独立验证并直接进入 final 停签，不要求本地先进入它的 view；它不能保留当前高度低 view 新签资格。

最终再次阅读并独立核对 `final-v011-single-view/three-view-budget/witnesses/mutations.json` 与 `run-summary.json`：四报告 36 项源码摘要全部匹配当前版本，30 条正常 witness 和 6 条变体匹配断言再次重放一致；另独立核对 fork probe 的 10 项摘要匹配。owner 为规范澄清版实际重跑全单 view 与预算三 view，状态/边/深度与历史表相同，单 view 新耗时 4138/1769/587ms，三 view 新耗时 1573/1546/1596ms；三 view 仍为 state_budget / exit 2。

新增“未来 QC1 不提高未 EnterView 接收者锁”“原 P1 意图遇新冲突锁后不能签”均使用实际可达动作轨迹，不只修改 fixture 布尔值。最终独立运行 `node --test tests/models/consensus/model.test.mjs` 为 **17/17，exit 0**。旧 v0.1 报告和 15 项日志保留；最新 stdout/摘要见 [本批记录](README.md)。这两处措辞/有限模型映射发现已关闭，真实宿主耐久、完整恢复/集合/编码和专业验证仍未完成。

## 冻结门禁独立检查

已读 `check-protocol-freeze.mjs` 和负向测试。路径验证拒绝绝对路径、遍历、反斜线和经 realpath 逃出 checkout 的引用；UTF-8/LF 内容摘要校验拒绝源码漂移、二进制和非法编码。F1-F8、依赖、有版本摘要的本地产物、blocking openItems、各域模型与审查记录、冻结 integration 均参与校验。

初读发现 package checks 仅要求非空，未来可能删除 crossPlatformVectors 等必检键仍通过。根代理已修为强制 `artifactConsistency/model/crossPlatformVectors/professionalReview` 四键，并加入逐键删除负例；此问题已关闭。

独立实际运行：

```text
node --test tests/protocol-freeze.test.cjs
第一次修补后 7/7；加入真实 junction/symlink 后最终 8/8，exit 0。
node scripts/check-protocol-freeze.mjs --require-frozen
结构 result=passed，ready=false，exit 1。
```

“结构 passed”明确不代表科学模型或专业审查通过。报告存在和 nonblank reviewer 字段只能检查记录完整性，不能鉴别资质或证明报告内容；后续具名专业审查必须人工核实固定源码摘要、范围和发现关闭记录。当前 F1 仍 draft，F1-01..07 和 F2-F8 等阻断仍未关闭。

## 固定观察版本

| 产物 | LF SHA256 |
| --- | --- |
| consensus-state-machine.md | `814fcb36d38268f137335378c38aac18cbc8a6e55f76ee0082b718f0f9334840` |
| consensus-model-spec.md | `84d76fd06f3c0e904f61d38ac1f12944ed008926ce009bb512957fe1d974efc5` |
| ADR 0003 | `cb4112b77245a66f10683f73512efa3ab3cf776676d84acdfacd462407aea48d` |
| weighted-quorum-argument.md | `17f2278d726f8dc69d0277b070d3c2dedc09ef1bffc4c8af2d37ad8f3524f05b` |
| weighted-intersection.mjs | `65bdccaabd773af257d71bfd25bcf61eadd3e651b021959e78dca53459037656` |

上述数学/候选摘要是初始 v0.1 观察快照，不应覆盖为 v0.1.1 的旧版本证据。SafetyCore v0.1.0 四报告固定 core LF SHA256 `d21205579302ed91b4869b9c21aca2f89fe4940df55a18c80bb9ef2cad0df970`、checker `53367e972dc58a235a5de0000a4fe0a25241449b01da8667c017a7926f7384c4`；其他逐文件摘要见各 JSON `sourceHashes`。专业审查 `not_run`；跨 view 完整归纳验证、Recovery、Pacemaker、公平活性、跨高度/集合/规则交接、BLS/编码、真实存储/移动生命周期均未由本记录通过。

最终观察摘要（LF SHA256）：

| 产物 | 摘要 |
| --- | --- |
| consensus-state-machine.md v0.1.1 | `6a984dce361287a21199cfe78574afb8521ad40de7e4ec716698addf31a91cb1` |
| consensus-model-spec.md v0.1.1 | `24356c7efb3ea0e3ac6ae6010fbd04cd0ca251a99cb724f00fe7a5cc9e6c7a1e` |
| cross-view-safety-argument.md draft | `d8bb9af9ffa7c26c3af75314f21535072b2c995f39c8a4deb5c786c1a272f82d` |
| model.test.mjs（17 项） | `8a7d7550b92eb5ecb466ec0aecc067ad5a7a2d00c2ae3ebc8ffbed4b78543854` |
| check-protocol-freeze.mjs | `8acc30147d1a8962d150dd529661598f543fdfc3a9f767271d7001dabdc266b1` |
| protocol-freeze.test.cjs（8 项） | `7e6240acadf51a49350e3f98d12c28ac1821a1167018ef6af76aa4262cf6baab` |
| fork-clear-lock-probe.mjs | `d451ff3b76a2bc0696fad051f388c796239749ea6c431552a83ca02663fe9562` |

本批可核对结论为“有限检查及反例探针有效、映射澄清已记录、冻结仍未就绪”。下一批须优先完成多 view 探索或有论证的等价归约，并接 Recovery/Pacemaker/Handoff；不能为减少状态删掉历史票、局部知识或错误变体，不越过 F1–F8 与专业门槛启动业务共识/资金代码。
