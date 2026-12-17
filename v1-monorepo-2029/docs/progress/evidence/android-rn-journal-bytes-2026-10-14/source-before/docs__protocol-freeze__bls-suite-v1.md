# F2 BLS 验证套件候选 0.1.0

日期2026-10-12，状态 `draft`。遵循已确认的 BLS12-381/持有证明方向，提出验签接受套件；**没有实现 BLS、冻结密码学库或通过独立/专业审查**。旧62固定产物不修改。节点、钱包和管理端不得因这份材料开始签票/认定链或资金成功。

## 1. 精确候选和层次

| 项                               | 本候选                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| 签名变体                         | minimal-pubkey-size；公钥 G1、签名/PoP G2                                                 |
| 公钥/签名/PoP载体                | 规范压缩公钥48字节、签名96字节、PoP96字节；确切点编码与互操作负向向量尚待闭合             |
| BLS签名/hash-to-curve DST        | ASCII `BLS_SIG_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_`                                       |
| PoP/hash-public-key-to-curve DST | ASCII `BLS_POP_BLS12381G2_XMD:SHA-256_SSWU_RO_POP_`                                       |
| 共识 message                     | 完整规范 PREPARE/COMMIT/EXIT preimage 原始字节，不用hex/JSON，不替换成prepareID或commitID |
| PoP message                      | 标准套件规范公钥字节；网络/所有者/权益归属由注册交易和历史集合另行绑定                    |
| 升级/未知值                      | 候选 certificate suiteTag=1/version=1，其他tag/version拒绝，不退回 BASIC/AUG/通用验签     |

以上以固定 [BLS draft-07 §2.1/3.3/4.2.3](https://www.ietf.org/archive/id/draft-irtf-cfrg-bls-signature-07.txt) 为依据；该文本仍是 Internet-Draft。本项目提出 raw application preimage 和套件标识绑定方式，不能说成论文已定义 Superfast 的签名协议。MinPK 为控制集合中的公钥载体体积的候选，不附带性能结论。应用 magic/version/purpose/network 和 BLS DST 属于不同层；[命题 SHA256 ID](consensus-identity-v1.md) 的作用仍为关联命题，不自动成为 BLS prehash。

两个 DST 只使用其 ASCII 字节，没有结尾 NUL/换行或本地自定义拼接。不得将 networkID 加入标准 PoP 内容后继续称其为同一标准 PoP。KeyGen 的 IKM来源、salt/key_info、密钥隔离/保管/轮换与签前耐久规则仍需 F7/F8 集中定义；本批不自行选择旧库默认salt或生成密钥。缓存 PoP 必须绑定规范公钥、suite及已验证事实，网络注册/历史生效状态独立检查，不能只保存一个任意布尔“已验证”。

## 2. 必须同时通过的检查

未知库或 PairingCheck=true 都不能直接成为 ValidQC。需要：规范且完整的载体、可信历史上下文/集合来源、唯一成员和权益、公钥规范解析/合法曲线/正确子群/非identity、每个选中key有效PoP、规范唯一位图、完整集合的严格权重、合法签名点和正确套件/完整message验签；QC2还需对应QC1独立通过及相同上下文/view/块/prepareID。

空signer、缺失/错误PoP、identity公钥/签名/聚合公钥、非规范编码、非法点/子群、重复规范key、公钥或权益来源未知、上下文不符、权重恰好2/3、任一阶段验签失败均拒绝或保持依赖未完成。不得清空离线分母、复用另一网络/用途的证书或因签名过了跳过原生执行/FinalProof。

FastAggregateVerify仅用于已核验PoP的同一完整message。STATUS各人的锁/证明内容不同，必须按其实际内容分别认证或采用适合不同消息的完整验签；不能把STATUS附件当共同EXIT签名，不能替代F1换轮/最高锁规则。完整流程与待验矩阵见 [证书契约](complete-certificates.md)。

## 3. 固定Go库源码的实际发现

本批比较的是特定版本源码，**没有选为生产依赖、没有构建/执行/审计这些库，也不评价最新版本或所有平台**。源码URL/raw摘要见 [sources.json](../progress/evidence/f2-bls-2026-10-12/sources.json)。

| 核对版本             | 已读取的一级证据                                                                                                                                                                                                                                                                                                                                                                                                        | 对本候选的影响                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| CIRCL v1.6.1         | [BLS源码](https://raw.githubusercontent.com/cloudflare/circl/v1.6.1/sign/bls/bls.go) 仅声明BASIC，固定NUL域；[go.mod](https://raw.githubusercontent.com/cloudflare/circl/v1.6.1/go.mod) 为go1.22.0                                                                                                                                                                                                                      | 现有sign/bls接口不能直接充当要求的PoP套件；不把VerifyAggregate冒充具备注册PoP前置的FastAggregateVerify                                              |
| gnark-crypto v0.19.2 | [HashToG2](https://raw.githubusercontent.com/Consensys/gnark-crypto/v0.19.2/ecc/bls12-381/hash_to_g2.go) 接受DST，EncodeToG2不适合作random oracle；[PairingCheck](https://raw.githubusercontent.com/Consensys/gnark-crypto/v0.19.2/ecc/bls12-381/pairing.go) 明确不检查子群，并在MillerLoop中跳过infinity；[go.mod](https://raw.githubusercontent.com/Consensys/gnark-crypto/v0.19.2/go.mod) 为go1.23.0/toolchain1.23.8 | 有可继续评估的底层构件；不是完整PoP/BLS验证入口。需要规范解码、非identity/子群/PoP/完整message包装及独立向量/审查，不能直接暴露PairingCheck为QC验证 |
| blst v0.3.16         | [Go绑定](https://raw.githubusercontent.com/supranational/blst/v0.3.16/bindings/go/blst.go) 使用cgo/import C                                                                                                                                                                                                                                                                                                             | 不符合当前仅已安装Go、CGO0交叉构建方式；本批不安装C工具链或恢复Windows安装。它不是“库不能用”，仍需另行原生平台评估                                  |

下一实现前可评估明确包装层与原生依赖，但必须锁定版本/许可证/传递依赖、实际点与PoP/聚合/跨域向量、Linux/Android/iOS和适用密码学审查。不得因纯Go表面接口或某库文档提到BLS便宣布实现完成。

## 4. 保留门槛

[机器契约](certificate-validation-contract.json) 中全部真实点/PoP/聚合/字节/原生/审查执行状态仍not_run。来源与材料检查只核对文本、固定前置和遗漏/假批准拒绝，不能替代验签结果。KeyGen、canonical keyID/点格式、历史集合与F4唯一权益、完整分片/DECIDE/F1协调、F3–F8继续开放；Windows交付取消不变。实际材料检查和作者核对见 [本批记录](../progress/evidence/f2-bls-2026-10-12.md)。
