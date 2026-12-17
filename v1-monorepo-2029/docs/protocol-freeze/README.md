# 完整协议冻结入口

本目录按 [开发计划 M0.04](../development-plan.md#m004完整协议冻结包) 集中记录 F1–F8 候选、参数与向量。进度权威仍是 [current.json](../progress/current.json)，本目录 [manifest.json](manifest.json) 管理规范版本、LF SHA256、衔接和未决项。用户目标是完成区块链与钱包；当前先闭合核心前置，再按计划实施节点与钱包的共同功能。Windows 交付取消决定继续适用。

## 当前可执行检查

```text
npm run freeze:check
npm run freeze:ready
npm run test:freeze
npm run test:quorum
npm run test:consensus:model
npm run model:consensus:witness
npm run model:consensus:mutations
npm run test:consensus:recovery
npm run model:consensus:recovery -- --mode witness
npm run test:consensus:handoff
npm run model:consensus:handoff -- --mode witness
npm run test:protocol:encoding
npm run vectors:protocol:encoding
```

`freeze:check` 核对八个领域、版本/摘要、本地引用、依赖、衔接和必检记录。`result=passed` 仅表示清单结构和已记录文件一致，必须同时看 `ready`。`freeze:ready` 要求整包声明 frozen 且所有适用项记录齐全；未满足时返回非零，当前预期拒绝。它不执行科学模型、不判断审查人资质，也不生成专业批准。远程 CI 尚未运行，基座仅加入一致性入口；不能把脚本配置算实际 CI 通过。

`test:freeze` 使用标明用途的临时结构样本验证拒绝边界。`test:quorum` 是独立 BigInt 算术模型，范围见 [加权交集论证](weighted-quorum-argument.md)，不会启动实际节点或签名。SafetyCore 的具体命令与覆盖见 [模型 README](../../tests/models/consensus/README.md) 和实际运行报告；单 view、多 view 资源边界、轨迹见证和错误变体各自记录。`model:consensus:explore` 默认包含三个 view 的资源预算，达到预算返回 exit 2 / interrupted；见证重放或单元测试成功不代表整个状态空间通过。

Recovery 的 [单 key 恢复契约](recovery-contract.md)、[独立模型](../../tests/models/consensus/recovery/README.md) 和 [实际记录](../progress/evidence/f1-recovery-2026-10-12.md) 分别保存要求、事件实现与有限结果。模型分开写请求、刷写完成、caller ack、签名、outbox、发送和提交发布；只用本地耐久 outbox 重发原字节。已验证证书、可信父历史、独占 key 与原子存储是明确前提，不是这些模块的实现证明。单 view 两个有限范围探索完成，view 0/1 主范围仍预算中断；实际 fsync、数据库、跨模型组合和完整 T07/T15 未验收。

Handoff 的 [交接契约](handoff-contract.md)、[独立模型](../../tests/models/consensus/handoff/README.md) 和 [实际记录](../progress/evidence/f1-handoff-2026-10-12.md) 限定可信 H0→H1→H2，检查历史旧集合认证结束状态到新集合/规则的资格边界。抽象 `EmitVoteEligibility` 是下一高度资格输出，未实现真实签名、锁、两阶段出块或完整 I03。无成员交集与同 key 改权重分别检查；typed 证明真实性、toy 执行和原子存储仍是前提，F2/F4/F5/F7/F8 实际模块与无限历史信任未验收。结果以固定输入报告为准，不能扩大成完整 T12–T14 或生产链。

## 冻结前必须核对

F2 的 [有界原语草案](encoding-primitives.md)、[参考代码与命令](../../tests/protocol/encoding/README.md) 和 [实际记录](../progress/evidence/f2-codec-2026-10-12.md) 只覆盖无符号整数、bool、bytes/fixedbytes、严格 UTF-8、单层 Option/Enum。Node 固定字节/错误向量与 Python stdlib 独立字节事实均在同一 Windows 主机运行；它们不是 Go/RN/Android/iOS 或真实通信验收。全消息、版本、签名域、身份、nonce/hash/BLS 及专业审查仍未完成，F2 保持 draft。

后续 [Go 原语/Linux 记录](../progress/evidence/f2-go-2026-10-12.md) 已有 Go native 类型及 Linux amd64 ELF 的实际运行分项；不是运行链、手机、真实 P2P 或完整格式验收。新增 [全消息语义目录](encoding-and-identity.md) 与 [机器清单](encoding-and-identity.inventory.json) 集中映射 30 个 P2P 名称、F1 九行及 CI-01–CI-12，全部线格式/字节仍未定义，独立/专业审查未运行；这份目录不能充当冻结后的 serializer schema。

全部领域的规范、参数、合法/非法向量和跨域约束须存在并固定摘要；适用模型/故障/向量有真实结果，未决阻断关闭；专业审查记录需具名、可复核的范围与版本。字段填写和 AI 工程审查不能代替这项审查。发现反例先修规范和模型，再重跑受影响检查。

F1 作者说明与本项目单高度加权候选存在明确差异，详见 [原始来源映射](consensus-source-map.md)。论文全文未取得、换轮活性和恢复/集合交接等未覆盖范围继续保留未完成。当前没有可用链、钱包密钥、资金签名或提交业务。
