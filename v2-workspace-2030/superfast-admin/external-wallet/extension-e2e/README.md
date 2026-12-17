# 实际 MetaMask Flask 扩展验收

2026-10-25 稳定版接续：当前 Snap 0.1.1、管理端 preview.16。run.mjs 显式选择 Flask 入口并在新的本机链上验证六项场景。普通版 npm 候选另由 stable-gate.mjs 测试，不把拒绝安装算作成功签名。

```powershell
# 当前版 Windows 包及前端/Snap 构建完成后；snap:prepare 的输出不可覆盖。
npm run snap:prepare -- --candidate=snap-candidate-r2
npm run snap:preflight
pwsh -NoProfile -File external-wallet/extension-e2e/prepare-stable.ps1
node external-wallet/extension-e2e/stable-gate.mjs
node external-wallet/extension-e2e/stable-gate.mjs --flask-control
```

prepare-stable 依赖下文 prepare.ps1 已下载的公开 CFT/Flask 程序，只复用程序文件，每次均新建 profile。stable-gate 用自包含 tgz 回放**仅该候选的 npm HTTP 响应**，不是实际 npm 发布；官方策略和独立签名原样下载，经官方验证器和扩展原公钥校验后重放，未修改允许列表。普通 MetaMask 13.53.0 必须明确返回 not on the allowlist；同归档必须在 Flask 13.50.0 实际安装成功。完整范围与未执行项见 [本轮记录](../../docs/metamask-stable-preflight-20261025.md)。

这是 Windows 上的独立浏览器功能验收，使用未改动的官方 Flask 13.50.0、Chrome for Testing 156.0.8078.47 和固定 Playwright 1.64.1。不使用 mock provider、私有控制器批准、关闭沙箱或修改 LavaMoat。Chrome 侧边栏不在 Playwright 页面清单内，因此仅通过 CDP 隔离 DOM 和真实输入事件操作其原有确认界面。

运行依赖完整相邻工作区、Node 24+、PowerShell 7、当前版 Windows 分发包、当前已构建前端和 Snap。遵守各级 AGENTS.md；本轮用户仅授权新建独立无头浏览器的交互，不代表可操作现有浏览器或真实钱包。

在 superfast-admin 中执行：

```powershell
# 先通过统一 package:windows 生成当前版包；不要覆盖旧输出。
pwsh -NoProfile -File external-wallet/extension-e2e/prepare.ps1
npm ci --ignore-scripts --prefix external-wallet/extension-e2e
node external-wallet/extension-e2e/run.mjs
```

prepare 下载并校验固定官方 ZIP，创建 `.local/snap-extension-e2e-*`；仅为新浏览器程序目录添加 Windows AppContainer 读取/执行权限，保留正常沙箱。不会打开现有浏览器。run 每次再创建新 profile、新随机 BIP39 合成钱包和 `superfast-node/tmp/superfast-stage-snap-extension-*` 四节点链。密码/助记词仅内存传给新扩展，测试报告不记录；不使用系统剪贴板、录像、HAR 或包含秘密的 trace。

测试浏览器拦截非回环网络请求，避免 MetaMask 自动发现公共链账户。固定 DApp 监听 `127.0.0.1:39765`。Snap 监听 `127.0.0.2:8080`，仅在新浏览器用 host resolver 将 localhost 指向该地址，原 Snap ID、来源权限和既有 `127.0.0.1:8080` 服务保持。端口冲突则失败，不停止其他进程。

覆盖：实际安装和链身份确认、公开地址、核心报价/1 lamport 转账/最终回执与余额、Reject 不提交、Lock 后请求必须解锁且再确认、MetaMask 设置中 Connected sites → Disconnect 撤销 wallet_snap 权限、重新安装授权后保持地址且不重发。报告统计 `/api/wallet/submit` 请求数，必须恰为 1；拒绝/锁定/撤权时双方余额保持。最终检查缺失交易时间显示未知。

报告在活动隔离目录的 `actual-extension-acceptance.json`，链副本在对应 stage 的 `extension-chain.json`。finally 关闭本次浏览器、回环服务和所属四节点，复查端口释放；保留合成测试目录供核对，不触碰稳定性测试。若 shell/机器被强制中断，先核实所属进程再处理，禁止根据名称批量终止。

13.52/13.53 的当前启动失败、实测环境、交付包与未执行范围见 [本轮记录](../../docs/metamask-extension-acceptance-20261025.md)。通过本地开发 Snap 不代表稳定版允许列表、发布、其他钱包、Ethereum RPC 或公网验收。
