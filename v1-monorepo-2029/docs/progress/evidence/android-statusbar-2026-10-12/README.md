# Android 状态栏对比度修复（2026-10-12）

本批需求来自 Android 16 真机上已观察到的浅银灰页面白色系统状态栏文字/图标，限定为共享移动页面壳的对比度修复。Studio 布局、色板、安全区、原生架构和业务权限继续按根 AGENTS 与 Studio 设计修订执行。

## 实现与平台边界

- `packages/wallet-ui/src/AppFrame.tsx` 在现有移动 `SafeAreaProvider` 中声明 RN `StatusBar`，`barStyle="dark-content"`；两端复用同一实现。
- API 35 及以上保留透明边到边系统栏，现有浅色安全区背景作为承托；Android API 24–34 同时使用现有 `colors.background`，避免旧系统默认黑底与深色图标冲突。
- Windows 分支仍只返回原有 View，不挂载移动 StatusBar。iOS 会采用深色文字，但本机没有 iOS 原生验证环境，不能将 Android 结果当作 iOS 通过。
- 官方依据：[RN 0.84 StatusBar 文档](https://reactnative.dev/docs/0.84/statusbar)；本地 RN 0.84.1 `StatusBarModule.kt` 的 `setStyle` 对 `dark-content` 设置 `APPEARANCE_LIGHT_STATUS_BARS`。

## 初次检查与真实失败

修改后 Prettier、ESLint、TypeScript、改动文件 `git diff --check` 通过，日志 `source-check.log`。没有为该小型可逆改动增加重复实现的单元测试。

第一次正常钱包 ARM64 构建 exit 0、包校验通过，然而 APK SHA256 与修改前完全相同，Gradle `createBundlePreviewJsAndAssets` 为 `UP-TO-DATE`。共享源码在独立 APP 根外，Metro watchFolders 并不能扩大 Gradle 的输入树；这次构建不算修复成功，未安装这份旧包。真实日志 `wallet-arm64-build.log` 和 `shared-source-cache-failure.json` 保留。

修改前四份 APK receipt 已保存在 `before-statusbar-*.json`。`wallet-before.png`、`admin-before.png` 是先核对自己 APP 为前台、设备解锁/亮屏后读取的当前截图；不包含其他 APP 或锁屏截图。前台核对节选见 `*-before-window.txt`。

## 共享输入修复与正常构建验证

要求是共享源码变化必须进入本次 APK，并且无变化时仍可复用正常 Gradle 缓存。两端 `android/app/build.gradle` 的 `BundleHermesCTask` 新增 `workspaceBundleInputs`，跟踪 `packages` 与 `design-system` 的源码、JSON 和资产及 workspace `package.json/package-lock.json`，排除 `node_modules/build/dist/.cxx/.gradle/.cache/coverage`，使用相对路径敏感度。没有关闭缓存或更改 RN/Gradle/原生架构。

曾在等待文件持有权期间执行一次钱包单 bundle `--rerun-tasks` 诊断，见 `wallet-forced-bundle.log` 及 `wallet-arm64-updated-build.log`。这两份日志不作为共享缓存修复通过依据。修复输入后通过现有脚本串行正常构建四包：首轮两端 ARM64 的 bundle 任务实际执行；切换 x86 ABI 时复用 bundle；随后两端无源码变化的 ARM64 正常重复构建也为 bundle `UP-TO-DATE`，APK 摘要与第一次正常构建一致。结果见 `incremental-bundle-observation.json` 和 `*-tracked-build.log`、`*-cached-build.log`。

`verify-bundled-source.py` 逐包核对 composed source map 的 AppFrame 原文与磁盘源码一致、实际 APK 字节码与本次生成 Hermes 输出一致、APK 摘要与 receipt 一致，四包均通过。此工具只记录摘要和布尔核对项，不保存整个源码映射正文。四份 receipt 的安装字段仍为 `not_run`，这是构建收据的范围；真机结果由独立记录说明。

根代理另将同类源码新鲜度检查接入正式 preview 构建入口：`scripts/verify-bundle-sources.mjs` 核对 source map 内实际参与打包的本应用、packages、design-system 源码，`verify-android-preview.ps1 -RequireSourceFreshness` 将这些来源与 APK 内实际 Hermes 字节码关联，`build-android-preview.ps1` 在复制 APK 前强制检查。独立阅读 helper 和 PS 集成，产品、map 结构/大小、要求入口、重复路径拒绝、LF 归一及摘要输出符合本批范围；没有把资产或依赖内容扩大为该门禁的覆盖对象。

实际负例在不构建、不改 APK 的情况下临时追加 AppFrame 源码注释，完整 verifier 返回 exit 1 并明确 `Stale bundled source: packages/wallet-ui/src/AppFrame.tsx`；在 finally 内防并发校验后精确恢复原始字节，恢复前后源码 SHA256 均为 `16c4c7cf87b79a32b2f919af2c059c759c2cda874f173e264482297bee81e00b`，APK SHA 不变。证据 `freshness-stale-source-negative.json/.log`。恢复后四份 APK 的新版完整 verifier 正例均通过，每产品核对 11 份实际打包的工作区源码；当前 release receipt 已增加 `sourceFreshnessVerifiedAt`，四份最终耐久收据为 `*-freshness-receipt.json`，结果为 `*-freshness-verification.json`。验证门禁后没有重跑未变化的 Gradle。

| 产品 / ABI | 当前 APK SHA256 |
| --- | --- |
| 钱包 / arm64-v8a | `55d7ebbf97b701b84e1e5279428c9762df2ddadf3b5b265f2a7d1a0aa1b30699` |
| 钱包 / x86_64 | `bde53ed352360c718c7549f9174f28a36572bcc6a8a14db1e74f204a70481a8f` |
| 管理端 / arm64-v8a | `54ecb26936215ee7627991069e4fd10d1de44604872a5fbf44280c53bea7441a` |
| 管理端 / x86_64 | `dbdb053260c59566d4aa8b3a428af77bac385ffdd88d0e3986659f3415eb22c8` |

## 新包真机验证

Xiaomi `2211133C` / Android 16 API 36 / arm64 两端新包 `adb install -r -t` 均成功；`pm path` 后对各自已安装 `base.apk` 实际 SHA256 核对，与当前发布目录 APK 一致。仅开启本 APP Activity，没有 tap/text/keyevent/解锁输入。

两端首屏可见且进程存活（钱包 PID 8861，管理端 PID 9375）；先检查自己 APP 前台再截图。原生窗口为 `apr=LIGHT_STATUS_BARS`，两份 `*-after.png` 可见浅色背景上的深色时钟、Wi-Fi 和充电图标。UI XML 的 APP package 也与产品一致，见 `device-statusbar-smoke.json`、`*-after-own-window.txt`、`*-after-ui.xml`。第一次截图前台检查误用不包含 `mCurrentFocus` 的 `dumpsys window windows` 输出，检查拒绝且没有截图；随后使用 `dumpsys window` 核对前台，窗口详情另外读取 own window。

当前新包显示真实“尚未连接节点”；没有绕过前批手机输入策略拒绝，也没有将上版手动节点连接推定为新包连接通过。此次只关闭本机 Android 16 两端已观察到的状态栏对比度缺项。

## 仍待闭合

当前新 APK 的实际节点连接、断线/恢复、工作区切换、大字号、旋转、读屏、较旧 Android 和 x86 设备运行、iOS、完整原生材质仍未完成。旧人工连接证据仍保留其原包摘要和覆盖范围。全套移动验收、安全/专业审查、Windows GUI/安装器、完整链及资金业务均不由本批推进为通过。
