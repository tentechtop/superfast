# 身份、唯一权益与钱包逐笔确认代码批次

工作批次 F2-IDENTITY-WALLET-20261012，2026-10-12，M0.04。用户要求继续完成系统和钱包，按 NEXT_TASK 把身份/权益与钱包授权前置合为代码批次。Windows 打包及工具链继续停止，已有改动、产物和证据保留。

## 实际新增代码

| 要求                                       | 实现                                                                                                                                                                 | 本批实际验证与边界                                                                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 网络、节点身份与共识 key 分离              | `superfas-node/internal/protocol/keyidentity/`：固定 Borsh 字节、SHA256 fingerprint/keyID、全网络三元组、声明全部字段及 pure Ed25519 签名，严格公开点候选            | 独立 Python 15 字节/签名与 10 公开点事实；Linux ELF / WSL 8 顶层、45 PASS；不是接受注册或历史所有权                           |
| 本金不能按委托/身份重复计权                | `superfas-node/internal/protocol/stakeview/`：全局 positionID 去重、精确整数、共识/治理资格与归属分别聚合、完整分母与规范承诺                                        | 独立 Python 6 固定向量，Linux 7 顶层、42 PASS；输入资格明确是调用方的未认证假设                                               |
| 声明、PoP、keyID、权益及两阶段证明必须一致 | `tests/protocol/identity-stake-interop/`：声明签名与实际 PoP、派生 keyID、映射、完整 Context、严格 quorum 及 QC2 两阶段验签                                          | 9 份独立 Python 固定组合案例，4 声明；Linux 3 顶层、38 PASS，倒序输入与负向绑定拒绝；保留 UnauthenticatedView，不提供 ValidQC |
| 用户逐笔确认只允许消费对应内容一次         | `packages/wallet-ui/src/authorization.ts`：私有 review / permit、原始字节与全上下文/修订/展示/模拟绑定、过期与后台失效、消费先烧掉授权、复制输出、严格预算和时钟失败 | TypeScript 共享编译与新 Node 测试 14 顶层、45 PASS；无 UI、Hermes、安全存储、真实签名或广播                                   |

组合使用公开 RFC8032 测试材料及公开 BLS 数学测试标量，没有使用用户密钥。实验 BLS 仍在隔离测试模块；生产节点 go.mod 未改变，运行入口依旧只读。钱包和管理端将在完整 schema 与签名依赖完成后共用这一授权实现；当前没有接入实际资金流程。

## 耐久证据与来源

- [keyidentity-native.json](f2-identity-wallet-2026-10-12/keyidentity-native.json)：7 命令全 0，实际 ELF/WSL 与 8 个固定源码绑定；原始 stdout/stderr 保存。
- [keyidentity-python-generation.json](f2-identity-wallet-2026-10-12/keyidentity-python-generation.json) 与 [receipt](f2-identity-wallet-2026-10-12/keyidentity-python-receipt.json)：固定字节/签名及数学事实与 provider hash。初始生成工具实际 exit=0；**该次原始 stdout/stderr 未独立保存**，receipt 明确标注，不能重建或伪造其 raw hash。没有重复已通过的生成。
- [stake-native.json](f2-identity-wallet-2026-10-12/stake-native.json) / [stake-python.json](f2-identity-wallet-2026-10-12/stake-python.json)：7 实际命令全 0、8 源绑定，6 固定向量。
- [interop-native.json](identity-wallet-2026-10-12/interop-native.json)：8 实际命令全 0、17 源绑定、Linux ELF / WSL，3/38 PASS，无 FAIL/SKIP。
- [final-interop-python.json](identity-wallet-2026-10-12/final-interop-python.json)：9 固定组合、4 声明，实际 bundled Python / cryptography 50.0.2 与隔离 py_ecc 8.0.0，包含实际 Rust backend raw hash 与来源核对。首次生成报告保留；最终版本修复 provider 绑定后重放这一受影响新路径。
- [wallet-native.json](identity-wallet-2026-10-12/wallet-native.json)：Windows 宿主 Node/TypeScript 实际执行，5 源与编译产物绑定，2 命令全 0，45 PASS，0 fail/cancel/skip/todo；没有 Windows 产品构建。
- [wallet 工程审查](identity-wallet-2026-10-12/wallet-engineering-review.md) 与 [节点组合工程审查](identity-wallet-2026-10-12/engineering-review-core.md)：另一作者独立检查源码和既有 raw 运行关联，不重复测试，不作为具名专业批准。

现有 Python reference provider 的发行元数据与许可为 [cryptography 50.0.2](https://pypi.org/pypi/cryptography/50.0.2/json)，测试依赖精确锁定 cryptography 50.0.2 / cffi 2.1.1 / pycparser 3.0；本机使用现有 bundled 安装，没有新增全局安装或生产依赖。许可及加载路径摘要另存 provider-source.json；全面依赖安全审计仍未完成。

本批只读参考 sol 的公开 secure_session.go / kv.go 与 Apache-2.0 许可，实际 raw/LF 摘要见 [sol-reference.json](identity-wallet-2026-10-12/sol-reference.json)。参考签署身份与规范二进制绑定、复制和窄接口的工程方式；没有复制旧协议、槽位、创世权益、凭据或启动旧链。Sync=false / WAL 关闭与 0-RTT 不进入 Superfast 的安全路径。

## 审查修订及未完成

工程审查要求补上 oracle 真实 cryptography Rust backend 与加载来源绑定，并避免将声明签名称为 owner 已认证。补齐后仅重放新 oracle，保留原始生成证据。钱包在首次执行前拒绝 accessor/共享或可扩展缓冲，确保预算预检与原始字节复制边界。两次本地 apply_patch 上下文不匹配未改任何文件；修正调用后继续。审查 helper 的模板语法问题仅影响证据生成工具，详见 wallet 工程审查，不是产品或测试失败。

旧 91 个注册 artifact 的版本、状态、LF SHA 均保持。新增候选及新局部事实不关闭全部 F2/F4/F8；完整 F1–F8、真实注册/轮换及可信历史、父 FinalProof/执行/耐久提交、所有消息与认证会话、账户/原生资产/经济/治理/执行层规则、安全存储与真实钱包 UI/签名、Android/iOS/Hermes/race、全 48 案例契约及具名专业审查继续未完成。

Ubuntu check/CI 加入新节点组合与 Python reference，钱包新测试进入已有共享编译和客户端测试入口。远程 CI 仅配置，未运行；原 npm 安全阻断继续保留，冻结 ready 必须继续拒绝。收尾聚合 source/配置/旧 artifact 关联及 handoff sync/check 单独保存，不将源码摘要刷新当作业务验收。
