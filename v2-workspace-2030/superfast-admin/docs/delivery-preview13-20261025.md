# 0.2.0-preview.13 交付与功能验收

日期：2026-10-25。当前范围：Windows 安装版稳定性、Linux 核心和完整桌面端、手机 Termux 全节点、收益领取及现有功能回归。四个分发包均为未签名预览版，没有公开发布。

本记录将功能单测、真实链运行、包内容检查与实际安装分开。preview.11 记录属于上一轮；preview.12 是本阶段的中间构建，保留原输出。本轮最终交付仅为下列 preview.13，不覆盖旧包。详细公开证据与源码文件指纹见 [JSON](delivery-preview13-20261025.json)。

## 修复与文件

| 范围 | 文件与结果 |
| --- | --- |
| Windows 安装与退出保护 | 延续 preview.11 的 build/installer.nsh、tools/nsis-program-files.mjs、desktop/data-paths.mjs、desktop/lifecycle.mjs、desktop/main.mjs：同盘解压/哈希校验、按所属清单备份/替换/恢复、不强杀、不递归清理用户数据、可写探测和统一退出；实际安装体验仍待隔离环境 |
| 跨平台核心与完整客户端 | electron-builder.linux.mjs、tools/build-target.mjs、tools/build-desktop.mjs、desktop/platform.mjs、desktop/login.mjs、desktop/policy.mjs、desktop/main.mjs、src/desktop.ts、src/App.tsx：架构对应核心、Linux 原生窗口/托盘退出、XDG 登录项、程序目录 data |
| Linux 节点托管 | server/managed-input.mjs、server/processes.mjs：Linux 的 Node pipe 实际是 socketpair，核心会拒绝；改用 0700 临时目录/0600 FIFO，打开后即解除路径链接，仍保持核心真实私有 pipe 检查和 EOF 停机 |
| 打包命令 | package.json/锁文件、tools/package-desktop.mjs、tools/packaging-options.mjs、tools/linux-archive.mjs、tools/verify-linux-packages.mjs：新输出目录、互斥锁、失败状态、检查/测试/构建/验包一体化、Linux 执行权限归档，未升级技术栈或依赖版本 |
| 原生奖励领取 | 节点 programs/stake/program.go、reward_withdrawal.go、blockchain/reward_withdrawal.go、rpc/responses.go、internal/posnode/rpc_backend.go：归属签名、只允许收回本账户未绑定余额，保留全部本人/委托质押桶和租金，不重发累计奖励 |
| 余额异常的观测 | 单个账户不能覆盖本金/租金时，getValidatorSet 继续显示列表，但该账户返回 reward_withdrawal_error 和零可领取额；执行和主进程均拒绝领取 |
| 钱包和界面 | desktop/reward-message.mjs、reward-claims.mjs、wallets.mjs、main.mjs、preload.cjs、src/RewardClaim.tsx、NodeWorkspace.tsx、desktop.ts：固定指令专用 IPC、精确金额、核对预览、并发门禁、密码及时清理、提交与最终确认分开 |
| 回归与证据工具 | 新增 reward-claims/RewardClaim/packaging/platform/managed-input 及 Go withdrawal 回归；tools/bootstrap-acceptance.mjs、reward-acceptance.mjs、business-acceptance.mjs、phone-node-acceptance.mjs 完成真实链、quorum/崩溃恢复、独立回执及 Termux 验证 |

核心功能修复已独立提交 `152d2d9`，仅 9 个明确归属文件、347 行新增，不混入已有隐私删除/重构。根目录及管理端未初始化 Git；未推送。包内 build-info 仍如实记录打包时 HEAD ea7a274 和 dirty 工作区，不能说这些包仅由干净的 152d2d9 检出构建。已有未提交改动保留。

领取口径与升级协调详见 [核心说明](../../superfast-node/docs/validator-reward-withdrawal.md)。全委员会应先协调升级再使用新指令；未改变既有链身份、状态编码、发行速度或共识门槛。本轮旧核心账本升级实测通过，不自动迁移真实用户账本。

## 本轮实际命令和结果

管理端在现有工程执行：

```powershell
npm ci
npm run check
npm test
npm run build
npm run package:linux
npm run package:windows
npm audit --omit=dev --registry=https://registry.npmjs.org --json
```

类型检查与构建通过；Windows Node 测试 44 项、React DOM 26 项通过。WSL Ubuntu 22.04 / Node 24.16.0 原生 Node 测试 44 项通过，包含真实 FIFO 权限和 EOF。打包命令再次运行这些门禁。已有输出目录重复打包实测拒绝，原 BUILD_STATUS 字节不变、锁释放。参数/目录/架构拒绝由单测覆盖。

官方 npm 生产依赖审计返回 0 个已知漏洞；默认镜像的审计 API 返回 404/NOT_IMPLEMENTED，未将其记为通过。审计结果不覆盖 Go/Electron 全部组件或未知漏洞。锁文件对应生产依赖版本为 @scure/bip39 2.4.0、lossless-json 4.3.2、react/react-dom 19.3.1，四包各自提取核对一致。

