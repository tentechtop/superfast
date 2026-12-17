# 网络密钥名称与声明候选

版本 0.1.0，状态 `draft`，M0.04 / F2–F7，2026-10-12。本候选实现节点 Ed25519 fingerprint、BLS keyID 的精确字节与声明签名检查，供完整身份、历史集合与注册设计接续。它不修改旧 F1/F2 已注册固定资料，不是冻结完成、有效注册或钱包账户规范。

## 已实现范围

[keyidentity](../../superfas-node/internal/protocol/keyidentity/identity.go) 复用既有 Borsh 原语和 contextwire 的网络字段类型。`NetworkContext` 只含 networkID32、chainIDLE32、genesisHash32；chainID 是全 256 位无符号 little-endian 数，不截断到 u64。`NetworkFromContext` 只提取这三项，忽略高度、规则、集合、父块。未定义的 networkID/genesis 导出及可信起点仍是依赖；本包不生成创世，不将调用方输入当作已认证网络。

三种密钥角色保持独立：这里的 Ed25519 是节点/声明签署身份，BLS 是共识公钥载体，钱包账户采用后续 F3/F6 定义的 secp256k1/20 字节地址。声明中的 `DeclarerPublicKey` 不能因签名成功就成为 ValidatorID 的链上所有者，也不提供钱包账户或资金授权。没有私钥、KeyGen、签发、注册交易、密钥存储或网络入口。

## 固定布局与命名

共同 header 共 13 字节：ASCII `SFKEYI01` 8 字节、u16LE formatVersion=1、u8 purpose、u16LE suite。全部 payload 使用 Borsh 固定数组或 u64LE；固定数组没有长度前缀，chainID 保持输入的 32 字节 little-endian 表示。suite 是本候选用途专用的固定编号，不是配置选择或可协商算法。

| 类型 | purpose / suite | header 后字段顺序 | 精确总长 |
| --- | --- | --- | --- |
| NodeKey | 1 / 1 | networkID32、chainIDLE32、genesisHash32、Ed25519 public32 | 141 |
| BLSKey | 2 / 2 | 同一网络三元组、MinPK/POP BLS public carrier48 | 157 |
| UnverifiedDeclaration | 3 / 3 | 同一网络三元组、validatorID32、declarer Ed25519 public32、BLS public carrier48、nonce u64LE、activationHeight u64LE | 237 |
| UnverifiedSignedDeclaration | 3 / 3 | 完整上述声明、pure Ed25519 signature64 | 301 |

共同网络字段偏移为 13/45/77。声明 validatorID 位于 109，declarer 位于 141，BLS carrier 位于 173，nonce 位于 221，activationHeight 位于 229；签名从 237 开始。signed carrier 没有第二个 header，不签自身签名字段。完整对象没有隐式 NUL、空白、JSON、hex、native struct padding 或尾随字节。

`NodeFingerprint` 返回 `SHA256(完整141字节NodeKey)`；`BLSKeyID` 返回 `SHA256(完整157字节BLSKey)`。均为单次 SHA256、原始32字节输出，不增加前后缀、不反转、不截断。网络三元组、用途、版本、suite、完整公钥载体因而都进入摘要；密钥名称不依赖 view/高度/投票子集。它们只命名规范载体，不验证公钥、PoP、所有权或历史成员。零公钥载体也可规范编码及命名，密码学入口须拒绝不合法 key。nonce、激活高度和 validatorID 全部签入声明，但它们不是 keyID preimage；validatorID 只是待认证32字节声明值，未自行选定其分配、复用或派生算法。

摘要算法沿用现有 [命题 ID 候选](consensus-identity-v1.md) 使用的 SHA256 标准库。若候选未来修订域、算法、用途或 suite，须修改版本、向量和全部调用方；没有 unknown tag 回退、旧链互联、通用签名或 JSON 路径。

## 声明签名与严格公开点候选

