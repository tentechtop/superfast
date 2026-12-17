# F2 固定上下文与三命题布局候选 0.1.0

日期：2026-10-12，状态 `draft`。仅提出 CI-01/02/11 中显式 chainID 的上下文，以及 PREPARE/COMMIT/EXIT 的规范 preimage 子集。实现为 [Go contextwire](../../superfas-node/internal/protocol/contextwire/context.go)，复用既有 Borsh 原语；没有 hash、签名、BLS、真实证书、传输帧或运行链。完整 F1–F8、独立/专业审查门槛保持未完成。

此处的宽度/域/tag 是开发者候选，不冒充已批准协议参数。它另名为 ContextCandidate，不暗改已固定的 [F1 C_H/P1/P2](consensus-state-machine.md#3-上下文内容和证书)、[语义目录](encoding-and-identity.md) 或已有模型输入。只有完整冻结、跨域/原生/实际路径与适用审查完成后才能接入业务。

## 1. 精确字节

Borsh struct 按下表顺序串联 fixed byte arrays 与无符号整数。固定数组没有长度前缀，u16/u64 为小端；没有 JSON/string、动态容器、自动字段排序或隐式 padding。Magic 为恰好 8 个 ASCII 字节 `SFCPRE01`（hex `5346435052453031`），用于本候选 preimage 命名空间，不是 P2P dispatch ID、网络帧头或 BLS suite/DST。

| 偏移 | 字段                                | 字节/编码                            |
| ---- | ----------------------------------- | ------------------------------------ |
| 0    | magic                               | fixedbytes(8)                        |
| 8    | formatVersion                       | u16LE，仅 1                          |
| 10   | purpose                             | u8：PREPARE=1、COMMIT=2、EXIT=3      |
| 11   | networkID                           | fixedbytes(32)，本候选不指定生成算法 |
| 43   | chainID                             | 恰好 32 小端字节的无符号 256 位值    |
| 75   | genesisHash                         | fixedbytes(32)                       |
| 107  | height                              | u64LE                                |
| 115  | rulesDigest                         | fixedbytes(32)                       |
| 147  | setDigest                           | fixedbytes(32)                       |
| 179  | parentHash                          | fixedbytes(32)                       |
| 211  | view（前两命题）/targetView（EXIT） | u64LE                                |
| 219  | blockHash（前两命题）               | fixedbytes(32)                       |
| 251  | prepareID（仅 COMMIT）              | fixedbytes(32)                       |

共同上下文自身 200 字节，连 magic/version/purpose 为 211 字节。PREPARE 恰好 251 字节、COMMIT 恰好 283 字节、EXIT 恰好 219 字节。六个 32 字节上下文字段和块/命题 ID 是不解释来源的容器；固定 32 字节候选不等于已选择 SHA256、Keccak 或任何 hash 算法，不能截断其他 hash 的输出以凑长度。

Go Context 使用 [32]byte、Height/View/TargetView 使用 uint64，ChainIDLE 的字段名明确小端容器。调用者从数值转换时须精确检查 0..2^256-1，不先经浮点数；本 codec 不提供文本/BigInt/JSON 转换入口。typed Go 字段不授权将不适用的外部值窄化或取模。

## 2. 命题和证明

PREPARE 只携带候选上下文、view、blockHash；其未来 qc1ID 必须对完整规范命题按选定 hash/域规则求值。不同 signer 子集/聚合签名不能改变同一命题的身份，故不在本布局内。COMMIT 绑定对应 prepareID、相同上下文/view/块；输入任意 32 字节 prepareID 只完成语法编码，不能证明它确实来自对应 QC1。

EXIT 只表示目标 view 的规范字段；它不编码本地超时事件、TC signer 附件或 STATUS。PROPOSE、STATUS、证书、完整 DECIDE、P2P 30 消息、账户/钱包等布局仍未定义，不能用这三个目的 tag 接受它们。

## 3. 失败与所有权

编码要求显式 Version=1，零值版本和未知版本拒绝，不猜默认。三组强类型 API 分别 Encode/DecodePrepare、Commit、Exit；指定 Decode 函数只接受对应目的，没有通用未知类型回退。

解码错误优先序：输入超过 283 → LIMIT_INPUT；不足 11 → TRUNCATED；magic 不符 → DOMAIN；version 不符 → VERSION；purpose 不符 → PURPOSE；不足该对象精确长度 → TRUNCATED；超出该长度 → TRAILING。检查完整对象以后才解码字段；失败返回零值与错误，不返回部分上下文。283 是本固定子集最大长度，不是生产网络帧或验证者人数上限。

此候选允许所有固定位宽的位模式，包括 zero networkID/chainID/height/targetView/ID；这只说明可编码，**不是合法网络、合法高度、有效 EXIT 或有效票**。注册配置、可信父历史、view 入口、Safe1/锁/阶段、prepareID对应证据、唯一权益、签前耐久与资金权限均须另行验证，不能由 decoder 代替。

输入/输出不共享可变存储；Context 和三个命题按值保存数组/整数，解码逐字段复用 Borsh 并复制。原语调用数和宽度固定，没有远端 schema/递归/动态长度分配。不承诺外部并发写入安全或 race 验证。

## 4. 验证与保留门槛

[固定资料](../../tests/vectors/encoding/context-v0.1.json) 仅为离线 JSON fixture，hex 提供独立期望字节；[Python 参考](../../tests/vectors/encoding/context_reference.py) 用标准库整数、struct 与字节切片验证，不导入 Go/Borsh或使用 Go 输出作真值。Go 直接 decode 固定 hex、encode 与固定 hex 比较，另核对所有截断、未知域/版本/目的、尾随/巨大输入、字段顺序/改变及存储所有权。

本候选独立工程及具名专业审查未完成，不能接入运行链、钱包签名或认证通信。本批使用已有 Go 仅构建 Linux ELF，在既有 WSL 实际测试；Windows 目标/打包/工具链安装继续取消。原生 Linux compiler/race、RN/Hermes/Android/iOS、实际网络和完整消息/密码学/跨域验证如未运行继续 not_run。实际证据与源码绑定见 [本批记录](../progress/evidence/f2-layout-2026-10-12.md)。
