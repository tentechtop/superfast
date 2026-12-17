# MetaMask Mobile Android 本地预览验证

预览基于 MetaMask Mobile `v8.17.1`（`8a8346178853f3a6ef1617f9beca00a3f87d5376`），保留上游 React Native 界面、密钥库与签名流程。使用独立包名 `io.superfast.wallet.metamask.preview`，版本 `0.4.0-metamask-preview` / 4。手机此前安装的是 [Rabby 预览](rabby-verification.md)；两个包各自保有独立数据。源码来源和许可记录见 [METAMASK-UPSTREAM.json](../METAMASK-UPSTREAM.json)。

## Windows 构建与检查

需要 Node.js 24.16、仓库内 Yarn 4.14.1、JDK（本轮使用 21.0.1）、Android platform / Build Tools 36、NDK `27.1.12297006`、SDK CMake 4.0.2 目录下的 Ninja 1.12.1，以及本项目已有的开发签名文件 `.local/build-signing/debug.p12`。使用仓库固定的 Gradle 9.3.1 wrapper；CMake 仍使用 3.22.1。从 Android 项目目录运行：

```powershell
.\tools\build-metamask.ps1 -AndroidSdk $env:ANDROID_HOME -JdkHome $env:JAVA_HOME
```

如已通过 `-PrepareOnly` 安装锁定依赖并生成本地网页桥接与预览条款，可用 `-SkipPrepare` 仅运行 Gradle 和 APK 检查。`-ConfigureOnly` 只列 Gradle 任务，不能证明能生成 APK。可按本机资源设置 `-MaxWorkers`；默认 2。若 Maven 只能经本机代理访问，在当前构建进程配置 JVM 的 `https.proxyHost` / `https.proxyPort`，Node 使用的代理环境变量不会自动传给 Gradle 的 HTTP 客户端。

构建流程使用本地预览签名并禁用官方 OTA、Sentry 上传、Firebase 初始化及 Braze 的推送注册；Expo 构建不读取 dotenv 文件、不发送工具遥测。构建本身不运行 ADB。

如果工作区的路径太长，可在 Android 项目目录用空闲盘符映射本目录，例如 `subst R: (Get-Location).Path`。仍从原目录运行 `.\tools\build-metamask.ps1 -CmakeStagingDirectory 'R:\metamask-mobile\.cxx\sf'`，仅通过短盘符访问 CMake 中间文件。若从映射盘启动整个 Gradle 构建，部分自动链接模块会指回物理盘符，导致 React Native Codegen 的跨盘符相对路径计算失败。曾切换源码盘符的工作区需要重新生成 `metamask-mobile/android/build/generated/autolinking/autolinking.json`。结束构建后可用 `subst R: /D` 移除本次映射。

成功后会复制 APK 至 `build/metamask-0.4.0/`，并记录 SHA-256 和同名 `.verification.json`。包检查覆盖应用 ID、版本、启动 Activity、arm64 ABI、签名有效性、非调试状态、禁用备份与推送初始化，以及嵌入的 JavaScript 和原生运行时。可独立重跑：

```powershell
.\tools\verify-metamask-package.ps1 -ApkPath '.\build\metamask-0.4.0\superfast-wallet-0.4.0-metamask-preview-arm64-v8a.apk'
```

## 2026-11-07 接续

- 原生构建：首次完整构建在解析本地 Maven 仓库时失败，原写法在 Windows 产生无效的 `file://F:\…` URI。已改用文件对象的 URI。在预览 flavor 覆盖 Braze 的 FCM sender 资源，避免依赖预览不启用的 Google Services 插件生成资源；覆盖文件已通过 SDK 36 AAPT2 编译。
- 依赖和 C++：构建进程通过本机代理下载 Maven 依赖，预览模式限制 JitPack、Veriff 和 Sumsub 仓库的查询范围。重跑进入 CMake 后，旧 Ninja 在 Reanimated 上报 `build.ninja still dirty after 100 tries`。已将 Windows 预览切到 SDK 内的 Ninja 1.12.1，并避免预览 Release 额外依赖 Debug Prefab。Nitro 仍遇到过长的对象路径；即使用短盘符，自动链接的模块仍可能解析回物理盘符。现将预览的 CMake 中间文件集中到短目录，且把对象路径上限设为 220。未改全局 SDK 或系统长路径设置。
- 原生编译和资源占用：从原盘符启动 Gradle、只映射 CMake 中间目录后，Codegen、应用 arm64 C++ 编译、原生库合并和符号处理已通过。首次 Metro 打包自动选择了过多工作线程，本机可用内存低于 1 GiB 时停止了本次 Metro 进程。构建脚本现固定 `METRO_MAX_WORKERS=2`，继续复用原生构建输出。
- 完整构建：`:app:assembleSuperfastRelease` 通过（Gradle 报告 18 分 32 秒，含约 9 分钟 Metro）。Metro 打包 20,882 个模块及 324 个资源，Hermes 编译后嵌入 APK 的 JS 包为 81,938,444 字节。该次复用了先前的原生编译结果；不是清空缓存后的构建耗时。临时盘符映射已移除。
- JavaScript：用仓库 Yarn 运行 Jest，`--coverage=false --runInBand`，5 组、139 项全部通过。范围为三接口身份校验、签名前后网络绑定、网络配置表单和操作、上游交易钩子回归。测试以替身驱动，不代表真实链签名。首次未关闭全仓覆盖率，测试文件虽通过，但覆盖率收尾内存耗尽；139 项的结论来自重新运行并正常退出的一次。
- APK 检查：预览包 `build/metamask-0.4.0/superfast-wallet-0.4.0-metamask-preview-arm64-v8a.apk`（208,735,621 字节）通过身份、签名、arm64、非调试、备份设置和离线运行时检查。SHA-256：`c9d88d5c82d6c4d9e022c473e913df5fd45dbea18c34193f3b26438400647ec7`。脚本也正确拒绝了既有的 Rabby APK。
- 真机：恢复 USB 调试连接后，确认测试手机支持 `arm64-v8a`，并确认此前没有 `io.superfast.wallet.metamask.preview`。以上述哈希的 APK 执行独立安装，ADB 返回 `Success`，手机报告版本 `0.4.0-metamask-preview` / 4。冷启动返回 `Status: ok`、`LaunchState: COLD`；两次检查均确认同一进程在运行且 Activity 在前台。该进程的启动日志未发现 AndroidRuntime 致命异常或 ReactNativeJS 错误级日志。没有操作 Rabby 包或其钱包数据；人工界面流程、创建、导入、签名和链上转账未验收。

后续真机只使用独立预览包和新建的临时账户。先验冷启动与锁定重开，再手动添加隔离测试链的 EVM RPC、Cosmos REST 和 CometBFT RPC。分别核对三处链 ID，一次故意输入不匹配的端点验证拒绝路径，再用已验证网络测试 18 位 SFAST 的原生转账。交易确认需要链上回执与余额差额作为证据。
