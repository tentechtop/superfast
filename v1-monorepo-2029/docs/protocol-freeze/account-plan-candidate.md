# 原生普通账户转账与关闭计划候选

版本 `0.1.0`，draft，F3 / M0.04，2026-10-13。`superfas-node/internal/protocol/accountplan` 是给定状态/参数上的纯候选计算，不是账本、可信模拟、有效纳入或资金执行。没有 Apply/Commit/RPC/Sign、数据库/网络/最终成功回执；生产节点入口不引用它。完整协议冻结、专业、真实历史/账户/签名/原子耐久提交和三端资金门槛保持未完成。

依据 [F3 §§1–6](accounts-transactions-v1.md)、[完整 unsigned 候选](account-wire-candidate.md) 和 [共享声明核对](account-declaration-review.md)。仅显式沿用已有测试 carrier LE256 / u64，不选定正式账本位宽、Core/EVM 序列或经济规则。所有价格/工作量/M 由调用方显式给出，没有默认手续费、受益人或主网金额。

## 类型及适用范围

- `Scope`：完整 `keyidentity.NetworkContext`、RulesDigest32、Height u64。
- `Account`：Address20、Category u8（本候选仅 Ordinary=0）、Presence u8（NeverOpened=0/Open=1/Tombstone=2）、BalanceLE32、NextNonce/Generation u64。NeverOpened 必须三个金额/序列为零；Tombstone 必须余额零、nonce/代际均正；Open 必须余额正。身份/元数据都是未经认证的给定声明。
- `GivenSnapshot`：Scope、Sender、Recipient；调用者以值传递，不带可信布尔开关或关联权益账簿。
- `Parameters`：MinimumBalanceLE32、MaxValidSpan/MaxTxUnits/TransferUnits/CloseUnits u64、UnitPriceLE32。M、跨度、资源上限及两个工作量须正；工作量不大于 MaxTxUnits。价格允许零作为显式测试参数，不暗示正式免费交易。参数未证明来源/高度合法。
- `Classify(Account,M) (GivenClass,error)`：`nonexistent/active/closed/insufficient` 四种 `GivenClass`，余额恰好 M 活跃，已有正余额低于 M 保留不足。只分类给定元数据，不重建历史。M 零先拒绝 PARAMETERS，再检查账户结构 GIVEN_ACCOUNT。
- `Plan(raw, GivenSnapshot, Parameters) (CandidatePlan,error)`：复用旧完整 accountwire decoder。CandidatePlan 私有不可修改记录、零值不可 Snapshot；`Snapshot() (Projection,bool)` 返回复制 raw 和所有值字段，包含 before/after 两账户、两种分类、完整 scope/parameters、UnitsCharged、FeeDebitLE、TransferredLE，以及固定 Meaning=`candidate_plan` / Trust=`unverified_given_state` / Applied=false / SignatureVerified=false。bool 仅表示存在候选数据，不是提交或资金许可。

本候选支持 distinct ordinary 非零转账，及普通已存在正余额（活跃/升级不足）关闭到 distinct ordinary 目标。普通 self/zero transfer 暂不支持；普通转账归零返回 REQUIRES_CLOSE_PATH。关闭可将给定费用扣完而仅转入零，但此时接收方必须是已有 Open 账户；零转入新建/墓碑目标暂不支持。上述 unsupported 是此候选的覆盖边界，不是新增正式协议禁令或缩减产品范围。合约/系统类别、EVM、失败收费、返还/关联权益/交易池不在此候选中。

## 确定校验与结果

错误固定 `Error.Code`，失败返回 CandidatePlan 零值、不修改任何输入、不发生费用/nonce/余额变化。优先顺序固定：

1. 参数：`PARAMETERS`（M/正数/工作量边界）。
2. 完整原始声明 decoder：`RAW_<accountwire.Code>`；非本模块的内部 decoder 异常只返回 `RAW_INTERNAL`。
3. 给定 sender/recipient 元数据：`GIVEN_ACCOUNT`（类别/Presence/余额/序列结构）。
4. 比较 raw 与给定 Scope/发送者：完整 network三元组、规则、sender20、Generation、Nonce 任一不等 `SCOPE_MISMATCH`；raw recipient 与 Given Recipient.Address 不等也同码。
5. 高度：from>through、包含高度不在闭区间或 `through-from > MaxValidSpan` 为 `VALIDITY`。差值检查不回绕。
6. self：关闭 `SELF_CLOSE`；普通转账 `UNSUPPORTED_SELF_TRANSFER`。零普通 amount 为 `UNSUPPORTED_ZERO_TRANSFER`。
7. sender 必须 Open，否则 `SENDER_NOT_OPEN`；普通转账给定余额不足 M 为 `SENDER_INSUFFICIENT`。sender nonce=MaxUint64 为 `NONCE_EXHAUSTED`；关闭 generation=MaxUint64 为 `GENERATION_EXHAUSTED`。nonce/代际不能复位或回绕。
8. 计量：raw.resourceLimit 须正且不大于 MaxTxUnits，选定种类的 UnitsCharged 不大于该上限，否则 `RESOURCE_LIMIT`；给定 UnitPrice 超 raw.MaxUnitFee 为 `UNIT_PRICE`；精确宽乘积 units*price 超 LE256 为 `FEE_OVERFLOW`；费用超 raw.MaxFee 为 `MAX_FEE`。
9. 余额：转账借记=amount+fee，关闭借记=fee；宽整数比较超 sender 余额为 `INSUFFICIENT_BALANCE`。转账后余额零为 `REQUIRES_CLOSE_PATH`，正数不足 M 为 `SENDER_MINIMUM`。
10. 接收：精确原余额+实际转入超 LE256 为 `RECIPIENT_OVERFLOW`。转入正数时 NeverOpened/Tombstone 目标最终余额须至少 M，否则 `RECIPIENT_MINIMUM`；Open 目标可补足或继续不足。关闭转入零且目标非 Open 为 `UNSUPPORTED_ZERO_CLOSE_CREDIT`，不伪造激活。

全部通过后仅构造候选值：sender.NextNonce+1；转账余额减少 amount+fee、generation不变；关闭普通余额零、Presence=Tombstone、generation+1；recipient增加实际转入，正数使 NeverOpened/Tombstone 恢复 Open，其 nonce/代际保留；Open及零转入保持其序列。费用只作为 sender 的 FeeDebit 项，不选择费用账簿或收款人，不重复创建可用余额。

必须精确满足 `beforeSender+beforeRecipient = afterSender+afterRecipient+FeeDebit`，使用足够宽中间数；输入/输出金额分别有界。内部守恒断言异常返回 `INTERNAL_CONSERVATION` 与零候选，不发布状态。计算没有用户代码回调或中间状态发布。关联权益未作为输入/输出触及，实际完整账簿/供应守恒仍需另验收。

## 验证与未完成

独立 Python 仅依赖 stdlib，按上述固定规则生成公开给定-state/参数/完整 raw 的正负事实、nonce/代际/费用/溢出/M/生命周期/完整字段变更；不得读取 Go 新实现后生成期待。Go 只运行新消费者，旧 accountwire/密码学通过项不重复跑。Linux ELF 实际执行、vet、复制/零值/并发和独立资料/源码关联分别保存；未运行 Android/iOS 原生、专业、真实账本与签名均 not_run。

参考 `F:/workSpace2029/sol` 仅评估 clone→校验→发布的工程结构，不复制租金常量/旧账户布局、隐私、共识或部署资产。与 sol 的 self-transfer 同键覆盖风险分开，此候选 self 路径明确暂不支持，无调用方能用其计划直接 Apply 资金。
