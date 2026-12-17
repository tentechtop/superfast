# Rabby Mobile 适配验证

本记录只对应完整 Rabby Mobile 分支，不能用旧 Java APK 的验收替代。上游为 `5376de39e7c30d86082062bea63fb09f1de58b1d`，完整 monorepo 5,959 个受版本控制文件。用户要求保留 Rabby 原有产品流程，已声明拥有二次开发授权。Windows 开发按用户最新指令暂停。

## 已执行的源码检查

- 本次完整 Jest：642 个 suite、4,989 个测试通过，记录 `../build/rabby-mobile-unit-device.txt`；新增 25 项本地转账输入及审批绑定边界检查。此前 640 / 4,964 的记录保留为较早快照。
- TypeScript typecheck、ESLint import cycles：通过，记录 `../build/rabby-mobile-typecheck-current.txt`、`../build/rabby-mobile-cycles-eslint-current.txt`。
- Madge：3,387 个文件，零循环；启动治理检查通过（保留两项上游提示）。
- JS integration：49 个 suite、341 个测试通过；另有六个冷启动路径分别在新 Jest 进程通过。每个进程只选择一个路径，其余五个 skipped 是过滤结果。最新记录 `../build/rabby-mobile-integration-device.txt`。
- `node --test apps/mobile/scripts/superfast-build-isolation.test.cjs`：两个构建别名隔离测试通过。检查默认生产分支不会导入观察地址测试夹具及自动审批实现。
- 修正 Windows 路径分隔符断言、HTTP mock 测试的宿主代理干扰，以及已禁用遥测后的过时测试预期。没有删除失败测试或用 stub 替代 keyring。

这些均是 Node/JS 证据，不能单独证明 Hermes、原生 Keystore、SQLite、手机生命周期或实际转账可用。

## 构建与设备进度

`0.3.0-rabby-preview` / code 3 已构建、完成包检查，并于手机时间 2026-10-28 01:12:54 覆盖安装到 `11785d69`。ADB 返回 `Success`；冷启动 Activity 返回 `Status: ok`，随后确认进程仍在且 Activity 位于前台。安装记录为 `rabby-installation.json`。没有读取正式钱包 profile、迁移旧 Java vault 或清除数据；未进行界面人工验收。

产物：`../build/rabby-0.3.0/superfast-wallet-0.3.0-rabby-preview-arm64-v8a.apk`，130,695,731 字节；SHA256 `bc00590411a2577621c348bb509d842a51cf9368c50fe5cded749dad9f624fcd`。版本、包名、同一开发证书、arm64-v8a、离线 App/worker、Rabby 原生 Activity、依赖许可和构建源码一致性检查通过。最终图包含 19,235 个 source-map 项，非生产 regression 实现为零。包检查记录在 APK 同名 `.verification.json`，5,971 份源码哈希在 `.sources.json`。

原生 Windows 构建遇到 C++ 生成文件路径超长。采用仓库短路径映射、已安装 SDK 的 Ninja 1.12.1、CMake 对象路径上限，以及仓库内较短的原生缓存目录；未关闭 React Native New Architecture、未降级依赖、未修改系统 LongPathsEnabled。

首轮完整构建在 Android Lint 的四处 `includeSubdomains` 缺失上失败，已显式配置为 false，未关闭 Lint。包图检查另发现上游 DevWatchAddressFixtureImport 将观察地址测试 helper 带入生产图，已用生产空实现替换；新图检查确认非生产 regression 模块为零。Warden 的 `policy.json` 是 serializer 每次生成的报告，已纳入忽略目录；其真实输入 `policy-override.json` 继续计入源码哈希，不能把生成报告变化冒充业务源码变动。

用户随后要求立即安装：已取消尚在打包的独立验收包，优先生成正式预览并覆盖安装。因此真机创建、导入、解锁及 SFAST 转账的脚本虽已接入，仍未执行，不能将上述单元测试写成真机通过。

构建配置依据：[CMake 对象路径上限](https://cmake.org/cmake/help/latest/variable/CMAKE_OBJECT_PATH_MAX.html)、[Android Gradle Cmake 配置](https://developer.android.com/reference/tools/gradle-api/8.13/com/android/build/api/dsl/Cmake)。

设备 `11785d69`（2211133C，Android API 36）已在线且授权。本轮验收使用独立 `io.superfast.wallet.android.acceptance` UID，仅生成新的临时钱包。`tools/rabby-device-smoke.cjs` 通过上游类型化 scenario 入口调用业务流程，不使用坐标点击、通用秘密导出接口或正式包数据。测试入口需要非生产构建、本地 opt-in、有效命令和单次 claim；正式包验证还检查 bundle dependency graph 排除非生产实现。

## 当前产品范围

保留 Rabby 原界面、创建/导入、密钥体系及交易审批；自有名称、图标、包名和稳定构建配置。SFAST 18 位，自定义 superfast 网络必须验证 EVM、Cosmos REST、CometBFT 的链身份。没有默认正式 RPC，不自动开链。

保留上游多链和行情的公共 API 依赖。遥测、官方更新/上传和 Firebase 初始化已禁用；尚未配置的 Google 云备份、Trezor 身份和 WalletConnect projectId 不冒充可用。没有商店发布、正式证书签名、独立安全审计或完整硬件钱包验收。
