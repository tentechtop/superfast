# superfast Windows：直接基于 Rabby Desktop 的主线

**接续进度：已完成源码适配、主进程与渲染器构建、原生 HID/USB ABI 核验和本地 RabbyX 接入。** 实际 Electron 运行测试覆盖原 keyring 创建/导入/锁定/改密及独立进程重启；RabbyX 密钥库在隔离 Cosmos EVM 链完成两类真实交易。当前构建、证据与限制以 [验证记录](docs/rabby-verification.md) 为准。以下是首次检出时的来源和差异审查历史，其中“尚未安装/构建”等描述不是当前状态。

用户明确要求各端采用 Rabby 上游。此目录已克隆官方完整 Rabby Desktop 工作树，保留 Git 历史，并检出固定 `v0.41.5-prod` / `39b04238052ba559ccae1c962cbafcfb3286ca4c`，共 1,694 个上游跟踪文件。采用 Git blob 按需获取的 partial clone，非 shallow 仓库。不是自研 Electron 表单换皮；后续复用这里的 React UI、路由、组件、桌面生命周期和 Rabby 扩展桥接。

旧 `windows/src/` 与 `windows/release/0.1.0-preview.3/` 属于停止迭代的独立原生预览，本轮没有改动或迁移其数据。旧 WalletService 不接入本主线。上游应用文件此时保持原样；仅增加本说明、来源元数据及本地约束。

## 许可与固定来源

