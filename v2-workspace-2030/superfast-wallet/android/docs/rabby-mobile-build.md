# Rabby Mobile 安卓构建接续

新的安卓实现位于 `../rabby-mobile/`，固定官方 Rabby Mobile 提交
`5376de39e7c30d86082062bea63fb09f1de58b1d`，基线 App 版本为 0.6.96。
用户已于 2026-10-27 声明取得 Rabby Mobile 二次开发授权；该声明与上游根目录未提供通用整 App 许可证分别记录在 `../UPSTREAM.json`。
原 Java 预览工程保留为历史，不与 React Native 钱包合并，也不自动读取或迁移其保险库。

## 本机工具

- Node.js >=22、仓库内 Yarn 4.12.0；保留原 `yarn.lock`。
- JDK 17；Android SDK platform 36、build-tools 35.0.0。
- NDK `27.3.13750724`；Gradle wrapper 8.14.3 / AGP 8.13.0。
- Windows 的 Git Bash 用于上游网页桥接构建脚本。
- Windows 使用 SDK CMake 4.0.2 所带 Ninja 1.12.1（仅设置本次 CMake 的 `CMAKE_MAKE_PROGRAM`），NDK 和 CMake 编译配置保持原基线。没有更改全局 SDK 二进制或系统长路径设置。

首次安装在 `rabby-mobile/` 执行：

```powershell
node .\.yarn\releases\yarn-4.12.0.cjs install --immutable --mode=skip-build
```

这一步不会自动执行依赖生命周期脚本。构建工具仅执行已检查的共享包、网页桥接、本地页面和 Android worker 生成入口；不调用上游上传、Google Play、S3 或 release signing 流程。

## 预览构建

从本安卓项目目录执行：

```powershell
.\tools\build-rabby.ps1 -AndroidSdk $env:ANDROID_HOME -JdkHome $env:JAVA_HOME
```

默认构建 arm64-v8a，输出 `build/rabby-0.3.0/superfast-wallet-0.3.0-rabby-preview-arm64-v8a.apk`。
`-PrepareOnly` 仅生成本地资源；`-SkipPrepare -NativeOnly` 仅预编译原生部分；已完成准备后可用 `-SkipPrepare` 完成 APK。
最终构建需冻结源码：工具保存构建前后源码 SHA256，并拒绝把中途变动的源码对应产物标为可交付。

本工作区路径较长，原生 C++ codegen 在 Windows 下需短路径。先确认盘符未占用，再建立临时映射，例如 `subst R: F:\workSpace2030\superfast\superfast-wallet\android\rabby-mobile`，构建加 `-RepositoryAlias R:/`。脚本校验 alias 对应固定仓库和锁文件；原生中间文件仍在仓库内忽略的 `.cxx-app/`。结束所有构建后可 `subst R: /D`，只移除映射，不删除源码。切换路径时需重新生成 autolinking 缓存，不能沿用指向旧绝对路径的生成文件。

需要实际设备测试时加 `-TestPackage`，生成独立 `.acceptance` 包。它与正式预览共享稳定开发证书但拥有独立 UID 和存储，保留上游非生产 scenario。`node tools/rabby-device-smoke.cjs` 只操作新安装的验收包，若验收包已存在则拒绝复用。测试结束只卸载本轮验收包；不清除正式钱包。

新包为 `io.superfast.wallet.android`、versionCode 3、`0.3.0-rabby-preview`，包含离线 JS/worker bundle，无需电脑 Metro。
保留 `android/.local/build-signing/debug.p12` 开发证书，以覆盖升级旧预览包时保留原私有目录；这不表示新钱包可使用旧保险库。
命名空间继续使用上游 Java/Kotlin 名称，不影响应用显示名和 Android 应用 ID。

构建工具首次生成自己的稳定配置 `android/.local/rabby-build/build-config.json`，遵循上游 keyring/security-chain 配置接口。
这些值会嵌入 App，不是用户密码或硬件秘密。跨版本必须保留这份构建配置和本项目签名证书；不要在升级时重新生成。
它们都处于忽略目录，不提交源码，不复制到 APK 作为配置文件，也不读取上游部署凭据。

## 包内容检查

```powershell
.\tools\verify-rabby-package.ps1 -ApkPath '.\build\rabby-0.3.0\superfast-wallet-0.3.0-rabby-preview-arm64-v8a.apk'
```

检查应用 ID/版本/开发证书、离线 App 和 worker bundle、Rabby 原生 Activity、依赖清单与许可内容哈希，以及历史 Java 钱包和设备测试夹具未进入 DEX。
检查正式 bundle 的 source map 确认非生产 scenario 实现不在依赖图中；验收包使用 `-TestPackage` 检查对应非生产实现。source map 仅是本地检查输入，不打入 APK。
完整源码哈希存于 APK 同名 `.sources.json` / `.verification.json`；开发证书不等于商店发布签名。

`rabby-dependency-notices.cjs` 从实际安装目录收集包版本和根 LICENSE/COPYING/NOTICE，并将其打入 assets/licenses。
清单覆盖整个 monorepo 已安装的包实例，包含构建和测试依赖，范围大于运行时 JS bundle；缺少根许可文本的包会明确计数。
该清单不冒称全部第三方代码已完成法律或安全审计。

APK 编译、包检查、JS 单元/集成测试、真实手机操作和真实链交易分别记录。构建工具不运行 ADB、不启动节点、不发布。
