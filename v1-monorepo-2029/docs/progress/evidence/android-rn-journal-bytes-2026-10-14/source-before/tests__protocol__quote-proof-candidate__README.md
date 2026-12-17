# 完整报价 BLS 公开验签适配候选

版本 0.1.0，draft，F6 / M0.04。此目录是独立 Go module，复用旧 PoP `VerifiedKey` 和完整 `quotewire`，不改变节点依赖或旧候选。它没有签名器、密钥生成、P2P 接收、链运行、报价池、风险引擎或真实资金入口；选用旧 MinPK POP 验证器是离线工程候选，不决定生产报价签名 suite。

## 候选签名事实与 key 名称

单个已 PoP 验证的 MinPK 公钥验证完整规范 `SFQUOTE1` 报价声明原始字节。签名附件必须正好 96 字节，复用标准 `BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_` signature DST；PoP 使用旧验证器独立的标准 proof DST。这里不签 `ReportID`，不 prehash，不另外加网络前缀，不接受任意已验签标志。API 只接单个 PoP 已验证 key，不接多 key / signers 列表，不运行多 key 聚合流程；它不区分签名材料的数学等价生成来源。用途隔离来自完整消息的 `SFQUOTE1`、formatVersion 和 reportPurpose，以及独立报价 key 名称。

`QuoteKeyID` 候选为下列完整 165 字节 Borsh 编码的 SHA256 原始 32 字节摘要：

| 偏移 | 字段                                  | 宽度 |
| ---- | ------------------------------------- | ---- |
| 0    | ASCII `SFQKEY01`                      | 8    |
| 8    | formatVersion = 1，u16 little-endian  | 2    |
| 10   | quoteKeyPurpose = 1，u8               | 1    |
| 11   | quoteKeySuite = 1，u16 little-endian  | 2    |
| 13   | networkID                             | 32   |
| 45   | chainIDLE                             | 32   |
| 77   | genesisHash                           | 32   |
| 109  | ReporterKeyVersion，u64 little-endian | 8    |
| 117  | 已 PoP 验证的规范 MinPK G1 公钥       | 48   |

suite = 1 属于本候选的独立 namespace，只描述上述 MinPK POP 候选；不是旧 `keyidentity.BLSSuite` 的数值或生产注册方案。此名称刻意不复用旧 `BLSKeyID`、节点 Ed25519 身份或钱包地址。ReporterKeyVersion 是签名绑定的声明，与调用者的 expectedKeyVersion 精确匹配；该匹配不证明历史轮换、当前版本或报价资格。

## API 和固定错误顺序

`Limits.MaxReportBytes` 必须为正且不超过 541，只能收紧本工具预算，不成为生产网络的报告资源规则。`VerifyRaw` 接收完整 raw、调用者 expectedNetwork 三项、expectedKeyVersion、不可由调用者伪造内部状态的旧 `verify.VerifiedKey`、signature 和 limits，按以下顺序检查：

1. `LIMITS`：非法工具预算。
2. `RESOURCE`：raw 超过收紧预算。
3. `SIGNATURE_LENGTH`：附件不是 96 字节。
4. `REPORT`：完整严格 `quotewire.DecodeReport`，组件错误保留于 `Unwrap`。
5. `NETWORK`：声明 networkID / chainIDLE / genesisHash 与调用者假设不同。
6. `KEY_VERSION`：声明 ReporterKeyVersion 与调用者假设不同。
7. `UNVERIFIED_KEY`：零或未 PoP 验证 key。
8. `KEY_ID`：声明 ReporterKeyID 与专用 QuoteKeyID 不同。
9. `SIGNATURE`：旧单键标准 POP 原始完整消息验证失败，组件错误保留于 `Unwrap`。

固定 key 名称编码的不可达组件异常为 `KEY_NAME`；旧 verifier 初始化不可达异常为 `BACKEND`，均失败返回零值。长度检查先于有界复制、编码和曲线工作。之后一份私有 raw 快照同时用于解码、报告 ID 和 pairing；返回内容不会因调用者稍后修改输入而改变。调用者不得在复制时并发修改输入 slices。

成功仅返回私有不可变状态的 `CryptographicMatch`；`Report()` 仍返回 `quotewire.UnverifiedReport`，`ReportID()`、`QuoteKeyID()` 返回固定数组值副本。零 match 的全部 getter 为 `UNINITIALIZED_MATCH` 与各自零值。所有失败均返回零 match。独立 `QuoteKeyID(network, keyVersion, VerifiedKey)` 也拒绝零 key，且失败返回零 ID；没有裸 key 旁路。

## 仍未认证的事实

caller expectedNetwork / expectedKeyVersion 只是输入假设。PoP 不证明所有者、验证者注册、同一笔质押、历史生效、市场报价资格、来源正确、报价真值、时间或区间有效。零价格、极端精度、倒序声明高度、None 发布时刻等语法声明可获得匹配签名事实，不能据此变为可接受报价。

完整历史资格、轮次与 nonce、防重放、有效质押快照及完整分母、覆盖率、恰好半数处理、时效、断源恢复、链确认、风险生效顺序仍须集中冻结并实现。此类型不是 AcceptedReport、ValidPrice 或共识最终确认；不得把本目录的成功结果直接交给质押加权中位数或永续风险输入。

独立固定合成公开测试材料与实际 Linux 原生验证结果由本批主证据记录；不使用真实私钥、签名者服务、外部 API 或钱包资金。完整 F1–F8、具名专业审查及 Android/iOS 全链能力仍未完成，Windows 交付取消继续适用。
