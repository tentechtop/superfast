# F1 单轮响应窗口整数时序分析候选

版本 `0.1.0`，draft，F1-02 / M0.04，2026-10-14。独立分析位于
`tests/models/consensus/pacemaker/window.mjs`，不修改既有 F1 状态机、SafetyCore、
Recovery 或 Handoff 模型。依据旧状态机 §2/§6 及来源映射 F1-SRC-01/04。
这是给定区间和明示响应子集上的充分计时条件核对，不是生产共识、验签、
票权许可、真实链、完整安全/活性证明或约 1 秒性能验收。

## 1. 最小 API、数据和错误

```js
analyzeWindow(input); // 返回完整 detached、递归冻结的 JSON-compatible report
WindowAnalysisError; // .code；message='pacemaker-window: '+code
MODEL_VERSION = '0.1.0';
```

input 是 plain/null-prototype exact-own-data record，以下字段不可遗漏或增加：

- members：1..4096 个 `{id,weight}`，ID 为 1..64 ASCII `[A-Za-z0-9_-]` 字符；
  唯一正权重。4096 是本地分析资源预算，不是协议验证者人数上限。
- byzantine、responsiveHonest：已知 ID 的唯一数组，二者无交集；诚实 leader
  必须在 responsiveHonest。全部 members，包括离线诚实者，始终进入总分母 W。
- leader：`{id,budget,epsilon,entryAge}`。entryAge≥0 是 leader 进入该 view 到本次
  TC broadcast 已消耗的时间，不能因广播重置 timer。
- responsiveLocals：精确列出 ResponsiveHonest **除 leader** 的
  `{id,budget,epsilon,entryOffset}`。entryOffset 是相对本次 leader broadcast 的
  有符号时刻；可已提前进入，也可在 TC 传播后进入，但不大于给定 δ_tcEntry。
- stages：精确七项 tcEntry、statusReturn、proposeToVoter、vote1Return、qc1ToVoter、
  vote2Return、decideToVoter。每项 exact `{transport,verify,persist,process}`，其
  和为该完整有效 leg 的 δ，含必要两端验证、队列/执行、耐久写与处理；不是只
  给网络延迟，且不是实测值。vote1Return 含 leader 验票与 QC1 组装，vote2Return
  含 leader 验票与 QC2 组装；这些工作不得再偷偷遗漏。值可以为零的数学边界。
- premises：精确四个固定字符串：tc=`authenticated_tc_assumed`、
  leader=`honest_stable_window_assumed`、reports=`responsive_status_contents_valid_assumed`、
  voteSafety=`safe1_admissible_for_responsive_votes_assumed`。它们是模型前提名称，
  不是 authenticated/approved 布尔权限，也不执行 TC/STATUS/QC/块验签或 Safe1。
- disclosures：0..128 个 `{kind,memberID,atOffset}`；kind 为 qc1_disclosure 或
  honest_recovery。QC1 只记录未经验证的披露时刻，不提供证明；honest_recovery
  只能指不在 ResponsiveHonest 的诚实成员，不把其权重加入本窗口响应集合。

所有金额/时间数值都用规范十进制**字符串**，不接受 Number、BigInt host 值、
前导零、加号或 -0。entryOffset 可为负，其余值非负；weight/budget/epsilon 须
正。输入绝对值最大 2^256-1，仅为本地载体预算。乘加用 BigInt 无回绕，中间
结果及 signed deadline 不截断。数组须密集 own data，无 accessor/额外/symbol。

校验顺序：顶层及完整成员形状/数量/ID/权重/去重 → Byzantine 与 Responsive
成员和去重/交集 → `3F<W` → leader 身份/计时 → 七个 stage → 精确 local 集合/
entry 界 → 固定 premises → disclosures。R 未严格超过 2W/3 是合法诊断输入，
返回响应 quorum=false，不能把在线子集当分母。F≥W/3 则在本候选前提之外拒绝。
固定错误为 HOST_SHAPE、RESOURCE_LIMIT、MEMBERS、ID、INTEGER、WEIGHT、TIMING、
DUPLICATE_MEMBER、UNKNOWN_MEMBER、DUPLICATE_SUBSET、BYZANTINE_RESPONSIVE、
FAULT_BOUND、LEADER、LOCAL_SET、ENTRY_BOUND、PREMISE、DISCLOSURE、INTERNAL。
不保留 host/provider 原始文本，无部分结果、全局可变状态或外部回调。

