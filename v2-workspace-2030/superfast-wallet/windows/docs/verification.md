# Windows 验证记录

## 2026-10-27 · 0.1.0-preview.3

本版按用户追加授权完成本机单账户 EVM 钱包。生产 `src/WalletService.mjs` 同时供 Electron 主进程与 Node 验收使用，固定 ethers 6.15.0；未复制 RabbyDesktop 应用代码。浏览器扩展的执行门禁依然关闭，不把本机钱包签名等同于 MV3 扩展兼容。

已实现创建 12 词助记词及三词备份确认、助记词/私钥导入、Ethereum `m/44'/60'/0'/0/0`、禁止覆盖已有单账户 vault、密码解锁/改密/显式备份、公开账户列表与选择、手动/失焦/空闲锁定。文件采用随机 salt/IV、固定 scrypt `N=131072,r=8,p=1` 和 AES-256-GCM，认证账户元数据，临时文件同步后独占链接或原子替换。秘密仅经可信主窗口的专用 IPC 输入/瞬时展示；不写日志、HTTP、剪贴板或渲染持久存储。

原生 SFAST 转账采用 90 秒、单次 approvalId，绑定会话/账户/网络/收款人/金额/nonce/gas。用户明确二次确认后，主进程重验链、nonce、余额和每个异步阶段的期限/会话，签名后广播前再次核验。锁定、改密、账户/网络变更、取消和新准备会失效旧审批；广播不确定时返回公开交易哈希，不自动重试。仅允许 18 位正数原生金额、固定空 data；准备和确认都核验收款代码为 `0x`，并拒绝 <= `0xffff` 的低位预编译/保留地址。RPC 的链身份与代码响应仍依赖用户选定端点；不宣称可抵御恶意节点谎报或操作系统被控制。

实际执行：

- npm install --save-exact ethers@6.15.0：固定运行依赖并同步锁文件；版本同步为 `0.1.0-preview.3`，未升级既有 Electron / electron-builder。
- npm run check：**16 个 JavaScript 文件**及元数据通过。
- npm test：**50 项全部通过**。包含 18 项 WalletService 生产模块测试、7 项新增钱包 UI 事件替身测试及既有 25 项网络/产物/来源测试。测试只用本目录 tmp 下临时身份与替身 RPC，完成后清理。
- 关键回归：密码/认证元数据/密文破坏，导入不可覆盖、重启锁定、改密旧密码拒绝、秘密字段及时清理、备份到期、晚到备份不显示、精确解析实际原始签名、负数/超精度/data 拒绝、错链/nonce/余额变化、单次并发确认、晚到 prepare/network、KDF 中锁定、RPC 和签名期间过期、合约代码/委托代码/保留预编译拒绝。
- npm run build 与 npm run package:dir：**10 个运行文件**，Windows x64 目录包成功输出至 `release/0.1.0-preview.3/`，保留 preview.1/2；没有启动 EXE 或安装器。
- ASAR 1,483 项条目（含目录）；10 个运行文件哈希逐一匹配源码与清单。包含 ethers 6.15.0 及 8 个传递生产依赖、所需许可；未包含测试身份、vault、数据目录、测试/临时目录、扩展或 Electron 构建依赖。解包到新临时目录后，递归核验各依赖在包内解析，实际导入打包的 WalletService 并初始化空测试目录成功，再删除临时目录。
- EXE ProductName / FileDescription 为 `superfast Wallet Preview`，ProductVersion 为 `0.1.0.0`，FileVersion 为 `0.1.0-preview.3`。仍为默认 Electron 图标，无发布证书。公开包检查结果保存在 [package-verification-preview3-20261027.json](package-verification-preview3-20261027.json) 和 `release/0.1.0-preview.3/verification.json`。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `win-unpacked/superfast Wallet Preview.exe` | 246588928 | `32d91e976fc45dc7116b398944f4ba827b89a3c6fdc30e2809e0e4aa33cb94db` |
| `win-unpacked/resources/app.asar` | 15811197 | `3fc5496be320b18a8c10bc2703c7a4cab980ac677e3ae3854582ecfd7dd155f2` |

### 生产 WalletService 的真实链验收

根任务使用包含收款代码/预编译限制的最终生产服务与 Windows 原生 `superfastd` 在新的隔离链上验收；公开报告 [chain-verification-preview3-20261027.json](chain-verification-preview3-20261027.json)，原始报告保存在 `superfast-node/tmp/superfast-stage-cosmos-windows-wallet-1793114178690-67a08a6e/verification.json`。使用临时测试身份和资金，Cosmos ID `superfast-local-1793114178690`，EVM ID `1793114178690`，节点二进制 SHA-256 `d9aee927e98ff4039950f1e6d4869571fc0f41a65c5b992b891610f969e5398b`。

