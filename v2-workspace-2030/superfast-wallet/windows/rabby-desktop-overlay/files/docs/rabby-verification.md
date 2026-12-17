# superfast Rabby Desktop 验证记录

本主线直接采用固定 RabbyDesktop `39b04238052ba559ccae1c962cbafcfb3286ca4c` 和 RabbyX `2b3f0f0ac5ddb2138966f41e52c337f61d6d08de`，不接入旧 `windows/src/WalletService.mjs`。使用原 React 页面、桌面扩展桥接、keyring、交易和审批代码。保留 MIT 版权和品牌限制，以 superfast 名称和图标构建。

## 已实现

- 本地构建 RabbyX MV2 并核验固定来源、品牌、背景页和必要文件后装配；不下载官方预编译钱包、不自动更新或发布。
- 产品数据独立目录及所有者标记，不读官方 Rabby、旧独立预览或浏览器用户 profile。
- 原账户创建/导入界面接入；取消全用户共用内置口令，使用用户主动设置的密码。上游遥测和卸载报告关闭，保留资产/价格等公开服务；未声称这些外部服务均已验证。
- 自定义 superfast 网络在原设置页添加，绑定 EVM RPC、Cosmos REST、Comet 三种身份。金额保持 18 位精确整数，无预设正式公链地址。
- Desktop IPC 仅信任明确注册的本地界面和扩展来源；DApp、未知扩展、子 frame 和伪造背景响应拒绝。
- RabbyX 的 browser-passworder 从固定上游 4.1.0 有针对性升级到同工作区浏览器扩展使用的 6.0.0：新 vault 带 PBKDF2 元数据并使用 900,000 次迭代。保留原密码库 API，不自写加密算法。旧库的专项 patch 移除，其余上游 patch 保留。
- 修正原 keyring 改密方法未等待 `persistAllKeyrings()` 的问题；改密返回后立即锁定不再早于保存完成。

## 实际验证

1. 主进程和渲染器生产 Webpack 构建通过，Electron 29.4.6 对应 HID/USB 模块在该 Electron 的 Node 模式成功加载。新 fork 已生成目录包；最终交付版本和 SHA 见包装记录，旧候选包不替代最终版本。
2. `node --test scripts/superfast-policy.test.cjs`：7 项通过。属于权限/隔离策略测试。
3. `node scripts/run-superfast-runtime.cjs`：使用真正 Electron、Chrome 扩展兼容层和完整编译后的 RabbyX，两个独立进程全部退出 0。第一阶段 10 项：后台就绪、全新状态、设置密码、私钥导入、随机助记词生成与账户派生、锁定、错误密码拒绝、解锁恢复、立即锁定前改密保存、原页面隐藏渲染。第二阶段 3 项：跨进程 vault 持久化、重新启动须密码、旧密码仍拒绝。全程禁止外部网络，仅用新临时身份。最新两阶段 fixture 已删除。见 `superfast-runtime-verification.json`。
4. RabbyX `tools/keyring-smoke.cjs`：12 项离线密钥库/签名测试通过；`tools/test-superfast-network.cjs`：9 项三接口身份、URL 和 18 位精度测试通过。
5. RabbyX `tools/keyring-chain-smoke.cjs`：在原生 Windows 新隔离链 `superfast-local-1793117453158` 上广播 legacy 1 asfast、type-2 1.000000000000000001 SFAST。余额、实际手续费、签名恢复、拒绝重放/错误链、节点重启持久化通过。两次节点均私有 stdin 优雅关闭，端口和身份已清理。见 `superfast-chain-verification.json`。这是原 keyring 对真实链的验收，不是桌面点击审批全流程。

## 限制和失败记录

- 完整 `tsc` 仍有固定上游 TypeScript 4.7.4 无法解析第三方 abitype 新语法的声明错误（最初 1,151 条）；保留依赖版本，不能将 Webpack 构建称为完整 tsc 通过。
- 最初独立测试宿主漏掉 `rabbyx:get-app-version`，后台初始化超时；补齐实际 Desktop 已有接口后通过。测试中尝试同进程卸载并重载扩展导致 Electron 原生异常；已改成两个独立进程测试真实关闭/启动，不以热卸载冒充重启。
- 四个早期试验目录的删除两次被自动审批拒绝（仅返回 `blocked by policy`），仍保留在 `tmp/superfast-runtime-{UNxsFf,9PLGDp,VltZaS,WCiXWM}`；仅含本轮测试数据，已被 Git 和分发包排除。最终运行器创建的最新 fixture 已在退出后正常清理。
- 人工完整 GUI 操作、DApp 逐笔审批、各硬件钱包、安装/升级/卸载、公开服务全覆盖、正式发行签名和安全审计尚未验收。测试不会使用真实用户钱包或真实资金。

## 本地命令

```powershell
# 配套 RabbyX
Set-Location 'F:\workSpace2030\superfast\superfast-wallet\windows\rabbyx-extension'
node tools/build-superfast.cjs
node tools/keyring-smoke.cjs
node --test tools/test-superfast-network.cjs

# Desktop
Set-Location 'F:\workSpace2030\superfast\superfast-wallet\windows\rabby-desktop'
node scripts/superfast-extension.cjs
npm run build
npm run test:superfast
node scripts/run-superfast-runtime.cjs
npm run package:dir
```
