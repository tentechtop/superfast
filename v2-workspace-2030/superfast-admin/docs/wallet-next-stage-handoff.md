# 下一阶段交接：原生钱包与外部钱包接入

2026-10-26 接续：下文是 preview.13 的历史任务基线，不能再据其中“尚未实现”判断当前状态。原生余额/收款/转账/费用/记录、MetaMask Snap 和普通版发布前本地适配已实现；preview.15/16 完成过独立扩展验收，普通版仍被允许列表阻止。用户最新决定是先收尾稳定候选，再推进主流钱包，停止追赶 TPS 门槛。当前核心钱包与官方 SES 新链复验通过，具体分层证据和下一阶段边界见 [主流钱包接续状态](mainstream-wallet-status-20261026.md) 与 [preview.18 交付](delivery-preview18-stability-20261026.md)。旧稳定性进程继续保持，不恢复手机。

整理日期：2026-10-25。本文供用户在下一任务中明确引用；它不是自动发布、改链、接触真实秘密或停止现有测试的授权。执行时以用户最新要求和实际 AGENTS.md 为准。

## 目标与范围

在现有 superfast-admin 工程中完成原生 SFAST 钱包的余额、收款、签名转账、手续费预估、交易记录，并实现首个可审查、可测试的外部钱包适配。直接实现和验证，不停留在方案或连接按钮。

默认先完成 Windows/Linux 桌面钱包。现有手机钱包工程未迁入本工作区，不修改旧联接目录、不创建重复钱包工程、不擅自把本任务扩大为 Android/iOS 钱包重写。手机节点只是独立稳定性测试环境。

首个外部钱包目标建议采用 **MetaMask 桌面扩展的 Snap 原生适配**，保持本链原生 Ed25519 交易。此处是新增适配目标，当前尚未实现或验收。先核验当前官方 Snaps API、支持平台和派生/权限机制，再确定最小实现。不要宣称 Snap 接入后 Rabby、OKX、Trust Wallet 等也已兼容。

如果用户要求的是“MetaMask/Rabby/OKX 直接添加一个 Ethereum RPC 就能使用”，应单列 Ethereum 交易/账户/RPC 兼容阶段。当前不具备完整 eth_*、Ethereum 原始交易签名、nonce/地址/链 ID/费用语义；不能靠包装方法名、代签或修改标识冒充兼容。未经用户明确选择这一路线，不擅自改变原生账户模型、创世身份和经济规则。可以继续完成原生钱包与 Snap 适配，其余钱包逐一记录能力边界。

## 工作目录与接手检查

- 根目录：F:\workSpace2030\superfast。
- 核心：F:\workSpace2030\superfast\superfast-node（独立 Git 仓库）。
- 桌面：F:\workSpace2030\superfast\superfast-admin（没有独立 Git 仓库）。
- 阅读根及两子项目 AGENTS.md、README.md、verification.md；核心 docs/refactor-audit.md、doc/superfast-token-policy-20261016.md、docs/evm-solidity.md；管理端 docs/mnemonic-wallet-guide.md、docs/linux-and-build-guide.md、docs/windows-packaging-playbook.md、docs/delivery-preview13-20261025.md。
- 修改前检查实际 Git 状态，保留所有已有未提交重构；不 reset/clean、不初始化或合并仓库，不改旧工作区、真实钱包或真实账本。
- 节点 Go 1.25.12 / CGO=0，管理端 Node >=24；不顺手升级依赖。确有外部适配新依赖时说明用途、固定必要版本、同步锁文件并检查分发依赖。

当前基线：0.2.0-preview.13。核心功能修复提交 152d2d9、验收文档提交 017b6be，源树仍有早先未提交改动。历史完整质量为 46 包/1790 项，管理端 44 项 Node/26 项 DOM；这些不是下一阶段修改后的测试结果。包内记录 ea7a274 + dirty 源树，不应声称从干净提交独立重现。

## 已有实现，优先复用

| 位置 | 已有能力与复用边界 |
| --- | --- |
| src/MnemonicWallets.tsx、Wallets.tsx | 离线创建、确认、恢复、备份及地址展示；不能据此认为已有完整资产钱包 |
| desktop/wallets.mjs、mnemonic.mjs | 主进程 BIP39/SLIP-0010 Ed25519、本机加密钱包；核对实际文件名和函数，不改已有账户派生和备份格式 |
| desktop/reward-message.mjs、reward-claims.mjs | 固定指令编码、链身份/钱包/节点绑定预览、有限签名与广播/确认流程；可复用模式，不扩成任意消息签名 |
| desktop/main.mjs、preload.cjs、policy.mjs、src/desktop.ts | 可信主窗口来源校验与有限 IPC；不移除现有边界 |
| server/rpc.mjs、app.mjs、src/api.ts | 回环服务、会话/Host/Origin、白名单和精确整数；不要为钱包开任意代理或通用 HTTP 签名 |
| 核心 rpc/router_registration.go、responses.go、contract_development.go | 已有 getBalance、getAccountInfo、getLatestBlockhash、sendTransaction、simulateTransaction、getTransaction、getAddressTransactions；先核验参数、分页、签名要求与错误语义 |
| 核心 blockchain/tx_builder.go、structure/transaction.go、signature.go、transaction_fee.go 等 | 原生交易编码/签名和费用权威实现；地址/金额处理先定位现有工具并核对测试向量，不另造不互通格式 |

