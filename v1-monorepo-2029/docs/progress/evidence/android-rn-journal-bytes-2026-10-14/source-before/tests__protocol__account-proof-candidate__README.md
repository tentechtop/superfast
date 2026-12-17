# 账户完整封装签名恢复候选

隔离模块 `superfast.local/node/account-proof-candidate`，版本 `0.1.0`，draft。仅验证公开固定数据的 secp256k1 签名和完整 unsigned account intent 的 sender 对应关系，规范见 [候选规则](../../../docs/protocol-freeze/account-proof-candidate.md)。此模块不由运行节点或钱包入口加载，不选定生产地址、派生、签名 suite 或交易格式。

依赖锁定 Decred `secp256k1/v4 v4.4.0`、`x/crypto v0.33.0` 和其 `x/sys v0.30.0`，通过独立 `go.mod/go.sum` 管理；现有节点模块仅以本地 replace 提供旧 `accountwire` 与 Borsh 编码器，不修改其依赖。实际 provider 源码、许可证、加载关联和 Linux 编译/运行结果由本批证据记录。

`SigningDigest(raw)` 首先严格解码原 unsigned 载体，再计算 `Keccak256(SFTXSIG1 || u16(1) || u16(1) || u32(len(raw)) || raw)`。所有整数使用旧 Borsh primitive 入口。`VerifyEnvelope(envelope, Limits)` 先限制完整长度与预算、校验头和精确 raw 长度，再严格解码 raw；要求 r/s 在 secp256k1 范围内且 s 不超过半阶，parity 仅 0/1，然后恢复 x=r 分支的未压缩公钥，验证签名并检查公钥 Keccak 地址与 sender 相同。

拒绝顺序固定为 `LIMIT_CONFIG → LIMIT_INPUT → TRUNCATED(<16) → DOMAIN → VERSION → SUITE → RAW_LENGTH → TRUNCATED(完整宽度不足) → TRAILING → INTENT_<旧错误> → R_RANGE → S_RANGE → HIGH_S → RECOVERY_ID → RECOVERY → SIGNER_MISMATCH`。错误只保留固定 code，失败返回整个零 Match；不自动正规化 high-s，不接受 DER、27/28/EIP-155 v、压缩标记、2/3 overflow 分支或格式回退。

成功 `Match` 的状态私有，只能通过恢复校验获得。`Snapshot()` 复制完整 envelope，其他字段为值类型；输入、各次 Snapshot 与复制的 Match 均不暴露可变内部状态。候选 ID 是 `Keccak256(SFTXID01 || envelope)`，不代表广播、纳入、费用或最终确认。

本模块没有 Sign、私钥、资金许可、余额与 nonce 检查、账户激活、账本、网络提交或设备密钥 API。公开密码学匹配不认证当前规则、账户历史、余额或用户逐笔确认；不是 AcceptedTransaction、SignPermission、SimulationSuccess 或 AppliedState。Android/iOS 与设备安全签名不由 Linux 验证推定通过；完整冻结、安全及专业审查仍为前置条件。
