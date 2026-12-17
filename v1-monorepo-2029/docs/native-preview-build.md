# 原生预览构建

本页说明 M0 的内部构建入口。当前节点只提供回环只读运行服务，两客户端只显示真实空状态与运行连接；链、密钥、交易、AI 与管理身份尚未实现。预览构建、安装、真机联调和生产发行分别记录，不用 JS bundle 代替原生结果。

2026-10-12 用户取消当前 Windows 打包。下列 Windows 构建、前置及私有 SDK 命令仅保留为历史资料，当前不执行；不继续 Windows 构建、打包、预取或工具链安装，未经新指示不恢复。Windows CI 产物任务也已停用；已有源码、缓存及产物保留，未验收项仍为未完成。Android 工作继续。

Windows 构建入口使用 PowerShell 7（`pwsh`）；本批实际环境为 7.6。构建机需要该工具，已生成的节点 EXE 和 Android APP 不依赖 PowerShell。

## Windows 节点运行组件

```powershell
npm run build:node:windows:preview
```

输出 `.build/releases/superfast-node-0.0.1-preview-windows-x64.zip`，包含 Windows x64 节点 EXE 和说明文件。旁边 JSON 记录软件版本及 ZIP/EXE SHA256。解压后在终端运行 EXE，按 Ctrl+C 结束；默认只监听 `127.0.0.1:19100`。

该 ZIP 是便携运行组件。组合 `superfast-admin` 的完整 Windows 桌面安装包、托盘与开机启动设置仍未实现。管理界面继续使用 RN Windows 独立工程。

## Windows 管理客户端前置检查

```powershell
npm run check:admin:windows:prerequisites -- --OutputPath .build/windows-prerequisites.json
```

检查器从锁定 RNW/CLI 0.84.0 的依赖脚本、构建工具和工程文件读取要求：当前取更严格的 Visual Studio **18.6.1**，工程保留 **v145**，需要 **.NET SDK 10.0** 及 **Windows SDK 22621**。查询真实 VS 实例与组件，再核对 MSBuild、C++ 编译器/链接器、头文件/库、SDK 工具及元数据；DesktopBridge、MakeAppx 和 SignTool 单独列出。任一适用缺项返回非零，JSON 报告仅允许写入项目 `.build` 或证据目录。检查器不安装组件或改变系统配置。

