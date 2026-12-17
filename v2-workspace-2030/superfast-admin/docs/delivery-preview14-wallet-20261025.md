# preview.14：原生钱包与首个外部钱包开发接入

2026-10-25，在 F:\workSpace2030\superfast 复用现有两个项目完成。版本为 **0.2.0-preview.14**，独立开发 Snap 为 0.1.0。未初始化新仓库、未提交或推送已有混合改动、未公开发布。完整公共证据见 [JSON](delivery-preview14-wallet-20261025.json)，操作见 [钱包指南](native-wallet-guide.md)。

## 本次实现

| 功能 | 文件与行为 |
| --- | --- |
| 余额、费用、租金 | 核心 rpc/native_wallet.go、router_registration.go、internal/rpcnode/main.go：严格只读 getNativeWalletState / estimateNativeTransfer，复用核心预算、费用与账户扣款/租金检查，不接收签名秘密、不跳过签名模拟 |
| 公开交易编码 | 管理端 shared/native-wallet.mjs、声明及 Go 导出的公开向量；核心 tools/walletvectors 与 rpc/internal/posnode 新测试独立核对 wire、签名、费用、精确整数与只读性 |
| 主进程钱包 | desktop/native-wallet.mjs、wallets.mjs、main.mjs、preload.cjs：固定转账、可信窗口 IPC、报价绑定、并发/取消/重复门禁、签名前重查、完整签名模拟、广播前保存交易 ID、未知结果恢复查询 |
| 收发界面 | src/NativeAssets.tsx、snap-adapter.ts、desktop.ts、NodeWorkspace.tsx、style.css：余额/未创建/不可用/过期区分、公开带校验收款二维码、完整确认、密码清理、账户/节点隔离、每十秒查询、分页记录与明确状态 |
| 本机会话 DApp | server/app.mjs、main.mjs、wallet-rpc.mjs：沿用回环、会话和来源边界，HTTP 只接受外部公开意图与固定签名，不能解锁本机钱包或转发任意 RPC；RPC 错误保留有界的公开原因 |
| MetaMask 开发 Snap | external-wallet/snap：固定路径和来源权限、内置确认、Snap 内派生/签名、断开及重复请求状态；不导出密钥，无网络权限，不提供任意签名。静态开发服务器固定回环且只公开清单与 bundle |
| 分发和验收 | 版本/锁文件同步 preview.14，现有统一 Windows/Linux 打包与四包验包包含共享模块；新增 wallet-acceptance、Snap 开发包和交付证据工具。已有 preview.13 保留 |

原有标准 HD 与旧 seed 备份格式、m/44'/501'/0'/0' 派生、安装目录 data、Portable 外层 data、既有节点身份/账本位置、固定原创世公钥、HotStuff-2/EVM1、精度与经济规则保持。普通钱包仍无原创世治理授权；未迁移真实数据或秘密。

## 实际验证

管理端 Node 24.16.0，npm ci/check/test/build 通过；Windows **49 项 Node / 29 项 DOM**，WSL Ubuntu 22.04 原生 Linux Node 24.16.0 **49 项 Node** 通过，包含真实私有 FIFO 权限与 EOF。Linux Node 归档来自 nodejs.org，先核对官方 SHASUMS256，解压在本轮 .local/wallet-runtime；未改全局 Node。

核心最终 tools/quality.ps1 在 17:34:38–17:38:33（Asia/Shanghai）通过：Go 1.25.12、CGO=0，**47 包、1803 个含子测试项**，0 失败/跳过；gofmt、模块完整性、AST 结构门禁、vet、全部功能回归和 trimpath 构建通过。47 包包括新增公开向量工具，41 包有测试、6 包无测试；没有把无测试包算为功能用例。签名模拟费用与估算逐项一致。

真实最终包内核心新链验收：

