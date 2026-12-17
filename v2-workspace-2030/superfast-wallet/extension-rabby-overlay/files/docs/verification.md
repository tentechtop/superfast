# superfast Wallet 扩展验证记录

日期：2026-10-27。平台 Windows x64，Node.js 24.16.0，仓库 Yarn 4.14.1。上游固定 Rabby `v0.94.13`，提交 `bae583c63ea45ffad1cb5a40ce46e9e17db85218`，独立 Manifest 版本 `0.1.0`。

## 实现与源码

- 保留完整上游源码、锁文件和 MIT/品牌限制；增加自有 Manifest、主要品牌资产、EIP-6963 身份与独立页面消息通道。
- 增加 superfast 专用自定义网络入口、EVM/REST ID 一致性检查、18 位精确金额工具与错误处理。
- Windows 原生 Node 构建替代 shell 清理，单独开发构建不注入上游 Warden 或发布凭据。
- 禁用此构建的行为追踪、Sentry 和卸载回传；移除页面 Matomo 装载；后台/UI/offscreen 前置 fetch/XHR 的上游域名策略。仅覆盖文档声明的 HTTP 路径，未声称完整外连审计完成。
- 上游 Rabby/DeBank 网页不再拥有打开本产品窗口和切账户的专用入口。保留逐笔签名审批和后台 keyring 的原有逻辑。

## 已执行检查

最终联合回归：独立 `tsc --noEmit --skipLibCheck` 通过；9 个相关 Jest suite **228 项全部通过**，覆盖以下本轮新增与受影响路径。这不是上游全部测试套件。

- `yarn install --immutable --mode=skip-build` 成功，随后逐个应用原有 patch-package 固定补丁。依赖版本未升级；上游已有 peer dependency 警告保留。
- 新网络工具 68 项 Jest 检查通过：链 ID、HTTP/HTTPS、回环、无效地址、超时/取消、两端不一致、精确金额。
- 上游审批签名、RPC approval guards、追踪偏好及新增品牌/通道边界回归通过。
- 上游打开桌面策略、内部入口、扩展更新服务与新增 fork 权限策略回归通过。
- 新 transport 17 项检查通过：发出请求前拒绝、URL/Request/相对路径、尾点域名、错误透传、保留 body、重复安装和 XHR 重新打开失效。
- `tools/check-superfast-locales.cjs` 对固定上游逐项比较 57,374 个字符串，确认仅产品名替换，键、占位符、标签和跳过元数据保留。不是补全原上游缺失翻译。
- 独立 TypeScript 检查、修改文件 ESLint 以及 `git diff --check` 通过。首轮构建的控制字符正则 lint 问题已改用字符码校验，原 68 项测试重跑通过。

## 真实 keyring / Windows 节点

`tools/keyring-smoke.cjs` 直接调用固定的 Rabby SimpleKeyring、EthereumJS Transaction 和 browser-passworder。随机 Chain ID 与允许上界 `999999999999999` 分别通过 12 项加解密、错误密码/篡改、legacy/type-2 签名与恢复检查，没有替换成 ethers Wallet。

`tools/keyring-chain-smoke.cjs` 已在本工作区新 Windows 节点完成实际广播、费用、余额、重启和拒绝路径；见 [详细验收](keyring-test.md) 与 [公开 JSON](windows-keyring-20261027.json)。节点已停止，端口释放，临时身份清理。Windows RPC 生产模块参与了这次真实余额读取。

这证明实际签名依赖与链协议可工作；测试没有执行浏览器后台完整 KeyringService 或用户点击批准流程，不等于扩展整条交互已验收。

## 构建与仍待验收

最终 `build:superfast` 已成功，webpack 生成 1,136 个文件（114,844,857 字节），包内身份/通道/HTTP guard/许可检查全部通过。Windows `inspectExtension` 生产检查器已实际读取最终 `dist/` 并完成全文件摘要，见 [产物检查结果](build-20261027.json)。整体摘要为 `fdd72dd0821c397e723643dc1a9eb56cd0525c10610cbab18ea7256e3ce95b1d`；它标识本次产物，不是发布签名或安全审计证明。

检查结果中的 `executionAllowed:false` / `signingAllowed:false` 是 Windows 宿主对 MV3 执行的门禁状态：检查通过不会加载扩展或授权签名。Chrome/Edge 仍需按开发说明手动加载后独立验收。

构建入口 `node tools/build-superfast.cjs`；产物在 `dist/`。构建后自动核对 Manifest、独立 provider、通道、三个扩展上下文的 HTTP guard、无 Matomo HTML 入口和许可证，文件 SHA-256 清单写入忽略目录 `tmp/superfast-build-verification.json`。

预览保留未压缩 JS。上游 `ox` 的两个动态依赖警告、Browserslist 数据年龄提示不被伪报成无警告构建；未升级锁定依赖来消除提示。应用商店体积优化与第三方功能删减尚未完成。

未执行 Chrome/Edge 加载、DApp 点击授权、服务工作线程休眠、锁定/多账户切换的真实 UI、与其他钱包并存或硬件钱包操作。未提供 Cosmos 原生签名/质押/治理 UI，未发行应用商店包。云功能入口、次级营销素材和完整供应链/安全审计仍待清理与验收。Windows、Android 的观察版边界各见其独立验证记录。