本机钱包派生为现有 m/44'/501'/0'/0'，不得擅自更改导致恢复出不同地址。保留两类备份：标准 HD 助记词与旧随机 seed 的 24 词备份。派生路径或 Ed25519 相同不构成 Solana/Phantom 协议兼容，不增加兼容别名。

## 必须交付的原生钱包功能

1. **余额**：绑定用户选定网络、链身份与账户，准确显示已确认余额、可花余额/租金限制及刷新时间。RPC 不可用、账户未创建、数据过期与真实零余额明确区分。切换钱包/节点/网络时取消旧请求，防止旧账户余额串到新账户。
2. **收款**：校验并展示现有原始公钥及用户地址格式，提供用户主动复制和公开收款二维码。二维码只含版本化公开收款信息、网络/链身份、地址及可选精确金额；不得包含私钥、助记词、密码或会话凭据，不能接受错误网络或错误校验和。
3. **转账**：输入收款人/金额 → 预估费用与验证可花余额 → 展示网络、完整收款地址、金额与费用 → 用户确认/解锁 → 固定原生转账签名 → 广播 → 查询最终确认。签名只在本机主进程或外部钱包自身完成；渲染层不能提交任意程序、任意消息或任意签名目标。
4. **手续费预估**：以核心规则为权威，包含实际适用的费用和租金/新账户约束。先核对 simulateTransaction 是否需要完整有效签名，不把未签名模拟当成天然可用。确需新增接口时仅提供严格、有界的公开只读估算，不接收密码/seed。不得硬编码固定 5000、用 0 占位或通过降低租金/权限来获得成功。报价过期、网络/收款人/金额变化或费用变化必须重新核对。
5. **交易记录**：复用 getAddressTransactions 分页和 getTransaction/执行回执，展示收发方向、金额、费用、时间/区块、交易 ID 与明确状态。区分本机待提交、已广播、待确认、最终确认、链上失败和结果未知；RPC 超时不代表失败或成功。重开应用后按已知交易 ID 恢复查询，不自动重签重发造成第二笔付款。转账金额、净余额变化、费用和奖励分开，不能混算。

金额始终使用精确整数/十进制字符串/BigInt；1 SFAST = 10^9 lamports，拒绝超过 9 位小数、指数/浮点歧义、负数和 uint64 溢出。所有网络、账户、错误、异步忙碌与历史缓存按对应身份隔离。双击/重复 IPC 不能造成重复付款。

## 首个外部钱包适配的完成标准

- 先提供连接能力矩阵：钱包/版本/平台、原生或 EVM、连接/地址/签名/广播/确认是否可用、实际或替身测试。第一目标为 MetaMask Snap 的本地开发接入，其他钱包不泛化承诺。
- Snap 的密钥在 Snap 内部派生和签名，不导出到本机服务/页面；本机钱包密钥继续只在 Electron 主进程。只返回公开地址、受限签名/交易 ID，不让用户把真实 MetaMask 助记词导入面板作为“接入”。
- 仅申请固定派生路径和必要权限；校验调用来源、用户授权、链身份、收款地址、精确金额和费用，展示可理解的确认，正确处理拒绝、锁定、取消、网络切换、重复请求与权限撤销。
- 只支持本阶段明确允许的固定原生转账意图；不要暴露通用任意字节签名、远端代签、任意 RPC 代理或任意执行能力。若后续扩展登记/领取，分别定义具体权限及签名域，不用一个全能方法替代。
- 提取无秘密的地址/金额/交易编码共享实现，使用独立 Go 向量核对签名与 wire；本机和 Snap 的密钥存储/签名执行保持各自边界。
- 完成 Snap 源码、固定依赖、构建、本地测试 DApp/连接说明、官方测试工具与独立核心验签/新链最终确认。只添加按钮或 WalletConnect SDK 不构成钱包兼容。
- 实际 MetaMask 扩展端到端验收应使用独立测试环境和合成账户。遵守“不使用桌面镜像或鼠标键盘自动化”的现有边界，不擅自操作真实浏览器钱包/安装扩展或公开发布；工具/人工交互不允许的项目记录未执行，继续完成其余实现，不能用模拟钱包替代真实验收结论。
- 不擅自恢复 Ethereum/Solana/Ordexus 兼容别名；WalletConnect 只解决连接/会话，不自动提供链的签名和交易支持，必须核验目标钱包实际能力和命名空间。

