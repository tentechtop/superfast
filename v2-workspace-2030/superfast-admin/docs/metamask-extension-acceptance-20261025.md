# 实际 MetaMask Flask 扩展验收与 preview.15

2026-10-25。用户授权仅在本轮新建的独立无头测试浏览器中自动交互。现有浏览器、真实钱包、运行数据、原稳定性测试与巡检不接入、不重启。本记录补充 preview.14 的官方 SES 运行时和真实链测试，区分实际扩展与替身。

## 实际范围与结果

官方未修改的 **MetaMask Flask 13.50.0-flask.0**，manifest version 13.50.0.150；**Chrome for Testing 156.0.8078.47 / Windows x64**，Playwright 1.64.1。使用真实 MV3 扩展、正常 Chromium 沙箱与原 LavaMoat；仅通过扩展原有界面/确认按钮和公开 provider API 验收，没有私有控制器批准或代签。Chrome 侧边栏通过 CDP 隔离 DOM/输入事件操作，未操作现有浏览器或 Windows 桌面。

| 场景 | 实际操作与核对 |
| --- | --- |
| 安装与连接 | 新 profile 中导入本轮随机 BIP39 合成钱包，接受第三方提示、固定派生/对话/状态权限；确认完整链身份，核对 Snap 返回原生公开地址及 wallet_getSnaps |
| 转账 | 页面输入 0.000000001 SFAST，核心报价；实际 Snap 显示来源、链身份、完整收款地址、1 lamport 和费用；批准后核心验签/模拟/广播并最终确认，付款 -5001、收款 +1、权威费用 5000 lamports |
| 拒绝签名 | 真实 Snap 确认页点击 Reject，页面显示用户已取消；提交接口无新增调用，双方余额不变 |
| 锁定 | 实际 Lock 后调用固定转账；请求保持 pending、进入 Unlock，没有返回签名或提交；用本轮内存密码解锁，仍显示逐笔确认，Reject 后无提交或扣款 |
| 撤销权限 | MetaMask 的 Snap 详情 → Connected sites → Disconnect；wallet_getPermissions 的 wallet_snap 权限变为空、wallet_getSnaps 为空，页面签名报权限撤销，无提交或扣款；不是只调用 superfast_disconnect |
| 重新授权 | 再次经过实际连接、安装权限和链身份确认，返回同一公开地址，不自动重签/重发。整轮 /api/wallet/submit 请求数恰为 1 |

测试资金只在各自全新的 `superfast-node/tmp/superfast-stage-snap-extension-*` 链产生。随机归属钱包通过已有固定领取取得可用收益，保留质押本金和租金，再给普通测试发送/接收账户各充值 3000000 lamports；转账余额差不混入发行收益。未读取真实秘密或固定创世秘密。报告只含公开报价、地址、签名、回执和权限元数据；无密码、助记词、私钥、管理会话、HAR 或秘密截图。

## 候选失败与隔离处理

- 官方 Flask 13.53.0 在 Playwright Chromium 156.0.8078.4 和稳定 CFT 156.0.8078.47 均停在加载页；13.52.0 在后者也出现相同界面错误。13.53 的只读调试捕获到界面调用 `perpsGetLifecycleContext`，后台返回 `-32601` 且无 message，界面随后报 `"message" must be a non-empty string`。这是本环境的观察，未声称已证明所有平台的上游根因；没有修改扩展或禁用保护使其通过。
- 新下载的 F 盘浏览器最初出现沙箱读取失败/网络服务崩溃。只为新浏览器公开程序目录补 AppContainer 读取/执行权限；钱包 profile 权限与沙箱保留。补权限没有解决上述新版本启动问题。
- 最初使用公开 BIP39 向量时，MetaMask 自动发现大量公共链历史测试账户，其内置 Tron Snap 恢复错误使安装停留未完成。该候选不算通过；安全关闭后改用全新随机钱包，并拦截非回环浏览器请求。之后全套自动流程在独立新 profile/链中通过。
- 既有 127.0.0.1:8080 服务保持。测试 Snap 仅监听 127.0.0.2:8080，只在新浏览器内将 localhost 映射至该回环；Snap ID 仍为 local:http://localhost:8080，调用来源仍为 http://127.0.0.1:39765，未放宽来源或代理边界。

官方 Flask 13.50 ZIP SHA-256：`34a939f012913ba2840bda6449c3181aa96f9ed1d85422eca7c4a0a76735e16c`；CFT ZIP：`a4e0d57245e167e98a9d465af1e3774d2b4ec9f04e483d19bcd97a6f63cf46dd`。Snap 0.1.0 的 bundle 保持 `aeefb78718e82263c31e41d2a15401054221b5ef0254aa6d26719b403851f129`；官方规范清单聚合 shasum 保持 `6LY581YzoD7tfT/XWhbfodci6ruxd1CZCYRfw/CKliw=`，二者不是同一算法。

## 代码、验证和交付

新增 `external-wallet/extension-e2e` 独立锁定测试工程和 prepare.ps1，复用现有钱包/引导/本机服务/原生编码与包内核心，不另建签名系统。每轮创建新 browser profile、钱包、链身份、账本与端口；finally 用私有 stdin EOF 停止所属四节点，关闭测试服务/浏览器，检查端口释放。复跑命令、依赖与边界见 [驱动说明](../external-wallet/extension-e2e/README.md)。