| 环境 | 新隔离目录与结果 |
| --- | --- |
| Windows x64 | tmp/superfast-stage-wallet-final-20261025-174817-1a2182d7；23 笔本机钱包转账及另 1 笔 Snap 签名转账最终确认，包含 1 lamport、首次租金、精确扣款/到账/费用、双向转账、超过一页记录、错误密码、坏签名、重复提交、应用重开及四验证者同账本重开 |
| WSL Linux x64 核心与服务 | tmp/superfast-stage-wallet-linux-20261025-174828-bf4bc6e8；22 笔原生钱包转账及相同余额/租金/分页/重开验证通过。该次 --native-only 明确没有运行外部 Snap；不把 Windows Snap 结果冒充 Linux 扩展交互 |
| Snap 官方 SES 运行时 | Snaps SDK 12.1.0、CLI 8.4.1、Jest 10.2.2；确认、取消、固定签名、错误来源/网络、过期、超额、额外字段、重复与断开测试通过。最终 bundle 由官方运行时为 Windows 新链签名，由实际核心验签、模拟、广播并最终确认；HTTP 会话拒错、本机钱包 HTTP 签名拒绝、重复 wire 同一回执通过 |

真实测试只生成新的随机本机钱包与节点身份。质押归属钱包的固定奖励领取用于测试资金来源并保留本金；随后另给普通发送账户充值，避免持续发行奖励干扰转账余额差。来源、金额、手续费与普通转账分列记录，不凭含奖励的总余额差声称转账扣款。官方 Snap 使用公开 BIP39 合成夹具，不使用用户浏览器钱包。

两条最终钱包新链的所有所属进程均通过 EOF 停止，端口复查释放；目录保留供复核。早期候选在测试准备阶段发现引导钱包只有租金、RPC 内部原因被隐藏、奖励混入余额差，均已修正测试资金隔离或错误展示并换新 stage 重跑；候选失败不当作通过证据。稳定性测试的链没有混入这些交易。

跨语言向量与边界覆盖：超过 2^53、uint64 上限/溢出、1 lamport、九位小数、指数/负数、错误地址/二维码/网络、新账户租金、费用不足、错误密码、解锁中取消、双击与重复提交、报价过期/费用变化、超时后按 ID 恢复、账户切换隔离和分页。Node 替身覆盖网络故障/恢复与并发门禁；DOM 覆盖确认、密码清除、异步切换和不可用状态。这些替身与真实新链结果分别记录。

生产依赖审计：管理端与 Snap 分别通过官方 npm audit --omit=dev，均 0 已知漏洞。新增 noble 2.4.0 用于共享校验/签名验证，qrcode 1.5.4 用于公开二维码；未升级原 React/Electron/Go 工具链。Snap SDK 的间接 uuid 9.0.1 被审计标记后，仅在新 Snap 包内为对应 @metamask/utils 固定覆盖为 11.1.1，重新 npm ci、构建、官方运行时和真实链验收通过；没有降级 SDK 或使用 audit --force。

Snap 清单按当前官方“规范清单及源文件逐一哈希后聚合”的算法校验，另外保存 bundle 原始 SHA-256；两者不是同一个值。官方 manifest --fix 检查有效，独立打包工具重算并匹配。CLI 保留可选图标/公共仓库缺失以及可选 Buffer 全局引用警告；本地私有项目未伪造公共仓库，已暴露处理器在无 Buffer polyfill 的 SES 与官方运行时通过。没有据此宣称生产安全审计完成。

## 五个本地交付文件