- 创建备份确认、助记词及私钥导入、覆盖拒绝、密码备份/改密/错密码、锁定/换网使审批失效、重启后锁定且可恢复、审批单次与客户端内容篡改不影响快照均通过。
- 真实发送 **1 asfast**，交易 `0xeee98a74b1621cdadde97dc379460115cc15602390d3ac88e029225a66ced3ee`，区块 5，成功。
- 真实发送 **1.000000000000000001 SFAST**，交易 `0xbd32500e991b75b1771092e1eb0a02ad12f43501c9ebbde2386118cb0fbda359`，区块 6，成功。每笔实际手续费 `23625000000000 asfast`，收款合计 `1000000000000000002 asfast`。
- 节点重启后状态持久化通过；两次节点均优雅停止、没有强制终止，临时身份已清理、端口已释放。
- 此报告对应最终生产服务；收款限制拒绝路径另有上述自动化回归。报告不代表 Electron GUI 或安装验收，`actualDesktopUI:false`。

尚未实现/验证：多账户、ERC20 转账、DApp/任意消息签名、硬件钱包、Chrome 扩展运行与授权桥接、正式网络识别；GUI 运行、安装/升级/卸载、发布证书、完整安全审计。JavaScript 秘密字符串不能保证内存物理清零，预览不得被描述为已完成生产安全审计。

2026-10-27 最终跨项目交接：`inspectExtension` 实际检查 `../extension/dist` 的 superfast MV3 `0.1.0` 产物，通过独立名称、Manifest、类型/链接、大小边界和全部摘要检查。共 1,136 文件、114,844,857 字节，整体 SHA-256 `fdd72dd0821c397e723643dc1a9eb56cd0525c10610cbab18ea7256e3ce95b1d`。摘要结果见 `../extension/docs/build-20261027.json`；原完整 receipt 在忽略目录 `tmp/extension-preview-final-receipt.json`。执行和签名门禁仍关闭；本检查不启动 GUI 或加载扩展。

## 2026-10-27 · 0.1.0-preview.2

修复网络检查显示旧账户/旧网络结果的问题：原实现只禁用提交按钮，等待期间编辑 RPC、Chain ID 或地址后，旧响应仍会出现在新输入下。现在输入事件立即清除观察和错误；每个请求绑定版本与三项输入快照，只有版本、当前输入、返回 Chain ID 与返回地址均匹配才显示。改走再改回也必须重新查询，旧错误不污染当前状态，查询结果明确展示其接口与地址。

本地扩展检查为未压缩开发包放宽至单文件 **64 MiB**，总大小仍为 **300 MiB**；允许静态 `.mp3` 通知音频，仍拒绝 `.exe`、`.bat`、链接、隐藏文件及其他既有限制。检查不加载扩展、不提供签名。完整真实扩展构建产物交接需在扩展最终构建后另行运行 `inspect:extension`；下述测试是隔离的产物替身检查。

已执行：

- 版本与锁文件同步为 `0.1.0-preview.2`；依赖版本未改变，`npm ci` 通过。
- `npm run check`：12 个 JavaScript 文件及元数据通过。
- `npm test`：**25 项测试全部通过**。包含 12 项新增 DOM/VM 异步回归：查询中分别修改三项输入、已完成结果失效、切走再切回、没有输入事件的值变化、旧错误失效、当前错误展示、禁止重叠查询、响应地址/ID 不匹配、可选空地址与精确余额字符串。
- 产物测试实际创建 64 MiB 文件并验证可检查；64 MiB + 1 字节拒绝；静态 MP3 可检查，EXE / BAT 拒绝，检查结果执行与签名门禁仍为 false。
- `npm run build`：8 个运行文件及清单生成。
- `npm run package:dir`：Windows x64 目录包生成于 `release/0.1.0-preview.2/`，旧 `preview.1` 保留。打包目录改为从包版本派生，未执行 EXE、安装器或发布。
- 包内 `package.json` 与构建清单均为 `0.1.0-preview.2`；逐一读取 ASAR 内 8 个运行文件，与当前源码及清单 SHA-256 全部一致。ASAR 16 项条目（含目录），未包含 node_modules、真实扩展、数据、临时身份或签名材料。
- EXE 属性：ProductName / FileDescription 为 `superfast Wallet Preview`，ProductVersion `0.1.0.0`，FileVersion `0.1.0-preview.2`。仍为默认 Electron 图标、无发布证书。