核心执行：

```powershell
$env:GOTOOLCHAIN='go1.25.12'
$env:CGO_ENABLED='0'
.\tools\quality.ps1
go build ./...
```

最终质量入口通过 gofmt、模块完整性、源码结构门禁、vet、46 包构建及 **1790 个含子测试的功能项**；41 包含测试、5 包无测试，0 测试失败/跳过。首次候选回归发现两个旧测试账户无租金导致列表整体失败，修复可观测性后补专门回归，重新完整执行通过。不能拿第一次失败之前的旧 result.json 当作本轮通过证据；最终 result.json 时间为 2026-10-25 07:52:39–07:55:39 UTC。

在全部重型构建/功能验收结束后，单独运行：

```powershell
$env:GOMAXPROCS='8'
$env:SUPERFAST_PROFILE_BLOCKS='32'
$env:SUPERFAST_ENFORCE_1S='1'
go test ./internal/posnode -run '^TestHotStuff2NativeLatencyProfileOffline$' -count=1 -v -timeout 5m
```

通过。i9-13900HX，24 核/32 线程、63.81 GiB RAM；32 块（16 空块、16×64 笔签名转账）、四份持久账本、50ms 单向延迟模型加串行本机 CPU/IO：P50 630.6534ms、P95 829.3303ms、P99/最大 875.143ms，0/32 超过一秒。此为离线模型，不能作为真实 WAN、独占 8C16G 或网络 SLA 证明。

## 功能矩阵与证据层级

| 功能 | 本轮结果及边界 |
| --- | --- |
| 首次打开、空默认网络、数据选址 | 单测与真实本机服务通过；无公共网络、不自动创建/启动演示链；中文和空格路径实际运行 |
| 安装目录 data / Portable 外层 data / 不可写 | 真实临时文件与接口替身通过，不回退 AppData；不是安装器实跑 |
| 安装目录选择、快捷方式、重复桌面启动、升级/卸载 | NSIS 编译、文件清单/哈希提取及生命周期单测通过；**实际 Windows 隔离安装验收未执行** |
| 卡片开始/停止/重启、多节点、端口冲突 | 新链真实鉴权管理 API 通过：只影响目标进程、重复开始拒绝、四节点独立关闭、冲突报错及重试、同配置账本重启；DOM 连续点击和每节点错误隔离通过 |
| 关闭窗口/托盘/系统退出 | 单测排空/重试通过；Linux x64 实际应用加载/自动退出，Windows 实际桌面/注销/关机未执行 |
| 父进程退出与异常崩溃 | 新普通节点父进程退出触发 stdin EOF、退出后同账本重开；另在可丢弃链上明确注入一个所属节点 SIGKILL，失败状态与原历史恢复通过；正常停止均为 EOF |
| 离线钱包、助记词、备份/恢复 | 固定公开向量、12/24 词确认、两格式恢复、错误密码/篡改、原字节保持、IPC 来源限制通过；真实新链用一个临时钱包签四份登记及领取交易 |
| 四节点逐个组网、登记/冻结/激活 | Windows 与 Linux 各新独立链实际通过；公开信息导入、错误密码、坏签名、重复幂等、两配置写入后激活中断恢复、四独立身份、统一创世、同块同根、第五全节点同步、原账本重开 |
| 交易、合约与回执 | 新链 32 笔签名转账；10 类 Solidity 模板的 34 份执行回执/32 个事件；Go 及独立 Python 哈希/Merkle/事件投影在四节点、故障重启后通过；其余拒绝/权限边界属于完整 Go 回归 |
| 发行、八用途预算、质押和奖励 | 实际四节点预算账户/冻结治理/未动官方空投/时间发行预算审计通过；收益 self+commission+delegation 计数守恒及重开通过。委托/解绑本金与溢出/权限边界由 Go 回归覆盖，未使用原创世秘密 |
| 奖励领取 | Windows/Linux 真实归属钱包交易最终确认，超额签名交易被核心拒绝、坏签名拒绝、错误密码不发交易、重复 wire 对应同一回执、本金字段不变、四节点重开回执一致；全部委托桶和租金隔离由专项 Go 单测验证 |
| 共识安全与故障恢复 | 实际 3/4 节点仍最终确认；降至 2/4 后排空在途证书，连续 6.5 秒无新最终确认；恢复法定人数后四节点同块同根。不是长期容错或网络分区穷举证明 |
| 旧核心账本升级 | preview.12 核心创建/执行的全新隔离链，EOF 停机后由 preview.13 核心打开；配置/身份原字节、历史、回执、奖励计数及 quorum 恢复通过；不是 Windows Setup 升级实跑 |
| Linux 完整桌面 | 最终 x64 包在 Ubuntu 22.04/WSLg、非 root UID 65534、正常 renderer sandbox 设置下实际加载打包页面并自动退出，无节点自动启动；没有鼠标/键盘自动化或屏幕截图。arm64 桌面实际运行未执行 |
| 手机 Termux | Android API 36、arm64-v8a、Termux 应用 UID 10102；使用最终 arm64 核心，经本轮临时 USB ADB 回环通道到高度 26 与 Windows 同块同根；两次 EOF 停机/重开、端口释放。不是手机验证者、APK、跨 NAT 或公网验收 |
| 本机服务安全 | 完整单测覆盖随机会话、Host/Origin、RPC 白名单、限长、禁止重定向、精确 uint64、日志路径和敏感数据限制；实际管理 API 与运行日志复验通过，不等同生产渗透审计 |