实际页面暴露的历史时间零值被修复：缺失、零或超出 Date 范围的提交时间显示“未知”，不再显示 1970 年；有效时间正常显示。新增 DOM 回归覆盖真实零值与超范围数据。应用与锁文件同步 **0.2.0-preview.15**，Snap 仍为 0.1.0，未改 Go 行为、派生或协议。

本轮命令：npm ci；统一 package:windows/package:linux（分别运行 check/test/build 与提取验包）；独立实际扩展 run.mjs；Node 语法/PowerShell AST 检查。管理端 49 项 Node / 30 项 DOM 通过。未重复 Go 重型质量：核心无行为变更，使用匹配 preview.14 完整 quality（47 包/1803 项）的同一核心哈希；这些历史测试不冒充本轮重跑。

另外只读核对 Windows PE 资源：Setup/Portable 的 FileVersion、ProductVersion 均为 0.2.0-preview.15；内部主程序 FileVersion 为该预览版本，ProductVersion 数字字段保持构建器的 0.2.0.0，不能据此误判为旧包。三者名称为 superfast Node，均 NotSigned。未执行它们。

最终包、SHA-256、最终实测 stage/签名、清理和稳定性快照由 [公开证据 JSON](metamask-extension-acceptance-20261025.json) 记录。包位于 `F:\workSpace2030\superfast\superfast-admin\release\0.2.0-preview.15`，Windows Setup/Portable、Linux x64/arm64 和独立开发 Snap 分目录保存，不覆盖 preview.13/14。均为未签名预览，本轮不执行安装器，不公开发布或推送。

## 使用与剩余边界

已有桌面 SFAST 钱包的文件、地址、助记词恢复和 data 位置保持，可在支持钱包 RPC 的节点上使用余额/收款/转账/估费/记录。外部 MetaMask 目前仅是本地开发 Snap；实测限定上述 Windows Flask/CFT 版本及合成钱包。普通稳定版允许列表/发布、实际浏览器重启、Linux 扩展、移动端、其他钱包和直接添加 Ethereum RPC 未验收/未实现。完整 Ethereum 账户与原始交易兼容仍是独立阶段。

没有本轮 Windows 安装/升级/卸载、Linux/arm64 图形实跑、跨公网/NAT、性能/race 或生产安全审计结论。四个原 Windows 稳定性节点保留原 PID 和 preview.13 核心；手机既有断连未恢复，远端核心是否自身崩溃仍未确认。同机受限功能/构建负载期间不能作为空载性能样本。

官方来源：[Flask 13.50.0 发布](https://github.com/MetaMask/metamask-extension/releases/tag/v13.50.0)、[Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/)、[Playwright 扩展测试](https://playwright.dev/docs/chrome-extensions)、[MetaMask Flask 隔离说明](https://docs.metamask.io/snaps/get-started/install-flask/)。

## 最终验收标识与包哈希

最终新链：F:\workSpace2030\superfast\superfast-node\tmp\superfast-stage-snap-extension-1792925605862-3ffd0ec1。实际扩展签名交易：3utr5MvkZhdEyKde1CALxZPYR8PYjz8qrd7BY2KSZUk7AkzQh1Po5NVFxRjQYg14c9xznMQpaxyCCYgWjKGUvgHK。2026-10-25T10:53:26.318Z–2026-10-25T10:53:54.863Z（UTC，仅链/服务阶段）；六项实际场景通过，缺失时间显示未知，所属进程 EOF 停止与端口释放已复查。

| 文件 | release/0.2.0-preview.15 下路径 | SHA-256 |
| --- | --- | --- |
| Setup | windows-x64/superfast-Node-0.2.0-preview.15-Setup-x64.exe | ef5b6c860ffe80226a80f89a0476aa603c6f05b06d2760f75f3a25d707c1e543 |
| Portable | windows-x64/superfast-Node-0.2.0-preview.15-Portable-x64.exe | 2e3ca76e9073ad6f643e1c0ba738127a0c98dbc366c75880c82604e2ed519bf4 |
| Linux arm64 | linux-all/superfast-Node-0.2.0-preview.15-Linux-arm64.tar.gz | 6ae35842f1f771bf154775a05e4bdf2868d395afc05a9e1b5a9dcced5383745d |
| Linux x64 | linux-all/superfast-Node-0.2.0-preview.15-Linux-x64.tar.gz | 0af856b7ad96ac4ca517d9ea74fb08a48c95c7a3f07fc1eb303724bb816b3bf1 |
| Snap development | snap-development/superfast-Native-Snap-0.1.0-0.2.0-preview.15-development.zip | c6c6770a05a946ae5f246feff792caa44ba62880dc8d95c00788d4ba9b2e590c |

四包 ASAR：f85426b98ee4f5f134e0961bc8c7193e6fd3a1373f2c496a677192bdd6321fb3；Windows 核心：b437c8a07f91f77b3ffdc1331eb990b82d1da75e649e054095a6e64fdb0532ec，与 preview.14 完整质量一致。两个 Linux 架构核心也与 preview.14 对应构建一致。各平台 verification.json / BUILD_STATUS.json 和 SHA256SUMS.txt 保留。

稳定性最后快照 2026-10-25T10:58:28.826Z（UTC）：原四 Windows 节点 PID 保持，高度 31332/31332/31332/31332，108 笔负载交易、0 负载失败；手机既有故障保留，未停止或重启。
