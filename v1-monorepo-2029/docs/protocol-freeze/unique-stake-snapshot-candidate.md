# 唯一权益来源与独立权重视图候选

版本 0.1.0，draft，F2/F4/F5，2026-10-12。本候选将 [统一规范第 6 节](../protocol-v1.md#6-质押委托退出与罚没) 的“稳定本金标识、共识归验证者、治理归本金所有者”写成独立 Go 组件。根 AGENTS §7.1 的完整冻结、安全与资金门槛继续适用。本包不实现 PoS 经济或可信历史。

## 接口与资格假设

实现位于 `superfas-node/internal/protocol/stakeview/`。`Build(Input, Limits)` 要求显式填写 `CallerSuppliedFinalizedEligibility`，返回私有、不可由外部字段拼装的 `UnauthenticatedView`。该标记承认“调用方声称输入来自指定最终状态并符合资格”，不证明此声明。

每笔输入为固定 32 字节 `positionID / ownerID / validatorID`、正整数金额及两个独立资格布尔值。所有位置先全局检查唯一 ID；重复 ID 无论是否指向不同所有者、验证者、金额或互不相交的资格均拒绝，不合并重复本金。自有与委托本金使用同一计数规则，不因账户、节点或身份数量增加权重。标识在本包中为不透明语法，允许零字节载体；注册身份有效性属于后续认证边界。

`ConsensusEligible` 的本金按 `validatorID` 聚合，`GovernanceEligible` 按 `ownerID` 聚合，同一笔本金在每个独立视图内各计一次。每项至少有一种资格。治理集合可包含未进入共识集合的本金，不能以共识总量替代治理分母。每个共识验证者必须有恰好一个调用方 `keyID` 映射；缺失、多余、重复验证者或重复 keyID 拒绝。keyID 相等检查不验证真实 BLS key、PoP、账户所有权、公钥轮换或历史生效。

单笔金额最多 256 位仅是本候选工具载体约束，未选定原生资产金额格式。聚合与总量使用 `big.Int` 精确计算；例如两个 `2^256-1` 的总量为 `2^257-2`，不会截断或绕回。局部默认预算为 65536 项本金、16384 共识验证者、65536 治理所有者，只允许正值收紧；数量先检查再分配，逐项的新聚合身份也受预算限制。预算失败拒绝整个视图，不裁剪集合，也不建立协议验证者人数上限。

## 上下文与承诺字节

`Anchor` 为 networkID、完整 256 位小端 chainID、genesisHash、高度、rulesDigest、parentHash。高度是调用方声明的候选上下文标识；本包不确定快照取样、生效高度与当前签名高度的关系。由计算出的 setDigest 补全既有 `contextwire.Context`，避免把 setDigest 自身作为承诺输入。

候选 ledger preimage 依次为：

| 字段 | 精确编码 |
| --- | --- |
| 域与版本 | ASCII `SFSTLED1` 8 字节；`u16LE(1)` |
| Anchor | networkID 32；chainIDLE 32；genesisHash 32；height u64LE；rulesDigest 32；parentHash 32 |
| 本金列表 | 项数 u32LE；按 positionID 字节字典序排列的项 |
| 每项 | positionID 32；ownerID 32；validatorID 32；amount 固定 u256LE 32；eligibility u8 |
| 资格位 | bit0 = 共识资格，bit1 = 治理资格；其他位不用 |
| 完整映射 | 共识验证者数 u32LE；按 validatorID 字节字典序各写 validatorID 32、keyID 32 |

`ledgerDigest = SHA256(完整 ledger preimage)`。候选 set preimage 为 ASCII `SFSTSET1` 8 字节、u16LE(1)、ledgerDigest 32 字节、共识验证者数 u32LE，随后按相同 validatorID 顺序写 validatorID 32、keyID 32、聚合权重字节数 u32LE、最短正无符号小端权重字节；聚合权重没有多余高位零字节，也没有 256 位截断。`setDigest = SHA256(完整 set preimage)`。

这两个摘要绑定整个声明账目、资格与映射。因此，即使仅治理资格/本金变化且共识权重不变，候选 setDigest 仍变化。它是本批独立组合承诺，不宣布为已冻结的运行链集合格式；正式历史、状态根、取样/生效关系和 F1 `C_H` 协调仍需集中完成。

## 输出与失败边界

`ConsensusMembers()` 按验证者 ID 排序复制输出，`GovernanceOwners()` 按所有者 ID 排序复制输出；`Totals()` 分别输出唯一账目总量、共识总量及治理总量。所有金额、切片和 Context 都由私有状态复制。输入不得在 `Build` 期间并发修改；构建完成后的只读调用可并发。错误不返回部分视图，nil/零值接收者返回零/nil 对象。

`QuorumCandidate()` 复用原有 `quorumbitmap.NewSnapshot`；完整共识集合和全部权重进入分母，没有在线或签名者过滤。它依然是未认证候选，不能成为 `ValidQC`。仅治理输入可正常聚合；无共识集合时此方法明确拒绝 `EMPTY_CONSENSUS`，不借用治理集合。严格 `3Y>2W` 保持，恰好 `60/90` 拒绝。

## 可核对验证与未完成项

[独立 Python 参考](../../tests/vectors/stake/unique_snapshot_reference.py) 使用标准库固定输入、独立字节组装和 SHA256，不读取 Go 作为期望；[六组固定向量](../../tests/vectors/stake/unique-snapshot-v0.1.json) 包含两种资格、原始顺序反转、同本金不同验证者归属、仅治理、超过 256 位的精确聚合以及新增共识资格。向量保留完整承诺 preimage 与摘要，IDs 为公开合成测试载体。额外 Go 案例检查重复本金跨归属/资格、金额与映射错误、局部预算、每个上下文与账目字段的摘要绑定、身份拆分不增权、完整分母、复制、零值和只读并发。

本批 [Python 实际报告](../progress/evidence/f2-identity-wallet-2026-10-12/stake-python.json) 与 [Linux ELF / WSL 实际报告](../progress/evidence/f2-identity-wallet-2026-10-12/stake-native.json) 分别记录命令结果及源码/向量绑定。没有修改旧冻结 artifact 或节点依赖，没有重复已通过的旧包检查。

尚未实现：从真实最终链认证 position/owner/key 历史，注册 PoP 与资格生效、公钥轮换、委托/退出/罚没状态转换、提案取样与锁定、历史状态承诺与同步、生产持久化、最终确认或钱包资金。没有 Android/iOS、race、完整协议或具名专业安全审查结果。本批结果不替代 F1–F8 冻结，也不恢复已取消的 Windows 构建、打包或工具链安装。
