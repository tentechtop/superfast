# superfast Wallet 工作区

2026-10-28 最新决定：用户明确要求 Android 转向 MetaMask Mobile，并要求继续开发。当前 Android 新源码在 `android/metamask-mobile/`，固定 `v8.17.1` / `8a8346178853f3a6ef1617f9beca00a3f87d5376`；Windows 继续暂停，扩展保持原状。保留 Rabby 源码、已安装包和全部用户数据，不直接覆盖或迁移不同钱包密钥库。独立开发包为 `io.superfast.wallet.metamask.preview`。用户说明月活低于 1 万不等于手机版许可授权，已告知其手机版 LICENSE 无此例外；记录见 `android/METAMASK-UPSTREAM.json`。以下“当前 Rabby”描述为上一阶段，不覆盖本次明确变更。

最新优先级：用户明确“先不管 windows 版本”，暂停 Windows 的开发、构建和打包。当前继续 Rabby Android 的构建、独立测试包真机验收和用户手机安装；不因此回到旧 Java 原型。保留 Windows 已有工作与记录。

**最新决定：2026-10-27 用户明确要求“都用 rabby，不要自己从零开发”。** 扩展继续基于 Rabby；Windows 改用官方 RabbyDesktop 及其配套 RabbyX 源码；Android 改用官方 rabby-mobile。禁止继续把独立 Electron/原生 Java 简版当作当前产品，亦不能只模仿 Rabby 样式。旧原型代码、测试和数据保留作历史证据，不自动读取或迁移钱包秘密。用户已明确声明拥有 Rabby Mobile 二次开发授权；这与上游仓库未公开整 App 通用许可证的事实分别记录，不外推为公开 MIT 许可。

当前上游源码位置：`extension/`、`windows/rabby-desktop/`、`windows/rabbyx-extension/`、`android/rabby-mobile/`。后两项目内的旧根目录实现已停止产品迭代；新开发保留上游页面和密钥体系，做 superfast 品牌、网络和构建适配。读取各完整仓库的约束和许可证，固定提交；不执行上游上传、商店发布、遥测身份或签名凭据流程。扩展/桌面许可证要求保留版权说明且不得以 Rabby 名称/Logo 再发行。

用户于 2026-10-27 授权基于 Rabby 开始自有钱包开发，并指定本目录下三个项目：`extension/`、`windows/`、`android/`。优先完成 Chrome/Edge 扩展，随后 Android 和 Windows；各端验收分开记录。

2026-10-27 追加：用户明确要求补齐 Windows 和 Android 的创建、导入、密钥管理及转账签名，并授权在提供的 Android 手机安装 App。两端已从观察阶段进入单钱包原生 SFAST 签名预览；旧文档的“只读、尚未签名”只描述历史版本。Android 设备测试使用独立 `io.superfast.wallet.android.acceptance` 应用 UID，正式包为 `io.superfast.wallet.android`；不得读取或清除正式包的钱包数据。新测试包可在本轮确认不存在后安装，结束仅卸载本轮测试包。USB 调试/USB 安装由用户在手机上允许，不修改系统限制来绕过授权。

- 本目录不是旧 `superfast-admin` 管理端或历史手机钱包；不要迁移、读取或复用其真实数据、钱包和凭据，不自动初始化本目录 Git。上游 clone 的独立 Git 历史保留。
- 面向 `../super-fast-cosmos`，原生 `1 SFAST = 10^18 asfast`。金额、nonce 使用精确整数；不得把展示浮点值反算交易金额。
- 未配置正式 Chain ID、RPC、浏览器或治理地址。网络由用户显式添加并核验；打开钱包不得自动创建或启动链。
- 保留上游许可证和来源记录；自有产品不得继续使用 Rabby 名称、Logo、扩展 ID、遥测身份或发布凭据。引用来源和许可证不属于产品冒名。
- 只复用具有明确许可的代码。Rabby 手机仓库未核实整体再发行许可前，不将其公开源码直接作为自有 Android 产品复制。
- 密钥仅在各平台隔离的可信签名层处理：扩展后台、Windows 主进程、Android 原生安全存储。网页/DApp 无通用秘密读取接口；每笔操作需要绑定账户、链、内容的明确授权。锁定、切链或切换账户后旧授权失效。
- 不读取、输出或提交真实私钥、助记词、seed、用户浏览器 profile。测试仅用新生成临时身份；节点验收仍在 `../superfast-node/tmp/superfast-stage-*` 新目录、回环网络，结束停止自己的进程。
- 保留根工作区禁止桌面镜像/鼠标键盘自动化、公网部署和旧节点恢复的限制。构建、协议测试、实际 UI/设备验收明确区分，不把脚手架称为可用钱包。
- 修改后运行该子项目对应检查。独立构建输出、node_modules、运行日志、Android SDK 本机路径和签名材料不提交。
