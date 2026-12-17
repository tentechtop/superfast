# 原生账户操作完整未签声明候选

版本 0.1.0，draft，F2/F3/F8 / M0.04，2026-10-12。本批为原生币转账与账户关闭建立完整、确定、严格有界的**未签声明载体**。它不实现账户、签名/恢复、交易 ID、费用、有效高度、nonce 或资金接受；不定义 Ethereum/EVM envelope，也不选择原生与 EVM 共享 nonce、最终资金位宽或生产签名套件。旧 F3/F2 草案及全部冻结阻断继续适用。

## 书面字节契约

类型名 `UnverifiedIntent`。网络使用现有 `keyidentity.NetworkContext`，20 字节地址沿用已有账户身份草案。u64 和 LE256 仅为本隔离候选的完整载体；金额零、地址零、最大整数与反向高度区间可表达，但不意味着操作合法。不能从可解码推定可以签名或纳入。

所有字段顺序固定；Borsh 小端无符号整数和 fixedbytes，不加 JSON/RLP/字符串长度或隐式字段。不存在签名、memo、可选额外调用或通用 payload。

| 偏移 | 长度 | 字段及唯一编码                                                |
| ---- | ---- | ------------------------------------------------------------- |
| 0    | 8    | ASCII `SFTXPRE1`，专属未签账户声明域                          |
| 8    | 2    | `Version` u16 LE，唯一支持 1                                  |
| 10   | 1    | purpose 1，表示资金操作声明；不是资金许可                     |
| 11   | 1    | entry 1，原生账户系统入口；不是 EVM 入口或通用 Core 订单      |
| 12   | 1    | `Kind` Borsh enum：0 NativeTransfer，1 CloseAccount，其他拒绝 |
| 13   | 32   | Network.NetworkID                                             |
| 45   | 32   | Network.ChainIDLE，完整 32 字节 chainID 整数载体              |
| 77   | 32   | Network.GenesisHash                                           |
| 109  | 32   | RulesDigest                                                   |
| 141  | 20   | Sender                                                        |
| 161  | 8    | Generation u64 LE                                             |
| 169  | 8    | Nonce u64 LE                                                  |
| 177  | 8    | ValidFromHeight u64 LE                                        |
| 185  | 8    | ValidThroughHeight u64 LE                                     |
| 193  | 32   | MaxFeeLE，无符号 LE256 原生币最小单位费用上限声明             |
| 225  | 8    | ResourceLimit u64 LE，系统工作量预算声明；不选择计量表        |
| 233  | 32   | MaxUnitFeeLE，无符号 LE256 每工作量单位费率上限声明           |
| 265  | 20   | Recipient；转账接收方或关闭全部可释放余额接收方               |
| 285  | 32   | 仅 NativeTransfer：AmountLE，无符号 LE256 原生币最小单位金额  |

NativeTransfer 恰好 317 字节；CloseAccount 恰好 285 字节。CloseAccount 没有 Amount 字段，其 Go host `AmountLE` 必须全零，隐藏非零金额不能与同一 raw 对应。关闭使用完整签入目标而不是账户 ID 列表或隐式公共池地址；仍需后续正确钱包签名及账本关闭规则。全部可能影响本候选操作的网络、规则、发起者、代际、nonce、期限、费用预算、类型、目标和金额均在 raw 中；本工具不生成最终签名摘要或实际交易 ID。

## API 与固定拒绝顺序

`EncodeIntent(UnverifiedIntent, Limits) ([]byte,error)`，`DecodeIntent([]byte,Limits) (UnverifiedIntent,error)`。Limits 有 MaxInputBytes / MaxOutputBytes，均正且不超过 317，只可收紧工具工作量，不能作为网络业务参数。Decode 不采用 MaxOutputBytes 限制，Encode 不采用 MaxInputBytes 限制；两者都先验证 Limits 配置。

Encode：LIMIT_CONFIG → VERSION → KIND → LIMIT_OUTPUT → UNUSED_AMOUNT。已知类型计算精确尺寸；未知 Version/Kind 不能静默降级；CloseAccount 的未使用 AmountLE 全零。成功分配新 bytes，不改变输入；全部失败返回 nil bytes。

Decode：LIMIT_CONFIG → LIMIT_INPUT（全部输入长度）→ TRUNCATED（不足 13 字节）→ DOMAIN → VERSION → PURPOSE → ENTRY → KIND → TRUNCATED（不足该类型精确长度）→ TRAILING（超过该类型长度）。在确定完整、合法头和精确长度后逐字段解析。不接受额外尾随、错域/用途/入口、未知类型；失败返回完整零 UnverifiedIntent，不返回部分字段。字段全部为值数组/u64，不保留输入别名。错误消息不包含交易 bytes 或账户内容。

DOMAIN、PURPOSE、ENTRY 是 raw 常量，不提供可变 host 替代值。MaxFeeLE、MaxUnitFeeLE、AmountLE 不经过浮点/十进制 UI 转换，精确保留全部 32 字节。不存在 ReportID/TxID/hash、Sign、Verify、AcceptedTransaction、账户余额变更或 RPC/P2P 入口。

## 集中接续与未完成边界

此载体只解决两个系统操作的逐字节表达，不能代替完整 F2/F3/F6/F8：最终整数宽度、原生/EVM 序列与代际映射、secp256k1 规范签名/恢复与真实地址归属、完整其他交易类型、Gas/资源及费用状态机、最低余额/关闭原子性、可信模拟与状态证明、钱包完整展示绑定和逐笔设备签名、重发/最终回执仍需集中闭合。

签名输入必须覆盖完整业务承诺并与管理登录、节点/共识/报价用途隔离，但具体 hash/prehash/签名 envelope 尚未由本候选选择。不能直接把 SHA256(raw)、ReportID、Ethereum 签名或文本聊天确认当作本链资金授权。输出不用于真实资金、Agent 自动签名或未冻结运行链。

代码、独立字节事实及实际原生结果见后续本批证据。全部旧 186 个产物及依赖保持；完整冻结、专业和 Android/iOS 安全签名继续未完成，Windows 交付取消继续适用。