所有本轮测试进程均已结束。每个真实 stage 的 finally 核对端口；手机新增 forward/reverse 已移除，保留接手前两个 forward。新 stage 保留用于审阅，临时钱包/身份不纳入提交和分发。

尚未执行：可访问隔离 Windows 的首次安装/升级/卸载、占用/权限/断电恢复、快捷方式/托盘/系统退出；Linux arm64 图形桌面、各发行版真实升级卸载、手机长期后台；跨 NAT/WAN/公网、多机委员会长期压力、race 和生产密码学/权限审计。既有宽金额协议、BLS 独立 PoP/自动罚没设计、历史快照写放大等仍在节点 refactor-audit 清单中。不能把“所有现有测试通过”写成所有功能/安全场景已穷尽。

## 四个交付包

绝对路径共同前缀：F:\workSpace2030\superfast\superfast-admin\release\0.2.0-preview.13\。

| 包及子路径 | SHA-256 |
| --- | --- |
| windows-x64\superfast-Node-0.2.0-preview.13-Setup-x64.exe | ab5a8793d16dd4c3076f5e29339cd0608e3d121e1fafc84946cd24cbcb4104ca |
| windows-x64\superfast-Node-0.2.0-preview.13-Portable-x64.exe | 9145c36edaa753ac6ffd521be24218d9128eb555c4b3d08bc5da3de2e2aa9089 |
| linux-all\superfast-Node-0.2.0-preview.13-Linux-x64.tar.gz | 6107856c196b92f9baa43ae5fd47b61fb511ac29df26c5900a07d5757bf0b7b9 |
| linux-all\superfast-Node-0.2.0-preview.13-Linux-arm64.tar.gz | 91b0b21f8534a5efac3f98db59aedcfaa3d90c43fd4cda2079bfef948854aa94 |

Windows 两包核心 SHA-256：ada5ed73ed966a790098635a9562a5d5c6756141ca097a63eb31b64f194e7bc7，与最终 quality/真实 Windows 验收一致。Linux x64：aaefd32aec77efddda83b58701db7c26463e35f8092e4f590612f7f47dd1e7ec；Linux arm64：af5a6a750a0a4e31f532afbeca0bec6d792bb4319bcb3118611553b3fa38c320，与 Termux 实跑一致。

四包 ASAR 同为 eaa1196f38eaa646cef876982c05a85ce36246a5c76be25f534bfd3f8f999b44。Windows 每包 76 文件、Linux 每包 74 文件，逐包对比 unpacked、26 个当前应用源码/前端文件、版本及生产依赖；Linux 另核对 ELF 架构和执行权限。没有钱包、身份、账本、日志或运行 data。Windows PE 版本均为 preview.13，Authenticode=NotSigned；Linux 未附发行签名。各输出目录的 verification.json、SHA256SUMS.txt、BUILD_STATUS.json 保留。

## 用户安装、运行与保留数据

Windows 在可写目录安装 Setup，之后通过快捷方式打开；Portable 放在可写目录直接运行。默认不联网创建公共链或启动节点。日常在节点卡片开始/停止/重启；退出时使用托盘“退出并安全停止节点”或关闭已禁用托盘的窗口，等待节点结束再升级。

管理端加密钱包、偏好、网络和节点索引使用程序目录 data/；Portable 使用外层 EXE 旁 data/。不可写即报错，不迁入 AppData。独立节点配置、身份、账本和日志保留在创建时选定目录。升级/卸载按所属程序文件清单处理并保留 data/、独立账本和未列入程序清单的用户文件；这些是已编译及代码/替身验证的保护，不是实际卸载通过结论。删除整个文件夹会连同其中 data/ 删除，应先做钱包/配置备份。

新组网流程：创建一个普通节点 → 保存公开连接信息 → 逐个加入另外三个节点 → 同一临时或用户普通钱包分别签四份初始登记 → 核心验证并冻结唯一创世 → 四节点开始共识。节点身份必须各自独立，普通钱包不获得固定创世账户资金或治理授权。加入已有链使用可信公开清单，日常无需重建身份或账本。

Linux 的系统库要求、启动/退出、数据保留和打包参数见 [Linux 与打包指南](linux-and-build-guide.md)。本轮未在用户日常 Windows 系统执行安装器、升级或卸载，未读取真实钱包秘密、未覆盖旧链/真实账本、未恢复历史节点/FRP、未公开发布。