## 2. 计时原点、步骤与充分条件

TC_BROADCAST 定为抽象时间 0。leader 已进入时间为 -entryAge；其慢门
D=2*b_leader+epsilon_leader，timer 时长 T=6*b_leader+3*epsilon_leader，实际
deadline=T-entryAge。其他响应者的 deadline=entryOffset+6*b_i+3*epsilon_i。
这些是分析中的共同参考坐标，不要求节点比较跨设备墙钟，也未证明漂移界。

TC_ENTRY 有效传播/进入界 δ_tc，STATUS return 完整 leg 界 δ_status。leader 自身
已知报告界为 0；其余响应者 STATUS 到 leader 的界为 entryOffset+δ_status。
全响应报告界取这些值和 0 的最大值，不声称离线诚实报告到达。STATUS 发送的
保守上界也用该完整返回界，因此保证其发送未超时；这包含了返回传输/leader
处理，是充分上界，不是假定 sender 的实际发送时刻。报告必须严格早于 D，
不凭同 tick 有利排序计入慢门；R 的 quorum STATUS 本身也不是提议提前门。

慢门和 TC/STATUS 传播**重叠**，不先加两次 δ 再加 D。本分析固定慢路径在 D
条件性提议，不模拟紧邻 QC 的快门。post-gate 四条有效 leg 为 δ_p、δ_v1、
δ_qc1、δ_v2。关键界为：

- PROPOSE broadcast：D。
- 响应者 VOTE1 持久意图/签票完成上界：D+δ_p。
- VOTE1 return 与 QC1 broadcast/形成上界：D+δ_p+δ_v1。
- 响应者 VOTE2 持久锁/签票完成上界：D+δ_p+δ_v1+δ_qc1。
- VOTE2 return 与 leader QC2 形成上界：D+δ_p+δ_v1+δ_qc1+δ_v2。
- DECIDE 验证到达上界：QC2 界+δ_decide；它可能晚于 local timeout。

每个响应者至少在 D **之前**已进入，并且对应签票上界严格小于其 own deadline，
才列入保证及时的该阶段 ID/权重。这是针对所有允许传输区间的保守充分条件；
晚进入但仍能及时收到提议的实际路径可能成功，本分析不会把不足判成协议拒绝。
每阶段及时权重仍与完整 W 比较 `3Y>2W`，不按人数或收到票数判定。单个 R
成员界不足不能推导 quorum 一定失败，输出分别列出及时 quorum 和全 R 条件。

强 timingSufficient 需要严格 R quorum、所有 R 报告及时且 STATUS 发送的保守界
早于本地截止、所有 R 在提议前进入、所有 R 的两阶段签票及时，以及 leader
QC2 界严格早于自己的未重置 deadline。false 只表示**这些给定上界不给保证**，
不是安全反例、不证明无法形成 QC，也不改变接受迟 QC2/完整最终证明的旧规则。
DECIDE 早于截止从不作为此强条件。时刻等于截止的签票/QC2 条件为 false。

共同 budget/epsilon、leader entryAge=0、其他 entryOffset≥0，且 b 覆盖前六个
有效 δ 时，D+4δ≤6b+epsilon <6b+3epsilon=T。这只是所列 TC/状态/安全提议/
稳定 leader 前提下的充分窗口算术；不同局部 budget 或过早进入导致过期必须
分别核对。DECIDE 的第五 leg 不偷计为 QC2 必要条件，也不要求 b 覆盖它。

## 3. 完整 report 字段

report exact 顶层为 version、meaning、authority、weights、leader、stages、events、
responsive、timelyWeights、window、disclosures、limits。meaning=
`finite_pacemaker_window_analysis`，authority=`none`。

weights：total、byzantine、responsiveHonest、offlineHonest（精确 decimal string）；
strictFaultBound、strictResponsiveQuorum、allHonestResponsive（bool）。

leader：id、budget、epsilon、entryAge、entryOffset、slowGate、timeoutDuration、deadline、
qc2UpperBound、qc2BeforeDeadline。所有计时为 decimal string，最后一项 bool。

