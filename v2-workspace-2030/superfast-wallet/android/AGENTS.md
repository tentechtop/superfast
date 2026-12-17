# Android 子项目约束

- 2026-10-28 最新要求：转向 `metamask-mobile/` 官方完整 Android 源码，保留上游 React Native UI、SecureKeychain、KeyringController 和 TransactionController；Windows 仍暂停。读取该仓库 AGENTS.md。版本、许可事实见 `METAMASK-UPSTREAM.json`，实际结果见 `docs/metamask-verification.md`。
- MetaMask 本地构建入口 `tools/build-metamask.ps1`；Node 24.16、Yarn 4.14.1、Android 36、NDK 27.1.12297006、Gradle 9.3.1。用仓库 Yarn，不调用系统同名 Hadoop yarn。保留锁文件校验，不自动更新依赖。
- 独立包 `io.superfast.wallet.metamask.preview` 不覆盖 `io.superfast.wallet.android`。Rabby 的构建和验收仅属上一阶段；不把来源源码或单元测试当成 MetaMask APK、真实签名或真机验收。
- 用户要求继续开发，但未提供 MetaMask Mobile 单独授权；手机版公开 LICENSE 没有 1 万月活例外。不得将用户预计用户数写成已获上游授权，不自行联系上游或公开发布。

- 用户最新要求先不处理 Windows，当前重点是 Rabby Android。当前结果记录 `docs/rabby-verification.md`；旧 `docs/verification.md` 的 Java 结果仅属历史。验收脚本 `tools/rabby-device-smoke.cjs` 复用上游非生产 scenario，而不是注入另一套钱包或坐标自动化。
- 2026-10-27 最新授权：用户明确要求全部平台基于 Rabby，并明确表示已获得 Rabby Mobile 二次开发授权。当前实现入口为 `rabby-mobile/` 官方完整 monorepo，固定提交 `5376de39e7c30d86082062bea63fb09f1de58b1d`。授权来源如实记录为用户声明，不宣称整个上游 App 具有 MIT 许可，不自行发布。
- 继承 `../AGENTS.md`，并阅读 `rabby-mobile/AGENTS.md`、`CLAUDE.md` 和涉及目录的技能。保留上游 UI、密钥体系、导入创建与审批签名流程；不得重新做一套 Java 钱包或挪用旧 Java 签名逻辑。`app/`、`device-tests/`、`tools/build.ps1` 是历史原生方案，已停止产品开发。
- Android 包名 `io.superfast.wallet.android`，预览版本 `0.3.0-rabby-preview`/3。使用本项目开发签名保留升级数据；不自动读取、转换、迁移或清除旧 Java vault，不以旧验收冒充当前 React Native 验收。
- superfast 的正式 RPC 和 Chain ID 未配置。用户显式添加自定义网络，SFAST 固定 18 位；Cosmos Chain ID 数字后缀必须匹配 EVM ID，并检查 EVM、Cosmos REST、CometBFT 三处身份。金额保留精确整数/十进制字符串，不能把浮点显示量用于签名。
- 原 Rabby 多链、行情和交易公共 API 可以保留，但需如实说明外部依赖。不得读取或复用官方私密 API key、部署凭据、Google/Sentry/Matomo 账号。统计上报、官方更新/发布、未配置的云备份与 Trezor 身份入口必须保持关闭；WalletConnect 需要自有 projectId。
- 本机生成的构建配置只保存在忽略的 `.local/rabby-build/`，不能输出或提交。它是上游安全链所需的稳定构建配置，不是用户密码或硬件秘密；升级不得随意重置。签名资料留 `.local/build-signing/`。
- 构建入口 `tools/build-rabby.ps1`；Node 24、Yarn 4.12.0、JDK17、Android36/BuildTools35/NDK27.3。Windows 使用仓库 `.yarn/releases/yarn-4.12.0.cjs`，避免同名 Hadoop yarn。遵守 lockfile，不顺手升级依赖。
- 适用检查：typecheck、lint:cycles、lint:cycles:eslint、test --runInBand、test:integration:ci、startup-governance。测试替身、Metro/Gradle 构建、设备启动、真实链交易与 GUI 人工验收分别记录。
- 用户授权安装到所提供手机；由主代理统一操作已确认设备，不并行 ADB、不自动清除或卸载正式包。临时验收须独立包名/UID，不注入正式 App，不接触真实钱包数据；无鼠标键盘自动化、无真实资金、无公网部署或发布。
- 保留历史 `docs/android-native-legacy-device-verification-20261027.json` 与原生源码补丁记录：旧整轮验收 FAIL，不能转写成 Rabby Mobile 的通过证据。
