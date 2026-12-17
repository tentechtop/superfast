# F2 完整消息布局工作稿 0.1.0：签名者位图子集

日期 2026-10-12，状态 `draft`。本文件开始集中证书的完整布局工作，但**当前只定义签名者位图和权重算术子集**；没有完整 QC/DECIDE/P2P 消息。旧 57 份登记源不修改，F1–F8 与独立/专业审查继续未完成，不接入生产签名/共识/资金。

依据：[统一规范 §4](../protocol-v1.md#4-共识状态机的冻结要求) 已要求签名者索引/位图、从完整生效集合读取权重，严格 `3Y > 2W`；[F1 候选 §2/3](consensus-state-machine.md) 要求唯一成员/公钥别名不重复计权，全体包括离线者在分母；[P2P 基线](../p2p-baseline.md) 区分单帧资源限制与无固定验证者人数上限。此处选择 canonical bitmap 的工程候选，不改变已确认阈值、票权或离线原则。

## 1. 位图与集合上下文

输入为调用方提供的某高度**完整生效历史集合**，以及 [ContextCandidate](encoding-layouts-v1.md) 的全部固定上下文。成员 ID/KeyID 本候选暂用 32 字节 opaque 标识；不选择它们的生成算法或 BLS 公钥编码。成员按 ID 的原始字节字典序升序排序，索引从 0 开始，不按本地收到顺序、在线状态、权重大小或签名到达顺序重排。

设全体成员数 N>0，位图 B=`N//8 + (N%8 != 0)` 字节。第 i 个成员使用 bitmap[i//8] 的 bit(i%8)，低 bit 先用。最后字节超出 N 的 padding bit 必须为 0。不能根据最高实际 signer 缩短位图；即使没人签，仍有恰好 B 个零字节。不同成员输入次序/选择次序应给出相同字节，重复选择与未知成员拒绝。

这是嵌套的 Borsh bytes 字段：**u32LE 字节长度 B + 恰好 B 字节**，不是 N、signer 数或集合总权重的前缀。调用方显式提供 maxWireBytes，包含 4 字节前缀，本参考工具允许 5..16388（既有 Borsh collection 硬帽 16384+4），只能收紧预算，不放宽旧原语硬帽。复用已有 [Go Borsh](../../superfas-node/internal/protocol/borsh/codec.go) 的 bytes 入口；没有 JSON/可变 schema 回退。它还不是完整证书或带明确 version 的网络帧；生产外层消息/版本/命题/签名及集合证明布局必须另行闭合。

Go [quorumbitmap](../../superfas-node/internal/protocol/quorumbitmap/bitmap.go) 的 Snapshot 保留值复制 Context，成员与权重私有拷贝；EncodeSelection/Tally 要求期望 Context 完全相同，拒绝另一 network/chain/genesis/height/rules/set/parent。此检查只防止混用调用方已有上下文，**没有计算或认证 setDigest 与输入成员/权重的关系**。真正集合必须由可信创世/父最终证明和链上转换规则确定；不能让对端自报列表调用构造器后就成为可信历史集合。

## 2. 唯一权重与算术

构造器拒绝空集合、nil/零/负权重、重复成员 ID、相同 KeyID 分配多个成员 ID。KeyID 相等检测仅检查已提供标识，不验证 BLS 点、公钥别名编码、PoP 或 keyID 推导；实际注册路径须先规范化/验证公钥并证明身份和有效权益归属。

成员权重由快照输入固定，不从位图或证书读取，不随在线/参与/签名次数变化。总 W 累加全体成员；Y 只加置位的唯一成员权重；返回 `MeetsWeightThreshold := 3*Y > 2*W`。恰好 2/3=false，空 signer 选择 Y=0=false；一个成员持有超过 2/3 的真实有效质押可满足权重条件，不附加人数阈值。

本离线算术输入采用复制的正 big.Int，精确乘加；它不是账户/质押账本金额的 wire 位宽或资金实现，也不冻结经济上限。F4 必须证明同一笔自有/委托权益在集合中只计一次；此构造器无法从两个不同伪造 stake 归属中发现“其实是同一笔钱”。输入完整/唯一权益和相同历史状态是明确前置，不能从 ID/KeyID 唯一推导本金唯一。

返回 Summary 的 Total/Selected 均新分配，调用方修改不能改变快照。MeetsWeightThreshold=true 不验证签名、成员资格、集合来源、安全投票、QC1/QC2 关联、锁、EXIT/恢复或 HotStuff-2 FinalProof，不能称为合法 QC 或最终确认。既有 [三命题 ID](consensus-identity-v1.md) 与此位图分别定义身份和证明成员子集；本批未把两者拼成可接受证书。

## 3. 预算和拒绝顺序

顺序为：缺失/零值 Snapshot→SNAPSHOT；期望上下文不符→CONTEXT；预算不在 5..16388→BUDGET；完整位图+前缀超过预算→LIMIT。编码随后按选择次序拒绝 UNKNOWN_MEMBER/DUPLICATE_MEMBER，失败返回 nil。解码先拒绝 wire 超预算 LIMIT，再执行 Borsh 的长度/截断/尾随/容器预算检查；精确 B 不符→SIZE，非法 padding→PADDING。错误返回整个 Summary 零值，不能把部分 Y 当成功；Borsh 错误保留其原类型/代码。

ceil 通过整数除法/余数计算，不先做 N+7，预算比较使用 uint64，避免 int/u32 乘加回绕。单对象 Borsh u32 长度/资源预算不是验证者总人数上限。大集合/证书必须有完整分片/重组/对象承诺方案；本批尚无该路径，预算不足明确拒绝，不缩小分母、忽略成员或假称成功。这里的 maxWireBytes 是离线测试/组件输入，不自行成为所有网络链参数；生产限制与生效版本归 F2/F7 集中冻结。

## 4. 验收范围

[固定资料](../../tests/vectors/encoding/quorum-bitmap-v0.1.json) 与 [Python 参考](../../tests/vectors/encoding/quorum_bitmap_reference.py) 独立提供规范位图字节/全部总量/所选权重及严格阈值；[Go tests](../../superfas-node/internal/protocol/quorumbitmap/bitmap_test.go) 直接核对固定字节、边界和错误。覆盖非均匀质押/离线分母、恰好/超过 2/3、超过 u64/u128 的算术样本、重新排序/拆分相同总质押、重复成员/key/选择、跨上下文、padding/长度/预算、复制及只读并发。

独立工程及具名专业审查 not_run，作者自核不接受候选。实际 Linux ELF、Python、错误敏感性、源码/raw/向量与登记摘要见 [本批证据](../progress/evidence/f2-bitmap-2026-10-12.md)。完整 BLS suite/DST/PoP、QC1/QC2/TC/完整 DECIDE、F1 协调修订、全部 P2P 消息/真实收发、F3–F8、native Linux compiler/race/RN/Hermes/Android/iOS/钱包资金继续未完成。Windows 目标/交付/工具链安装继续取消。
