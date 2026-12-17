# 2026-11-07 Cosmos 0.3.0-preview.9 交付与证据

本轮仅修改管理端功能与构建，Go 链规则保持。操作见 [钱包、软件密码与治理](cosmos-wallet-and-governance.md)。

## 实现

- 首次创建/恢复钱包并设置软件密码才能进入；每次启动锁定。新建 12/24 词钱包、随机三词备份确认、恢复、当前钱包选择、密码确认备份、修改密码，最多 32 个独立钱包。
- 密码为本机加密密码，采用 scrypt + AES-256-GCM 加密整个库，不是 BIP39 附加口令；Coin-60 路径，与旧 Ed25519 钱包分开。手动锁定/锁屏/休眠清理会话，功能 IPC 在主进程解锁门禁后执行。没有通用签名 IPC，不自动保存软件密码。
- 创世主模式新增链上状态、治理初始化、founder 受益人绑定，支持本机成员签名和公开签名文件导入导出。固定原创世账户才能初始化；绑定须满足实际链上 M-of-N。签名前重建 MsgExecute/body/auth，绑定链、账户序号、genesis、手续费和超时高度，验证外部签名；广播前保存哈希，超时仅查询而不重发。
- 连续曲率圆角统一到卡片、按钮、输入框、弹窗、下拉菜单，保留 select 原生键盘语义。侧栏包含钱包、节点、创世组网/治理、日志、服务器和设置。

## 实际检查

1. `npm run check`、`npm test`（94 项 Node 测试、41 项 Vitest）、`npm run build` 通过。新测试覆盖加密文件无明文、确定性恢复、独立钱包、密码更改、错误密码/延迟、锁定异步操作、助记词短时显示、可信 IPC、状态启用禁用、真实双密钥签名与伪造签名拒绝、保存记录篡改拒签、序号变化拒绝和广播超时不重发。最终 RPC 编码及锁定竞态修复后相关 9 项测试重跑通过。
2. 原生 Windows 新网络：`../../superfast-node/tmp/superfast-stage-cosmos-wallet-native-I09Zs1/verification.json`。真实启动 4 个独立验证者，查询经济状态/账户，用临时验证者向公开授权地址及两个新临时钱包提供测试手续费；钱包主进程所用签名算法签署一笔测试银行转账，原生链确认成功。交易哈希 `7E772F572FD7C639F0A2E504750D56109736453B2DDC7849AD3C938DCDDBFB5D`。重新加密解锁后地址一致，4 个节点全部安全停止，16 个端口可重绑定。
3. 原生查询生成了只接受固定 Ed25519 原创世签名的初始化包，并验证普通本机钱包不能签署/提交该初始化。**没有原创世秘密，未在真实网络提交治理初始化或 founder 绑定。** 成功路径在 Node 中采用模拟链状态 + 真实临时密钥密码学验证；另外运行相邻链现有 `go test ./app -run '^TestFixedGenesisAndGovernanceStateMachine$' -count=1` 通过，这是内存应用模块状态机验证，不是外部钱包端到端治理验收。
4. 原生验证早期发现 CometBFT POST `abci_query.data` 应使用无 0x 前缀的十六进制，`tx.hash` 应使用 Base64；已修复并通过最终原生确认。测试辅助转账初次手续费低于最低 gas 费，修正测试脚本后重新创建隔离网络验收；生产治理固定费用保持 0.001 SFAST。失败测试节点也均停止、端口释放。
5. 独立无头 Edge + 模拟桥接验证欢迎、解锁、创建钱包、节点、真实打开的模式下拉菜单、钱包、治理及 760px 窄窗口，共 9 个画面，无横向溢出/脚本错误。验证 CSS 连续曲率和 base-select 能力，逐图检查主要页面；证据 `.local/cosmos-preview9-layout-NqwN8V/`。截图中的钱包地址/链状态均为模拟值。
6. 新依赖固定 ethers 6.15.0、cosmjs-types 0.10.1、@cosmjs/encoding 0.36.0，更新 lock 并执行 npm ci。钱包运行库使用现有锁定 Rolldown 打包，许可证及参与构建的源码/锁文件哈希进入安装资源；避免携带整个 node_modules 或任何钱包库/测试身份。

## 分发与边界

产物位置：`release/cosmos/0.3.0-preview.9/windows-x64/superfast-Cosmos-Node-0.3.0-preview.9-Setup-x64.exe`。安装包校验和、字节数和运行库哈希以同目录 `verification.json` / `SHA256SUMS.txt` 为准。Setup 按程序文件清单保留 data 和独立节点目录。

- 大小：195,643,388 字节；Setup SHA-256：`fdb17fcfb0a795b2069cbe62816a4a85928b1791920e875d3ae64dad4e517d91`。
- ASAR SHA-256：`0381c31119c2ab6f9f9fc3cab1aee791964c3eea9bdfe9cd6d18f65faece3f73`；钱包运行库：`eaca87914a9f27a4839a1b9ccc778690a02021c48cfa782b5fe799bce09ae0b3`。
- 145 个安装载荷文件与打包目录完全匹配，ASAR 文件白名单/源码、Windows/Linux 核心、钱包/SSH 运行库、程序卸载清单与 data 保留检查通过。解包后的钱包运行库可独立导入。验包 JSON 后补充已验证的钱包运行库哈希，不改变 EXE。
- 在全新 `superfast-node/tmp/superfast-stage-cosmos-installed-c6bd6ff5d8/application/` 实际启动解包程序，出现主窗口和 renderer；单次到窗口 1974 ms，重复启动与正常关闭退出码均为 0，数据位于隔离安装目录，未启动节点。证据为该 stage 的 `installed-payload-startup.json`。单次启动样本不是冷启动性能保证。
- 固定 Electron 44.9.1 / Chromium 152.0.7977.167 的隐藏测试窗口实际确认 `corner-shape: superellipse(2)` 与 `appearance: base-select` 均支持；不是仅凭浏览器版本推测。

本版仍为未签名预览。未执行用户安装、升级、卸载，没有操作用户已有网络或真实钱包。原始授权账户的外部签名工具适配、真实跨用户多签、远程服务器/Docker 和正式网络发行仍未验收。钱包银行转账的测试不代表面板提供普通转账功能。