[RNW 0.84 官方发布说明](https://devblogs.microsoft.com/react-native/react-native-windows-v0-84-is-here/)要求 Visual Studio 2026；锁定源码的小版本要求比仍列出 VS2022 的旧手动环境页面更严格。不通过环境变量或 `/p:PlatformToolset=v143` 降低要求并宣称受支持；[微软 ABI 支持规则](https://learn.microsoft.com/en-us/cpp/porting/binary-compat-2015-2017?view=msvc-170)还要求链接器不旧于输入二进制所用版本。

当前主机实际检查：SDK22621 和包装工具通过；VS2022 17.14 只有 v143，VS2026 18.4 缺 C++，两者都低于要求；DesktopBridge 缺失。本批已准备项目私有 .NET SDK 10.0.401，临时加入检查进程 PATH 后 SDK 分项通过，整体仍返回非零。实际使用 VS2026 MSBuild、保留 v145 的构建因缺 `Microsoft.Cpp.Default.props` 报 MSB4019。前置检查通过也不代表 NuGet 还原、原生编译、安装、运行或签名已经通过，历史工具链证据见 [前批记录](progress/evidence/windows-native-2026-10-11.md)，最新报告见 [私有 SDK 前置检查](progress/evidence/windows-native-2026-10-12/prerequisites-private-sdk.json)。

## Android 钱包和管理端

共享运行查询现在显示有查询时间的快照，15秒后明确过期；APP离开前台或管理端隐藏工作区会中断请求、使已有快照失效，返回后由用户手动刷新。两工作区分别保留地址与状态，不转移管理身份或资金授权。最新包/SDK行为/真机首屏证据见 [移动连接批次](progress/evidence/mobile-connection-2026-10-12.md)，完整原生故障、工作区与读屏操作仍未验收。

需要 JDK、Android API 36/build tools 36、NDK 27.1.12297006。两工程统一锁定 Gradle 9.3.1，发行 ZIP SHA256 写在 wrapper 配置中。设备架构默认 arm64-v8a。

```powershell
$env:JAVA_HOME = 'D:\SoftwareSpace\JAVA\java21\jdk21'
$env:ANDROID_HOME = 'F:\DependencyLibrary\AndroidSdk'
npm run build:wallet:android:preview
npm run build:admin:android:preview
```

需要当前 Windows 系统代理时，在命令末尾追加 `-- -UseSystemProxy`；只接受无认证的单一代理，不改全局配置或记录代理凭据。其他机器使用自己的 SDK/JDK 路径。

`preview` 从 release 配置派生，打包 JS/Hermes，包名分别为 `com.superfastwallet.preview`、`com.superfastadmin.preview`，名称带 Preview。使用模板公开调试签名，仅用于内部预览；与正式包名隔离。`release` 已移除调试签名回退，正式发行签名尚未配置。

成功后，构建脚本调用 `verify-android-preview.ps1 -RequireSourceFreshness`，实际核对包名/版本、签名及模板公钥证书、内置 Hermes 字节码头/版本、DEX、ABI/原生库和编译后的网络规则；验证通过才复制到 `.build/releases/` 并记录 SHA256。XML 优化后的实际资源路径从 APK 解码，校验只有精确回环域名、默认明文禁止和禁用系统自动备份。生成 receipt 的安装/真机状态仍为 `not_run`，不能据此宣称设备验收通过。

两端 Gradle bundle 任务额外跟踪根 `packages`、`design-system` 的真实源码/JSON/资产及根 manifest/lock；Metro watchFolders 不会自动扩展 Gradle 输入。源码新鲜度门禁要求生成 Hermes 字节码与实际 APK 内字节码 SHA256 相同，并将 composed source map 中已打包的本应用及共享源码与当前磁盘按 LF 核对。记录只包含路径/摘要，不包含源码正文。该检查覆盖本地构建产物一致性，资产内容与第三方依赖仍由各自构建检查负责；真实旧缓存失败、正常缓存失效/复用和手机状态栏结果见 [Android 本批证据](progress/evidence/android-statusbar-2026-10-12/README.md)。

独立复查已有包可运行 `./scripts/verify-android-preview.ps1 -Apk <路径> -Product wallet -Architectures arm64-v8a`，没有配对构建输出时 sourceFreshness 为 `not_run`；追加 `-RequireSourceFreshness` 则必须具备对应应用当前生成的 Hermes 与 composed map。Hermes 编译器显式定位到 workspace 根已锁定的 `hermes-compiler`，不依赖客户端目录内另有 node_modules；新 preview 也有默认禁止明文的 Manifest placeholder。

两端及共用 UI 锁定 `react-native-safe-area-context` 5.7.0。原 5.5.2 的 APK 在真机首屏出现 `RNCSafeAreaViewShadowNode` 原生崩溃；5.7.0 的 [官方 CMake 实现](https://github.com/AppAndFlow/react-native-safe-area-context/blob/v5.7.0/android/src/main/jni/CMakeLists.txt) 对 RN 80+ 应用 `target_compile_reactnative_options`。本项目 RN 0.84.1 要求的 `RN_SERIALIZABLE_STATE` 已在重建的安全区目标实际编译参数中核对。不得以去掉安全区或关闭原生架构代替兼容修复；包校验和真实启动分别记录。

预览 Manifest 的网络配置默认禁止明文，只对 `127.0.0.1` 和 `localhost` 开放。USB 联调使用 `adb reverse tcp:19100 tcp:19100`，在 APP 输入 `http://127.0.0.1:19100`。正常局域网访问仍需后续 TLS 和身份实现；不把手机 localhost 当作电脑地址。

## 原生依赖下载恢复

当前禁止执行下列混合预取命令：默认清单同时包含 Android、Windows NuGet 和 .NET 包，会恢复已取消的 Windows 下载。此块仅作历史资料。Android 继续使用上面的两端构建入口及已经校验的 Android 缓存；确需新增下载时先限定 Android 清单，不运行混合预取。

```powershell
npm run prefetch:native
```

`scripts/native-artifacts.json` 记录本批需要的 Android release AAR 和 Windows NuGet 包、官方来源及 SHA512。Android 数值取自对应 Gradle module 的校验元数据，NuGet 数值取自官方 HTTPS 响应的 SHA512；Maven 重定向到 `repo.reactnative.dev` 已实际核对，保留原 Maven URL。

WindowsAppSDK 的 Runtime 1.8.260508005、ML 1.8.2197 和 WinUI 1.8.260505002 已加入清单；新增三包的大小和 SHA512 来自 [官方 NuGet registration/catalog 证据](progress/evidence/windows-native-2026-10-11/nuget-source-metadata.json)。预取需等整包摘要通过后再交给正常 NuGet 还原，不使用部分数据或把 HTTP 响应头中的 OK 当作下载完成。

.NET10.0.401 的 Windows x64 SDK ZIP 已完整下载，大小 300608304 字节，SHA512 与官方 release metadata、校验清单一致；见 [SDK 来源证据](progress/evidence/windows-native-2026-10-11/dotnet-sdk-source-metadata.json)。离线准备入口：

```powershell
npm run prepare:admin:windows:dotnet
```

准备器只读取已完整校验的 ZIP，拒绝目录穿越/绝对路径/符号链接/Windows 名称别名，逐文件比对提取内容；输出固定到 `.build/tools/dotnet-10.0.401-win-x64`，实际执行 `--list-sdks/--info`，不覆盖未知目录、不改系统 PATH 或全局 .NET。成功目录带校验标记，复用时再次完整核对；`-VerifyOnly` 只核验。内部失败会保存失败 receipt 并保留暂存，不能把没有标记的目录算可用 SDK。只在具体构建/检查进程设置私有 PATH / DOTNET_ROOT；仍须补齐 VS / DesktopBridge 并通过前置检查。

本批正常 NuGet 还原已完成19包并生成管理工程 `packages.lock.json`，锁文件原样保留；完整归档校验与NuGet原始内容哈希分别核对。工程仍为v145，现有VS2022仅做依赖图诊断，不算受支持编译。结果与未关闭工具链项见 [本批实际记录](progress/evidence/native-runtime-preparation-2026-10-12.md)。

下载限定官方 HTTPS 来源，Windows 固定使用 System32 中的 curl，避免 PATH 先调用旧版 Anaconda curl。四个工作者按 HTTP Range 获取，检查响应范围、保留段内已取得的字节，最多尝试三次；所有工作者结束后才报失败。最终只有完整长度和 SHA512 同时通过的文件才转为可用依赖。SHA512 不符会使分段缓存失效，下次重新获取。

数据保存在 `.build/native-downloads/`。重复命令可接续下载；部分字节与分段响应不算完整校验通过。Android 构建入口再次校验完整 AAR 的 SHA512/SHA1 后才放入 Gradle 缓存。仍需正常 Gradle/NuGet 还原及平台编译，预取不绕过构建或安全门禁。

同一目录仅运行一份预取，避免两个进程同时写分段。完整摘要失败时先保留失败证据；任何定位、重取或复用已下载前缀后仍必须重新核对整个文件的官方摘要，不能把 ZIP CRC 或分段范围检查当完整 SHA512。

## CI 构建入口

`.github/workflows/native-preview.yml` 为钱包与管理端分别配置 Windows runner、JDK21、Android API36/build tools36.0.0/NDK27.1.12297006，并调用相同 PowerShell 构建入口；runner 的系统不改变 Android 产物类型。节点 Windows 便携组件任务因用户取消交付设置为不执行，历史配置保留。当前只上传明确匹配的内部 APK 和摘要，不上传缓存或签名秘密；缺少产物会失败。

新增 Java/产物 actions 使用当时核对的官方提交，接口来源为 [setup-java](https://github.com/actions/setup-java) 和 [upload-artifact](https://github.com/actions/upload-artifact)。工作流已做本地 YAML 解析，**尚未远程执行**；既有 Foundation/依赖安全 job 保留，预览 job 不代表生产发布、安全通过或真机验收。

## 发行边界

依赖补丁和最新安全扫描见当前验证证据。未关闭的 audit、Windows 工具链、原生安装/真机、完整协议冻结及 iOS 环境仍分别阻断相应验收。没有正式签名或完整功能的内部包不得标为主网候选或生产发行。