stages：原七项，每项复制 transport、verify、persist、process，并加 effectiveDelta。
events 为固定 12 项 `{name,atOffset,nature}`：TC_BROADCAST(given_origin)、
RESPONSIVE_ENTRY_BOUND(upper_bound)、STATUS_RETURN_BOUND(upper_bound)、
SLOW_GATE(timer_bound)、PROPOSE_BROADCAST(conditional_on_model_premises)、
VOTE1_SIGN_BOUND、VOTE1_RETURN_BOUND、QC1_BROADCAST_BOUND、VOTE2_SIGN_BOUND、
VOTE2_RETURN_BOUND、QC2_FORMATION_BOUND、DECIDE_RETURN_BOUND（后七项 upper_bound）。
它们是给定/条件性事件界，不是已发生的票/QC/最终完成事实。

responsive 按 ID 排序，每项为 id、weight、budget、epsilon、entryOffset、timeoutDuration、
deadline、statusUpperBound、statusEmissionConservativeUpper、vote1SignUpperBound、
vote2SignUpperBound、decideUpperBound、entryBeforeProposal、statusBeforeSlowGate、
statusEmissionBeforeDeadline、vote1BeforeDeadline、vote2BeforeDeadline、
decideCouldArriveAtOrAfterDeadline。前 12 项为 ID/decimal strings，其余 bool。

timelyWeights：vote1IDs、vote2IDs（排序 ID 数组）、vote1Weight、vote2Weight，
vote1StrictQuorum、vote2StrictQuorum。window：responsiveQuorum、
allResponsiveReportsByGate、allResponsiveStatusEmissionTimely、allResponsiveEnteredBeforeProposal、
allResponsiveVote1Timely、allResponsiveVote2Timely、leaderQC2BeforeDeadline、
commonBudgets、commonBudgetDominatesEffectiveDelta、commonSufficientPremises、
timingSufficient、decideRequiredBeforeTimeout=false、protocolLivenessProved=false、
authenticationVerified=false、lateProofsRejectedByAnalysis=false。
commonBudgets 比较全部 R 的 budget/epsilon 与 leader；
commonBudgetDominatesEffectiveDelta 比较 leader budget 与前六个有效 δ 的最大值；
commonSufficientPremises 是这两项、严格 R quorum、leader entryAge=0 及其余 R
entryOffset≥0 的合取，不将无足够响应权重的算术条件标为充分前提。

disclosures 复制 kind/memberID/atOffset，并加 source（byzantine/responsive_honest/
offline_honest）、notBeforeSlowGate、notBeforeQC2Bound、
creditedToResponsiveWeight=false、certificateVerified=false、effectOnSafe1Analysed=false。
它们可显示门后隐藏 QC/迟恢复的有限可见性缺口，不能证明新的锁何时传播、
哪张 QC 可达，或无限执行安全/活性。

limits exact 字段 modelOnly=true、inputsAreMeasured=false、fullSetAuthenticated=false、
tcStatusSignaturesVerified=false、safe1Evaluated=false、allHonestLockReportsGuaranteed=false、
hiddenQCAbsenceProved=false、lateRecoveryIncludedAutomatically=false、
budgetGrowthAndGSTDetectionModelled=false、clockSkewModelled=false、
insufficientBoundIsProtocolFailure=false、validFinalProofMayBeAcceptedAfterExit=true。
最后一项只是旧候选的规则说明，未验证任何真实最终证明。

## 4. 需求、事实与未完成边界

来源 F1-SRC-01 的“全部诚实锁报告”与仅可响应诚实 quorum 的不同范围依然是
未闭合项。即便所有**当前响应者**的已知 STATUS 到达，也不能推出隐藏 QC 不存在，
或某诚实者将来不再学到旧证书。TC 是模型给定的已认证前提，不能直接推出
全体报告已齐。Safe1、安全交接、高锁实际需要的范围、迟恢复行为和旧证据最终
传播仍待完整模型/证明，不因本算术条件通过自动关闭 F1-02。

作者只写新 core/README/契约并格式化，不执行行为检查。独立资料从此书面契约
产生，覆盖整数大值、完整分母、恰好 2/3、F 边界、b=δ 的晚 DECIDE、leader age、
不同 local budget、report 界、临界同 tick、隐藏/迟恢复的范围标记；根实际执行
新消费者、保存源绑定/固定错误与限制。旧模型同版通过项不重复。
真实 Δ/GST、全部消息状态机、原生 timer/耐久签票、可信签名/集合、出块进程、
共识安全/活性、性能、跨平台与专业审查均保留未完成。