参考官方入口（执行时重新核验当前内容）：

- [MetaMask 非 EVM Snap](https://docs.metamask.io/snaps/features/non-evm-networks/)：可在用户授权下管理非 EVM 账户，秘密必须留在 Snap 环境。
- [MetaMask Snaps API](https://docs.metamask.io/snaps/reference/snaps-api/)：核验派生、来源、权限、确认及调用 API，不以过时示例推断平台支持。
- [MetaMask EVM 网络接入](https://docs.metamask.io/metamask-connect/evm/guides/manage-networks/)：仅用于理解“直接加 EVM 网络”的另一条路线，不证明本链现已支持。

## 正在运行的稳定性测试：必须交接

24 小时观察在 2026-10-25 16:47（Asia/Shanghai）启动，计划至 10-26 16:47；实际状态必须重新查询，不能只读本文。

- 活动记录：superfast-admin/.local/active-stability.json。
- 目录：F:\workSpace2030\superfast\superfast-node\tmp\superfast-stage-stability24h-20261025-164659-c531bca9。
- 监督器启动 PID 64020，需核实当前命令，不能仅据 PID 判断所属或健康。
- 巡检 automation ID：superfast-24；不要再创建重复巡检，不擅自停止、删除或改成新任务。
- 16:57 手机对应的本机 ADB 子进程退出，随后 RPC 不可用；17:00 左右 ADB 仍 offline，远端核心是否自身崩溃**未确认**。四个 Windows 验证者仍推进到约 3626，12 笔签名转账确认；不要自动重启手机或创建替代节点来“补成通过”。
- 新鲜度、故障与资源序列在 stability-status.json、stability-events.jsonl、stability-samples.jsonl、stability-resources.jsonl。手机最后一次遥测在断连后是旧数据，不能当成实时值。

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-admin'
$taskRun = Get-Content .local/active-stability.json -Raw | ConvertFrom-Json
node tools/stability-run.mjs status $taskRun.stage
```

不得停止/重启/重写本轮配置、身份、账本或覆盖正在使用的 release/0.2.0-preview.13 二进制。钱包回归使用另外的新 stage、链 ID、身份和端口，不把钱包测试交易混入这条链。优先在资源隔离环境运行重型回归；若同机并行，记录编译/测试负载及时间，不能把受干扰样本宣称为空载性能。性能测试仍须在重型任务结束后的独立窗口执行。

用户要求结束时，使用 tools/stability-run.mjs stop <该目录> 请求所属 stdin EOF，检查清理结果；不强杀、不删除数据、不触碰旧节点或其他 ADB 映射。未确认的远端停机/清理必须如实保留。

## 验收、分发与最终交付

原生钱包至少测试：错误网络/地址/二维码、超额/不足费用/新账户租金、1 lamport（接收账户已满足租金）、9 位小数、大于 2^53 的整数精度、uint64 溢出、错误密码、用户取消、重复点击/广播、签名篡改、报价过期、RPC 超时后查询恢复、切换账户隔离、应用重开历史分页/待确认恢复。用真实新链验证 A→B 扣款/到账/费用与回执一致、重启不重复付款；不使用真实资产或固定创世秘密。

管理端执行 npm run check、npm test、npm run build。核心如有 Go 行为变化，执行 tools/quality.ps1 和针对性回归；不依赖上一版本通过记录。外部适配分别记录纯编码测试、官方 Snap 运行时测试、实际钱包交互与真实链确认，不混淆层级。

检查版本占用，选新预览版本，同步 package.json 与锁文件；复用 package:windows/package:linux 和新的输出目录，保留 preview.13。分别验 Setup/Portable/Linux x64/arm64 的版本、资源、核心哈希、生产依赖和无秘密/运行数据；未签名如实标注。实际 Windows 安装/升级/卸载仍只能在隔离环境，缺少环境时明确未执行。

维护核心 docs/refactor-audit.md、两边 docs/verification.md，以及钱包使用/外部适配文档。提交仅包含明确归属且验证通过的必要核心修复，不混入既有未提交重构；管理端不初始化 Git，不推送、不公开发布。最终用中文交付修复文件、测试命令/证据/缺口、新包绝对路径/版本/SHA-256、钱包收发/备份/恢复/兼容范围及用户操作说明。