- 官方仓库：[RabbyHub/RabbyDesktop](https://github.com/RabbyHub/RabbyDesktop)。tag 对象 `c40b541dca36d78ef00013a1c94d017f6d6067f6` 指向上述提交；完整记录见 `SUPERFAST_UPSTREAM.json`。
- 根 [LICENSE](LICENSE) 为 MIT 并附带品牌/Logo 再发行限制。代码可复用，须保留版权与许可；自有产品需使用 superfast 名称和图标，不能以 Rabby 官方产品名义分发。
- 查询时 GitHub latest release 指向 `v0.41.3-prod`；本工程选的是已经存在的固定 `v0.41.5-prod` tag，不把它冒称为 latest release。
- 第三方依赖、字体和素材需单独保留/核查许可；`assets/fonts/SF-Pro*` 不应因仓库根 LICENSE 而直接认定可供 Windows 再发行，优先改为系统字体或有明确授权字体。

## 实际上游技术栈和可复用代码

从本提交的 `package-lock.json` 核对：React / React DOM **18.2.0**、TypeScript **4.7.4**、Electron **29.4.6**、Webpack **5.74.0**、Ant Design **4.23.1**、electron-builder **24.13.3**、`@rabby-wallet/electron-chrome-extensions` **3.9.13**。不是沿用旧预览的 Electron 44 和 ethers 6 钱包服务。Node engines 声明 `>=18.18.2`；实际 Windows 工具链兼容需要构建确认。

| 功能 | 直接复用的上游位置 |
| --- | --- |
| 欢迎、导入、设置密码、解锁 | `src/renderer/routes/Welcome`、`Import`、`ImportBy`、`Unlock` |
| 资产首页及自定义链资产 | `src/renderer/routes/Home`，含 `CustomTestnetTokenTable` |
| 转账、接收和账户详情 | `src/renderer/routes/SendToken`、`src/renderer/components/ReceiveModal`、`AddressDetailModal` |
| 自定义 RPC/网络 | `src/renderer/hooks/useCustomRPC.ts`、`routes/Settings/components/CustomRPCModal`、`CustomTestnet` |
| Electron 主窗口、标签页、弹窗 | `src/main/streams/mainWindow.ts`、`tabbedBrowserWindow.ts`、`src/main/browser/` |
| 桌面与钱包扩展桥接 | `src/main/streams/session.ts`、`rabbyExt.ts`、`rabbyIpcQuery/`、`src/renderer/ipcRequest/rabbyx.ts` |

## 运行前必须完成的差异

| 范围 | 已核实的上游行为 | superfast 需要的具体差异 |
| --- | --- | --- |
| 扩展来源 | `package.json` 的 postinstall 调用 `scripts/install_rabbyx.sh`，直接下载官方 `RabbyX-v0.93.20-2b3f0f0.zip`，写入 `assets/chrome_exts/rabby` | 改为明确固定提交、许可和校验摘要的本地兼容扩展构建交接；不得默认下载官方运行二进制 |
| 桌面桥接 | `rabbyExt.ts` 等待 Electron `backgroundPage`、扩展 `blank.html` 和 `rabbyx-initialized`；`rabbyIpcQuery/_base.ts` 在背景页分发 `rabbyx-rpc-query` | 找到兼容桌面 Rabby/RabbyX 源码分支并固定；当前浏览器 MV3 service-worker 包不能直接冒充兼容包。加载识别还使用扩展名称包含 rabby，改品牌时需换成明确产物身份 |
| 应用身份 | root 与 `release/app/package.json`、`electron-builder.config.js`、`src/isomorphic/constants.ts`、菜单/标题/资产图标仍是 Rabby | 使用独立 superfast package/product/appId、图标、名称、UA和协议；保留上游归属说明。内部 controller 方法与消息名不盲目全局替换 |
| 数据隔离 | `src/main/utils/store.ts` 基于 AppData userData，另有用户目录 `.rabby-desktop/local_fs`；`app.ts` 初始化旧品牌数据路径 | 在 app.ready 与存储初始化前确定独立可写 superfast 数据目录，不加载官方 Rabby 或旧 preview 数据，不自动迁移 |
| 卸载 | NSIS `deleteAppDataOnUninstall:true` | 必须关闭自动删数据，保留钱包和用户目录；独立新版本输出，不覆盖已有产物 |
| 更新、发布、签名 | `src/main/updater/updater.ts`、`streams/updater.ts` 使用 download.rabby.io；builder 使用官方 update URL、证书入口和发布身份 | 开发 fork 禁用官方更新与发布、证书发现和自动签名；正式发布另建自有签名/更新策略 |
| 遥测 | `src/main/utils/app.ts` 初始化 Sentry 与 crashReporter 上传；`renderer/utils/rendererReport.ts` 初始化 Sentry；`matomo-request.ts` 向 matomo.debank.com 发事件；`isomorphic/stats.ts` 使用 SITE.rabbyDesktop | 禁用官方采集/崩溃上传/统计身份，明确验证应用自己的网络请求；不改 DApp 任意网页的网络全局 |
| 密码与自动解锁 | `_base.ts` 要求 `RABBY_DESKTOP_KR_PWD`；生产 webpack 将环境值嵌入，`lockWallet.ts` 可以用内置密码 boot/自动 unlock | 不寻找或复用官方秘密，不用全用户共用硬编码密码换取启动。复用 Rabby keyring/controller，但改为用户主动设置/验证密码及明确锁定语义；重新审查秘密跨进程与日志边界 |
| superfast 网络 | 原有 CustomTestnet、CustomRPC、自定义资产 UI 已存在；资产/OpenAPI 路径依赖钱包扩展及 Rabby/DeBank 服务 | 挂接已有自定义网络机制、明确用户 RPC/Chain ID和18位SFAST；未配置正式公共网络。不把 API 不可用包装为空资产/假成功 |
| 原生模块 | `release/app/package-lock.json` 固定 node-hid **2.1.2**、usb **2.6.0**，由 electron-rebuild 针对 Electron ABI 重建 | 保留双 package/lock 结构，Windows x64需匹配Node架构；无可用预编译件时需要本机C++/Python构建工具，不能直接挪旧node_modules |

## Windows 构建路径

上游正式提供 `npm run package:win32:x64`，最终使用 NSIS。根 `package.json` 的 preinstall 会在 `release/app` 执行 npm install，postinstall 又会重建模块、生成 DLL 并下载 RabbyX。官方 CI 使用 Windows self-hosted runner 和 Bash，并含上传/通知/签名凭据；不能原封不动执行发布脚本。

下一步顺序：

1. 在保留上游锁文件的基础上，先实现独立品牌、数据隔离、禁用下载/更新/遥测/发布和安全密码流程；建立可测试的 fork 配置。
2. 固定有许可的桌面兼容 Rabby 扩展源码，构建到明确本地产物路径，核验 Manifest/background/blank页/IPC协议，再接入 Desktop；不接旧自研钱包服务。
3. 受控获取两套依赖（安装阶段禁自动脚本），单独执行核验后的 native rebuild、patch-package 与 webpack 构建。先编译，再做独立数据目录的桥接及账户/转账测试。
4. 创建、导入、锁定、审批、18位 SFAST、错误链/重放、网络隔离与包内资源检查通过后，构建新的 superfast Windows 目录包/安装包。源码就位不等于这些验证完成。

当前实际完成：许可/固定提交核对，源码检出，上游工作树无修改，双锁文件/Windows构建/桥接/身份与服务差异审查。尚未安装依赖、构建新 fork、运行 GUI、载入扩展或验证钱包；没有发布、读取真实钱包、执行安装器或启动节点。