`VerifyDeclarationSignature(signed, expectedNetwork, limits)` 首先重新编码完整237字节声明，核对调用方提供的全部网络三元组，然后检查公开点 profile 与 pure Ed25519 签名。实际等式由 Go1.24.6 `crypto/ed25519.Verify` 执行；不使用 Ed25519ctx、Ed25519ph、预先 SHA256 的 message、另一个应用消息或零错误回退。[Go 固定版本源码](https://raw.githubusercontent.com/golang/go/go1.24.6/src/crypto/ed25519/ed25519.go) 区分纯变体与 ctx/ph；应用 header 不是算法 ctx 参数。

[edpoint.go](../../superfas-node/internal/protocol/keyidentity/edpoint.go) 是独立的公开数据数学检查候选：按照 [RFC8032 §5.1.3/5.1.4](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.3) 解压 Edwards25519 点，拒绝 y≥p、无平方根、负零非规范编码；声明公钥要求非 identity 且 `[L]A=identity`，签名 R 要求规范且 `[L]R=identity`，R 可为 identity；S 要求整数 `<L`。prime-order 准入是此候选额外的显式限制，不冒称 RFC 强制规定，不仅凭标准库验签就声称 key 准入安全。

检查只处理精确32字节公开数据，固定 p/d/L、253位 scalar，使用变时 big.Int 与 complete affine Edwards 加法；不用于秘密数据或签名，不推荐为生产跨平台密码学提供方。数学实现的专业审查、替代成熟公开点提供方及性能资源策略仍未完成。本包没有可将 nil 结果转为 `ValidKey / ValidQC / TrustedOwner` 的导出类型。

nil 仅证明这份声明通过当前严格公开点候选及纯 Ed25519 等式。BLS 点/PoP 仍由 [现有隔离验证模块](bls-certificate-native.md) 独立检查原始48字节公钥和标准PoP；不会把带网络前缀的 keyID 作为PoP消息，也不会把PoP当作网络、nonce或权益归属证明。声明签名无法验证 ValidatorID 归属、当前反重放nonce、批准生效高度、密钥轮换、冻结/退押责任、唯一权益或委托映射。这些必须来自后续可信历史及 F4/F5/F7 规则，缺失时继续保留未完成。

## 错误、复制与资源边界

API 只有固定数组和值类型；Decode 复制所有字段，Encode 输出各次独立。失败返回 nil bytes 或类型零值，所有路径须处理 error。只读并发支持，调用方对输入bytes同时修改不在约定内。`Error.Code` 不输出 key、签名或传入内容。

`DefaultLimits()` 的输入/输出均为301字节；正值且只可收紧。这是本组件固定对象预算，不是协议验证者数量限制。Decode 在读字段前依次检查配置、输入预算、最短header、domain、version、purpose、suite、精确总长；截断、尾随、未知版本/tag/suite均拒绝。Encode 在分配对象前检查配置、输出预算、version；验证先处理编码错误，再网络、declarer点、R点、S边界、签名等式。语法入口故意允许密码学无效签名和BLS载体，因为输出全部是 Unverified 声明。

## 独立向量与实际结果

[key-identity-v0.1.json](../../tests/vectors/encoding/key-identity-v0.1.json) 固定15份规范字节/hash/声明正负资料与10份公开点资料。独立 [Python参考](../../tests/vectors/encoding/key_identity_reference.py) 用标准库字节/hash/整数数学及已有 bundled cryptography50.0.2；生成期望前核对 [RFC8032 §7.1](https://www.rfc-editor.org/rfc/rfc8032.html#section-7.1) 公开 TEST seed 的空消息字面公钥/签名，不读取真实key，不执行或导入Go，不新增生产依赖。生成仅允许一次 `--generate`，正常执行读取固定资料并输出实际事实。

向量包含最高chainID位、完整u64、改变网络/nonce、签名bit、非规范S、identity伪造、负零R、误签SHA256 digest，以及签名合法但BLS为零/validatorID未认证的授权边界。公开点包含标准base/RFCkey、identity两种用途、低阶、prime+order-two混合点、y=p及不在曲线。Go另外检查全部短前缀、header/tag/suite、字段变更、资源优先、复制及只读并发。

实际命令、源码/ELF/提供方摘要及结果见本批 [keyidentity native report](../progress/evidence/f2-identity-wallet-2026-10-12/keyidentity-native.json) 和 [Python初始生成报告](../progress/evidence/f2-identity-wallet-2026-10-12/keyidentity-python-generation.json)。新组件 Go 7项命令全部0，实际Linux运行8个顶层/45个PASS名称，无FAIL/SKIP，8项来源摘要稳定；Python15资料/10公开点通过。Go只构建Linux ELF并在现有WSL运行此新组件，未恢复Windows目标/打包/安装。与钱包业务、完整协议冻结、历史PoP激活和实际P2P通信的联调仍分别未完成；组件验证不能代替专业安全、原生平台和资金授权门槛。