共同绝对路径前缀：`F:\workSpace2030\superfast\superfast-admin\release\0.2.0-preview.14\`。

| 相对子路径 | SHA-256 |
| --- | --- |
| windows-x64\superfast-Node-0.2.0-preview.14-Setup-x64.exe | 2af9011faff1694bdacfdb992233ea1efd2d2ba0b136c860cf540cb3a66b9c42 |
| windows-x64\superfast-Node-0.2.0-preview.14-Portable-x64.exe | 99d57212d7235e89eb06cdd8ed6fa7f5d1aaecf6ea809aaa21875630586db0c2 |
| linux-all\superfast-Node-0.2.0-preview.14-Linux-x64.tar.gz | 1f2d7a4335ecb3e0aaf603d57850099e8491f0174e5e6a67784b5e726fa8ec25 |
| linux-all\superfast-Node-0.2.0-preview.14-Linux-arm64.tar.gz | ffc0cfcb0cc865d47a4d8d90c0143d9961af0697ab8b5506caf75058124deb4a |
| snap-development\superfast-Native-Snap-0.1.0-preview14-development.zip | fdfd7b5f4b5582e41d6d86d3de2bd6cbf49e260ff1de96cd439c3a362fb234e7 |

Windows 核心 b437c8a07f91f77b3ffdc1331eb990b82d1da75e649e054095a6e64fdb0532ec，与最终 quality 和真实验收一致；Linux x64 cf19fce07fbff23e839d66377aad50dccf7ef60e3704761c047373a8aeab567b，与 WSL 实跑一致；arm64 57b121ca0bc5d27b8f72beef4479de25c49ad93b3b9239f31cb21ccfb4e80050。四包 ASAR 均为 4aea230221ff091adb944990b57808f68aec0e77b983caa8f31f113424d39c5f；各自比较 29 个当前资源文件和全部生产依赖，Windows 76 个程序文件、Linux 74 个；Linux 执行权限和 ELF 架构分别验证。没有真实钱包、生成身份、账本、日志或运行 data。

Snap zip 只含固定白名单源码、独立锁文件、公开向量、官方测试、说明和最终 bundle；不包含 node_modules、用户秘密、动态 stage 请求或运行状态。其中测试助记词属于公开合成夹具，不能当作安全钱包。原始 bundle SHA-256 aeefb78718e82263c31e41d2a15401054221b5ef0254aa6d26719b403851f129；开发包验证记录位于 snap-development/verification.json。

各平台 BUILD_STATUS.json=verified，SHA256SUMS.txt 与 verification.json 保留。四包均为未签名预览；包内容检查不等于实际安装/升级/卸载。核心 build-info 如实记录 HEAD 017b6be + dirty 源树，不把原有混合工作区伪称为干净提交可复现。

## 稳定性测试和未执行项

用户原 24 小时观察仍运行。17:49:45 快照：监督器 64020 存活，原四 Windows PID 63668/68140/48808/16052 未变，最终高度均 13903，52 笔稳定性负载交易、0 负载失败；活动问题仍为手机传输/进程退出与 RPC 不可用，远端节点自身是否崩溃未确认。preview.13 正在使用的核心仍为 ada5ed73ed966a790098635a9562a5d5c6756141ca097a63eb31b64f194e7bc7。没有重启手机、ADB/FRP 或修改巡检自动化。

本机编译与回归明确使用 GOMAXPROCS=4、GOFLAGS=-p=2；新增验收节点 GOMAXPROCS=2，全部使用不同链 ID、随机端口和独立目录。同机测试负载期间不算空载性能样本，没有重跑或宣称性能/race 达标。

未执行：实际 MetaMask Flask/稳定版扩展安装及人工交互、锁定/权限撤销/浏览器重启体验；Windows 隔离首次安装、升级卸载、快捷方式/托盘/关机；本版 Linux 图形 Electron、原生 arm64 或手机运行；公网/NAT、多机长稳、Snap 发布/允许列表、其他外部钱包或完整 Ethereum RPC；生产密码学审计。任务书允许在不能操作真实浏览器钱包时记录这些边界，未以官方运行时替身冒充实际扩展验收。

用户开始使用：先备份钱包，保留 data 与独立账本；安装或解压到可写位置，明确选择运行节点和钱包，再核对网络、收款信息和费用。默认仍没有公共网络。完整收发、备份恢复、歧义地址和 Snap 人工连接步骤见 [钱包指南](native-wallet-guide.md)。