当前产物摘要（公开复核结果另存 `release/0.1.0-preview.2/verification.json`）：

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `win-unpacked/superfast Wallet Preview.exe` | 246588928 | `34eb9296fbb72452467e46dddfaf5ca525430f4671b3b984ce032e969e83f0c1` |
| `win-unpacked/resources/app.asar` | 37608 | `f7ded2f0662e70f0d448f3e894b4f5ac0bc80826072c0708d875d4ba6fad00b7` |

### Windows 生产 RPC 模块的真实链验收

独立 `extension/tools/keyring-chain-smoke.cjs` 实际动态导入本项目 `src/rpc.mjs` 的 `inspectNetwork`，连接 Windows 原生 `superfastd` 新隔离开发节点。公开证据位于 [verification.json](../../../superfast-node/tmp/superfast-stage-cosmos-wallet-keyring-1793112486941-62cf6b59/verification.json)；本次 UI/产物修复未修改该 RPC 模块，也没有重启节点。

- Cosmos Chain ID `superfast-local-1793112486941`，EVM ID `1793112486941`，观察区块 `5`。
- 模块精确返回 `balanceRaw = 1000000000000000002`、`balanceSfast = 1.000000000000000002`、`decimals = 18`，错误预期 Chain ID 被拒绝。
- 报告明确 `actual_desktop_ui:false`、`networkVerifiedAsSuperfast:false`。使用临时测试资金，节点已停、端口释放、临时身份已清理。
- 这是生产 RPC 函数的真实节点验收；不是 Windows GUI、宿主签名层或安装验收。Node VM 回归也不等同真实 DOM 渲染或 Electron 生命周期实测。

当前仍未完成：Windows 主进程密钥库/账户管理/逐笔签名授权、助记词、转账、ERC20、DApp 和 MV3 扩展执行适配；GUI 运行、安装/升级/卸载、正式发布签名及完整安全审计。扩展执行和签名始终关闭。

## 2026-10-27 · 0.1.0-preview.1

本次为独立桌面宿主初始实现。参考 RabbyDesktop v0.41.5-prod / 39b04238052ba559ccae1c962cbafcfb3286ca4c，未迁入上游应用代码。

已实现：
- 主进程执行三个固定只读 EVM RPC，先核对预期 Chain ID；18 位金额与区块高度使用精确整数/字符串。
- 本地扩展产物接口与稳定 SHA-256 摘要；拒绝上游品牌、扩展 key、更新 URL、链接和不允许的产物。
- 渲染窗口隔离、主窗口主 frame 来源校验、专用 IPC、资源白名单、禁止导航/弹窗/权限和渲染层网络。
- 独立数据目录归属标记；拒绝已有其他数据；无数据迁移与 AppData 回退。
- 固定依赖的构建与 Windows 打包入口；无自动下载 RabbyX、遥测、发布或自动更新。

已执行：
- Node.js v24.16.0 / npm 11.13.0 / Windows。
- npm run check：11 个 JavaScript 文件语法与 JSON 元数据检查通过。
- npm ci：固定锁文件依赖安装完成；开发 Electron 二进制通过 node node_modules/electron/install.js 补齐。
- npm test：12 项测试通过。RPC 使用回环替身；数据与产物使用 tmp/host-test-* 临时目录并在测试结束删除。包括 Windows 目录联接、文件大小及目录层级拒绝。
- npm run build：8 个运行文件与 build-manifest.json 生成成功。
- npm run package:dir：x64 Windows 未打包目录构建通过，输出 release/0.1.0-preview.1/win-unpacked/superfast Wallet Preview.exe；未执行 GUI。
- EXE 文件属性：ProductName / FileDescription 为 superfast Wallet Preview，Windows 数字 ProductVersion 为 0.1.0.0；包内 package.json 版本为 0.1.0-preview.1。
- ASAR 白名单核对：仅含 8 个运行文件、构建清单、package.json、UPSTREAM.json、第三方声明与上游许可证；无扩展、node_modules、tmp、数据、身份或凭据。
- 当前使用 Electron 默认图标，尚未设计正式品牌图标。构建与包内容检查不代表实际启动、钱包功能或安装验收。

尚未验证/实现：
- 真正 Windows 原生签名层、钱包账户管理、助记词、转账、ERC20 或 DApp 签名。
- Electron 钱包扩展 API 适配；当前执行门禁始终关闭。MV3 或 MV2 产物检查通过不代表能运行扩展。
- 真实链 RPC、真实钱包、GUI/设备交互和干净 Windows 安装/升级/卸载。
- 对外发布证书与软件供应链/完整安全审计。

