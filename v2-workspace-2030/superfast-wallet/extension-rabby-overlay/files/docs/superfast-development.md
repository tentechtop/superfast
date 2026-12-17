# superfast 扩展开发与验收边界

本工程基于完整 Rabby v0.94.13 源码，不是仅引用 npm 钱包 SDK 的空壳。原有后台 keyring、审批流程、资产与交易 UI、DApp 消息桥接和依赖锁文件保留；`UPSTREAM.json` 固定实际提交，`LICENSE` 保留上游许可。内部类型名、模块名和协议方法仍有 Rabby 字样，不能靠全库替换标识符改变其安全语义。

当前支持 Chrome / Edge MV3 开发构建，输出版本 `0.1.0-dev`。主安装图标、主要产品 Logo、界面文案、浏览器 Manifest、EIP-6963 名称/RDNS 和 DApp 的 `window.superfast` 已独立化。消息通道改为 `superfast-content-script` / `superfast-page-provider`，避免与原 Rabby 同时安装时串线。内部 `rabby:*` RPC 方法仍在本扩展私有通信内使用。

## Windows 构建

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-wallet\extension'
node .yarn/releases/yarn-4.14.1.cjs install --immutable --mode=skip-build
node .yarn/releases/yarn-4.14.1.cjs exec patch-package
node tools/build-superfast.cjs
```

使用 Node.js 24+ 与仓库自带 Yarn 4.14.1。此机器 PATH 的 `yarn` 是另一软件命令，所以始终显式调用仓库 Yarn。依赖版本未升级。跳过自动安装脚本后单独执行仓库已固定的 patch-package；硬件钱包原生依赖不在本次验收范围内。

只使用 `build:superfast` / 上述构建入口。原上游构建、发布和上传脚本保留用于源码对照，不作为本产品交付入口。自有入口使用 Node 文件 API，清理范围限定在本工程 `dist/`，无需 WSL/Linux 命令。当前预览不压缩 JS，便于排错，不注入上游 Warden 插件或发布凭据。

在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，手动选择“加载已解压的扩展”，目录为 `extension/dist`。此操作尚未代用户执行。扩展未固定发行公钥，因此 ID 由浏览器本地生成；节点白名单应填写实际安装 ID，不能复制别人的 ID。

## superfast 使用路径

1. 在扩展内创建全新的临时测试账户，或导入专门用于测试的临时账户。
2. 打开“设置 → 自定义网络 → 添加 superfast 网络”。填写实际 Cosmos Chain ID、EVM RPC、Cosmos REST，没有预设主网或公网服务。
3. 专用表单验证两端 Chain ID 一致，然后交由现有后台自定义网络服务再次核验 EVM ID。精度固定 18 位，原生符号 SFAST。
4. 在资产/代币选择器切到“自定义网络 / Testnets”页。已有自定义链资产、Gas、签名和广播路径直接调用所选 RPC。

链 ID 一致只能发现配置错误，不能证明节点可信。REST 校验只发生于专用新增表单；通用自定义链与 DApp AddChain 不等于经过该校验，保存后也不持续验证 Cosmos REST。当前仍沿用上游“自定义网络/Testnet”分类，不能据此声称正式主网已发布。

节点 EVM 与 REST 若收到扩展 Origin，均需显式白名单 `chrome-extension://实际32位扩展ID`。当前节点已增加精确 ID 支持；不使用通配符。HTTP 只允许本机回环，其他节点要求 HTTPS。

## 服务与未完成功能

- superfast 构建关闭 GA/Matomo 的行为追踪、Sentry 上报及卸载回传；HTML 不再装载 Matomo 客户端。
- 共用 HTTP/OpenAPI 适配器拒绝 Rabby/DeBank 后端；行情、全网资产聚合、Swap/Bridge、Perps、Gas Account、Points 等上游服务不能作为本产品已提供功能。没有伪造成功的风控/模拟结果。尚需继续移除这些未接入功能的 UI 入口，并完整审计第三方外连。
- 后台、UI 与 offscreen 在其他入口之前安装直接 fetch / XHR 拦截，覆盖绕过共用适配器的上游配置和截图上传；只作用于本扩展 origin，网页 DApp 的网络 API 不受影响。HTTP fetch 重定向会明确失败。图片、iframe、WebSocket、其他域与 XHR 内部重定向不属于这层 JS 策略的完整覆盖，不能当成浏览器级防火墙。上游网站不再获得本产品的打开窗口/切账户特权。
- 复用了 EVM 钱包流程，尚未实现 Keplr 风格 Cosmos 原生签名、质押和治理 UI。
- 未完成真实 Chrome/Edge 安装、点击授权、服务工作线程休眠恢复、与其他钱包并存、硬件钱包、多账户切换和升级验收。命令行 keyring 测试不代表这些交互通过。
- 这不是应用商店发行包。次级营销素材、上游服务入口和许可证清单仍需发行前完整核验；主 Logo/Manifest 修改不等于品牌发行验收完成。

实际命令、结果与链上证据见 `verification.md` 和 `keyring-test.md`。
