# 账户签名恢复与完整封装候选

版本 0.1.0，draft，M0.04 / F2–F3–F8，2026-10-12。仅隔离 `tests/protocol/account-proof-candidate`：复用旧 accountwire，验证公开固定资料的真实 secp256k1 签名和 sender 地址。本文固定的是该实验候选，不选择生产签名 suite、派生/设备密钥、原生/EVM 反重放映射或已接受交易格式，不改节点依赖和运行入口。完整冻结、资金授权、安全及专业门槛继续适用。

依据 [统一规范](../protocol-v1.md)、[账户规则](accounts-transactions-v1.md)、[unsigned 载体](account-wire-candidate.md)和[钱包权限](wallet-admin-agent-rules.md)。sol 的完整消息后验签分层可参考，其 Ed25519/Base58 地址、首签名交易 ID 与本机 TTL 不复用；不读旧网或真实密钥。

## 固定候选字节

整数头使用 Borsh little endian；签名标量为 big endian。候选版本 u16=1，suite u16=1（本候选 secp256k1 / recoverable low-s / legacy Keccak-256），不接受未知值或其他格式回退。

`SigningDigest = Keccak256("SFTXSIG1" || u16(1) || u16(1) || u32(len(raw)) || raw)`。

`envelope = "SFTXSEN1" || u16(1) || u16(1) || u32(len(raw)) || raw || rBE32 || sBE32 || yParityU8`。

`CandidateTxID = Keccak256("SFTXID01" || envelope)`，仅候选完整字节标识，不表示广播、纳入、费用或最终确认。

三个 ASCII domain 各 8 字节且互不相同。raw 必须通过既有 accountwire 的完整严格解码，NativeTransfer=317 字节、CloseAccount=285 字节。header=16、signature=65，因此完整 envelope 恰为 398 或 366 字节，无额外字段、尾随、DER、Ethereum RLP、personal_sign、EIP-712 或 27/28/EIP-155 v 的兼容回退。网络、规则、sender、nonce/代际、高度、费用与具体 payload 已在 raw 中，任何改变须用新的完整签名，不以 RPC 旁带说明补齐。

公开 secp256k1 公钥使用无压缩 65 字节 `04 || XBE32 || YBE32`。候选地址为 `Keccak256(XBE32 || YBE32)` 最后 20 字节，必须与 raw.Sender 完整相等。只证明这个公开地址与签入字节的密码学控制关系，不认证链上账户/规则、身份历史、nonce/余额或用户本笔确认。

要求 `0 < r < N`、`0 < s <= floor(N/2)`，`N = fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141`；yParity 仅 0/1。必须拒绝 high-s 而非自动正规化。恢复采用 x=r、指定 y parity 的点，无法恢复拒绝；不接受 compact header 的压缩标记或 2/3 的 x-overflow recovery 分支。

Decred 的 [RecoverCompact 源码](https://github.com/decred/dcrd/blob/dcrec/secp256k1/v4.4.0/dcrec/secp256k1/ecdsa/signature.go)作为隔离 provider 适配依据；其 compact 形式必须由本候选严格 r/s/parity 检查后转换。Keccak 使用 [Go x/crypto legacy 实现](https://github.com/golang/crypto/blob/v0.33.0/sha3/hashes.go)。[EIP-2](https://eips.ethereum.org/EIPS/eip-2)说明 Ethereum 交易的 low-s 要求，不能由此推定本候选就是 Ethereum 交易或完整 EVM 兼容。

## API、拒绝顺序与权限

`Limits{MaxEnvelopeBytes int}` 是工具预算，正且不超过 398，只可收紧。`VerifyEnvelope([]byte, Limits) (Match,error)`：

`LIMIT_CONFIG → LIMIT_INPUT → TRUNCATED(<16) → DOMAIN → VERSION → SUITE → RAW_LENGTH(非285/317) → TRUNCATED(完整长度不足) → TRAILING → INTENT_<旧解码错误> → R_RANGE → S_RANGE → HIGH_S → RECOVERY_ID → RECOVERY → SIGNER_MISMATCH`。

先限定长度及头，再解码完整 raw，之后才做真实密码学恢复；错误为固定 code，不带 raw、地址或 provider 原文。失败返回整个零 Match。没有任意 `Sign(bytes)`、私钥、签名许可、余额更改或网络提交 API。

`SigningDigest(raw []byte) ([32]byte,error)` 只接受旧解码器严格限定的完整 unsigned raw，失败零 digest，错误 `INTENT_<旧解码错误>`。计算公开签名输入并不授予签名动作。

成功 Match 使用私有字段，零值不能代表成功；`Snapshot() (Snapshot,bool)` 返回复制的完整 envelope、公开公钥/签名、原 intent、digest 和候选 ID，不能通过外部构造获得成功 Match。复制值可再次复制，不授予真实签名或提交权限；输入、结果和各次 Snapshot 之间不能保留可变 slice 别名。

## 验收与集中未完成

锁定隔离 Go provider 及许可证/实际加载源码，独立 Python 生成完整公开签名 envelope/digest/地址/ID；覆盖有效转账/关闭、所有被签字段改变、不同公开 key、标量 0/N/high-s、parity、header/用途/长度/尾随/全部 prefix、旧 raw 拒绝优先级、预算先于解析/密码学、失败零值与复制。固定 literal 公钥/地址/Keccak 锚验证数学方向；不使用真实秘密，不生成无用海量案例。

root 实际构建 Linux amd64 ELF 并在既有 WSL 执行新模块，进行独立工程审查及原始流/源码/provider/ELF/向量关联；未运行的 Android/iOS、设备安全签名、真实通讯/账本、完整专业审查分别保留未完成。旧 201 产物不改，Windows 交付不恢复。

生产地址/派生、签名 suite/hash/envelope、原生/EVM nonce/代际、所有交易类型、账户费用关闭、可信模拟及详情、设备本笔签名/耐久提交仍待集中闭合。隔离 Match 不是 AcceptedTransaction、SignPermission、SimulationSuccess 或 AppliedState。
