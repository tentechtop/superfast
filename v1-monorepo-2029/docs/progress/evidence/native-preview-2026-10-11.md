# NATIVE-PREVIEW-20261011：M0.02/M0.03 内部预览构建

用户要求继续实现节点、Windows 安装包和钱包。本批修复依赖和原生构建入口，不进入尚未冻结的链/资金实现。开始没有 Git HEAD；工作期间其他会话建立本地基线 `b700eac`，并新增 AGENTS 7.1 和 Git 忽略规则。本批已核对并保留这些变化，没有自行提交或清理既存用户文件。当前差异和源码摘要由交接生成。

## 已完成的实际结果

- Windows x64 节点便携 ZIP 已生成，EXE 软件版本 `0.0.1-dev`。真实子进程在随机回环端口运行：runtime/live=200，ready=503；烟测后停止。ZIP 不是组合桌面安装器。
- Babel 7.29.7、xmldom 0.8.15、fast-xml-parser 5.7.0 已锁定和安装。独立干净目录 `npm ci --ignore-scripts --no-audit --registry=https://registry.npmjs.org` 成功，日志为 780 installed packages；许可证/安装锁核对 inventory 为 777 条非 workspace 记录。
- 两端 CLI config 成功；实际 Android Manifest 和 Windows vcxproj 的 DOM/XML 解析、序列化通过，包括 RNW telemetry 缺省 MIME 调用。类型/静态检查、共享 SDK 四项真实 HTTP/进程行为、Go 测试/vet 通过。
- 更新依赖后的管理端 Windows release JS bundle 通过，仅覆盖 JS 打包。
- 下载器对官方 Microsoft.ReactNative.Cxx 0.84.0 小包完成实际全文件 SHA512 正例；错误 SHA512 和明文来源均非零退出，错误摘要没有生成可用 `.nupkg`。

节点包：`.build/releases/superfast-node-0.0.1-preview-windows-x64.zip`。

- ZIP SHA256：`54192c16a58efae73c29071c1a6b4d8de3df7b79b9ed442218dd8bb19b7488c3`
- EXE SHA256：`b3936a11875d13755c45497184b5f70dcba5673c8c5831f14832d7c963378cf3`
- 耐久结果：[构建 receipt](native-preview-2026-10-11/node-artifact.json)、[真实进程结果](native-preview-2026-10-11/node-runtime-smoke.json)、[干净安装日志](native-preview-2026-10-11/clean-install.log)、[下载器行为](native-preview-2026-10-11/prefetch-behavior.json)。

## 要求、实现和覆盖

| 本批要求 | 实现位置 | 实际验证/结果 | 未覆盖 |
| --- | --- | --- | --- |
| 节点真实可运行组件 | build-node-preview.ps1、node-runtime-preview.txt | Go build、EXE --version、实际 HTTP 烟测 passed | 桌面组合安装器/托盘/后台管理 |
| 预览与正式签名隔离 | 两端 app/build.gradle、src/preview/ | Gradle 实际识别 preview，release 无调试签名回退；配置检查 passed | 最终 APK、正式签名及设备验收 |
| 内置 JS、回环网络边界 | preview 变体、预览 Manifest/网络 XML、build-android-preview.ps1 | XML/CLI 解析 passed；构建入口检查 APK 内容后才记录摘要 | 最终包与网络真机行为 |
| 依赖完整来源与补丁 | package/lock、dependency-check.mjs | 干净安装、777 条锁/许可证元数据、override 全记录检查 passed | 专业依赖审查、原生 transitive notices |
| 可恢复、有完整校验的获取 | prefetch-native.mjs、native-artifacts.json | 官方小包正例、错误 SHA512/HTTP 负例 passed | 所有大包完整获取与实际平台兼容 |

Android 两工程 wrapper 统一 Gradle 9.3.1，官方 ZIP SHA256 为 `b266d5ff6b90eada6dc3b20cb090e3731302e553a27c5d3e4df1f0d76beaff06`。本机实际使用既存已展开的 9.3.1 工具；本批未从新 ZIP 独立验证该既存目录，checksum 用于后续干净获取。

`preview` 派生 release，独立 `.preview` 包名/名称，内置 JS/Hermes 配置，使用公开调试签名。正式 release 已移除调试签名回退，生产签名未配置。网络 XML 默认禁止明文，只开放 localhost/127.0.0.1；SDK 的远程 TLS 约束保留。

下载脚本固定 System32 curl，不改用户 PATH；限定官方 HTTPS 起点和 HTTPS 重定向，核对 Range，四工作者/三次有界尝试，保留段内数据，所有工作者结束后才报失败。只有完整长度/SHA512 通过才生成可用文件；摘要不符使分段缓存失效。Android 构建再次核对 AAR SHA512/SHA1 后才写入 Gradle 缓存。

二进制元数据来自实际 Gradle module 和官方 NuGet HTTPS SHA512 响应。Maven 重定向到 `repo.reactnative.dev` 实际 HEAD/Range 已核对，保留原 URL。恢复说明见 [原生预览构建](../../native-preview-build.md)。

## 安全、环境与失败

环境：Windows PowerShell 7.6、Go 1.24.6、Node 24.16.0、npm 11.13.0、JDK21、Android API/build tools 36、NDK 27.1.12297006。Android 设备可用，尚未在无 APK 时宣称安装或截图通过。

官方 audit 从 [31 high/7 moderate/1 low](native-preview-2026-10-11/npm-audit-before.json) 变为 [30 high/5 moderate/0 low](native-preview-2026-10-11/npm-audit-after.json)。剩余叶子是 braces 深嵌套模式栈耗尽、sprintf-js 精度 DoS；传递父依赖扩大计数，35 条不等于 35 个独立叶子漏洞。当前 npm 元数据没有两叶子的适用补丁；audit 建议的 RN 0.87.1 不满足 RNW 0.84.0 的 RN 0.84.1 peer，未强制主版本变更或豁免门禁。

初次 override 未完整生效，修正解析关系后保留原官方 npm URL/integrity；没有接受本机默认镜像锁来源。`npm ls` 在 workspace override 的旧要求范围上曾报 ELSPROBLEMS；干净安装、实际解析版本与锁检查分别保存，不能据此声称平台兼容全部通过。

- Gradle 9.0.0 ZIP 下载缓慢，中止本批自有 curl，部分文件不算完整分发。
- 9.3.1 offline debug 试编译完成 RN 插件，但因无 react-android/hermes AAR 缓存失败。online debug 之后中止，切换内置 JS 的 preview。
- PATH 优先是 Anaconda curl 7.61.0，遇到 TLS 握手失败；System32 curl 8.9.1 对相同官方源 HEAD/Range 实际通过。后续仍有超时，保存部分字节，不跳过 TLS 或摘要验证。
- VS 2022 Community 17.14 有 v143/MSVC14.44；VS 2026 BuildTools 无 C++ tools。模板是 v145，v143 只作还原试验，尚无编译兼容结论。SDK 22621 位于 `D:\Windows Kits\10`。DesktopBridge 缺失，dotnet 有运行时、无 SDK。
- Windows vcxproj 官方 NuGet 还原开始，ReactNative/Hermes/boost 大包连接关闭，未完成后中止并改用有摘要的预取。portable .NET SDK 10.0.401 获取失败/中止，没有安装成功；没有偷偷运行 UAC 或改系统工具链。

## 当前检查点与下一步

Android preview 构建进入 `configureCMakeRelWithDebInfo[arm64-v8a]`，AAR 获取仍进行中，**没有最终 APK/安装/启动/真机结果**。预取和 Android Gradle 继续运行，日志分别为 `.build/native-prefetch-resume-2026-10-11.log`、`.build/android-wallet-preview-2026-10-11.log`；节点烟测已停止。

先核对完整 AAR 校验和构建日志，再生成两端 APK，验证包名/内置 bundle/签名/架构，安装后通过 USB 回环联调实际节点的连接/断线/恢复。Windows 补齐受支持工具链、实际编译、安装、托盘和后台生命周期，不能以 ZIP/bundle 算完成。F1 模型/专业审查和 F2–F8 冻结恢复点保留。

Windows 桌面、Android 最终包/真机、iOS/macOS、手机节点宿主、Linux 实际运行/race、远程 CI、全原生材质均未验收。原始 `.build` 日志不是发行批准；耐久文件保存实际结果。M0.02/M0.03 不标 completed，不发布生产或进入资金业务；没有专业共识/资金审查批准。收尾检查及状态更新追加在本文件/会话日志，不抹掉失败历史。

## 后续纠错与可核对结果

上节为当时检查点。首次 wallet preview 随后实际 failed（15m13s），在 CMake 配置的依赖转换中下载 React/Hermes AAR 时 TLS 握手被远端关闭，没有 APK。保留 [首次失败尾部](native-preview-2026-10-11/android-wallet-first-failure.log)；该 Gradle 已退出，不将它继续描述为进行中。

React AAR 首次拼接的完整 SHA512 失败，下载器拒绝生成可用依赖。CRC/流式解压定位到 arm64 的 libreactnative.so 及第 18 段，实际重取该 HTTP Range 后重组；只有全文件长度及原官方 SHA512 一致后才接受。保留 [失败 CRC 诊断](native-preview-2026-10-11/react-aar-failed-crc.json)。Hermes 复用本次失败 Gradle 的不完整下载前缀（比较官方前缀，仅作为未验证的续传数据），续传完成后整个 81,084,380 字节的官方 SHA512 通过。前缀匹配与 CRC 都没有代替全文件校验。

两 AAR 的独立重新核对结果见 [完整摘要](native-preview-2026-10-11/android-aar-integrity.json)，复用记录见 [前缀来源](native-preview-2026-10-11/hermes-seed-reuse.json)。此后 wallet preview retry1 已进入实际 `configureCMakeRelWithDebInfo[arm64-v8a]`；还未据此宣称 APK/真机通过。日志为 `.build/android-wallet-preview-retry1-2026-10-11.log`。同一目录只运行一个预取进程，Windows NuGet 继续下载。

本机既有 Ubuntu-22.04 WSL2 可执行 Linux amd64 组件。当前源码重新交叉编译后，在 Linux 6.18.33.2 的真实子进程进行了 13 项检查：版本、真实 PID/platform/instanceId、chain=null/能力 false/no-store、live=200/ready=503、POST=405、错误 Host=400、未知路径=404、SIGTERM 正常退出、断线拒绝、重启新身份、非回环/DNS 监听拒绝。结果 [passed](native-preview-2026-10-11/linux-runtime-smoke.json)，实际脚本 [可复查](native-preview-2026-10-11/linux-runtime-smoke.py)。所有本批 Linux 节点已停止。覆盖 WSL Linux 真实运行，不是 Linux 本地编译、独立发行或 race；该环境缺 Go/C 编译器，race 仍 not_run。

新增 `.github/workflows/native-preview.yml`：两端 Android preview 实际构建与 Windows 节点组件构建，明确 SDK/版本和产物路径、缺产物失败，权限只读。YAML 解析和 matrix 核对 passed；新 actions SHA 由官方仓库 `git ls-remote` 核对，远程 job not_run。Foundation/security job 没有删除或放宽。工作流结构通过不能算远程 CI 或原生包通过。

加入新 CI 前完整 `npm run check` passed，日志 [保存](native-preview-2026-10-11/check-final-before-ci.log)，对应源码观察摘要 `bfb0360efa1d27db99f360fdbafd0b3d5a203b8e78a656f152869f657a203fdd`。后续源码摘要和适用检查单独记录，不扩张旧验证范围。

用户说“按照计划不断实现吧 我睡觉去了”，已创建当前对话 30 分钟 heartbeat（id `superfast`）接续已授权工作；按 NEXT_TASK 保存实际结果，主要方向与必要审查阻断保留。

## ANDROID-PACKAGES-20261011：实际包、真机失败及修复

后续 retry1 因 workspace 中 Hermes 编译器定位失败，retry2 因自定义 preview 的 `usesCleartextTraffic` placeholder 缺失而失败。两端改为 workspace 根的锁定编译器路径、默认 `false` placeholder 后，wallet retry3 和 admin preview 均实际构建成功；arm64-v8a/x86_64 四份 APK 的结构、独立包名、公开模板签名、Hermes 98 字节码、ABI 和编译后的严格回环网络 XML 均通过。历史包 receipt 和校验 JSON 以 `before-startup-fix` 名称保留，**这些包后来真机启动失败，不能再作为可运行客户端**。

`verify-android-preview.ps1` 从 APK 的实际资源表解析优化后 XML 路径，验证默认明文禁止、精确 localhost/127.0.0.1、无子域名、Manifest 正确引用且禁用自动备份。构建入口调用同一验证器才复制产物；PowerShell 7 为构建工具前置，npm 使用 `pwsh`。`.cxx` 是 CMake 输出，已加入忽略，避免生成缓存进入源码快照；没有删除源码或用户数据。

首次手机安装实际返回 `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user`。任务新建的 API36 x86_64 AVD 也停在 ADB unauthorized，未安装或验证 APP；自有模拟器 PID 121272 的路径/AVD/端口核对后已停止，没有停止用户 ADB 服务或改手机安全设置。

用户返回并要求“继续安装”，自行允许 USB 调试/安装后，两端 arm64 APK 均 `adb install -r` 返回 Success。但实际启动在 `mqt_v_js` 出现 SIGSEGV：`RNCSafeAreaViewShadowNode::adjustLayoutWithState` → Yoga `SmallValueBuffer`。保留 [钱包崩溃栈](native-preview-2026-10-11/wallet-safe-area-crash.log) 和 [管理端崩溃栈](native-preview-2026-10-11/admin-safe-area-crash.log)，不能将 `am start` 的 Status: ok 当作首屏通过。

两端及共享 UI 从 safe-area-context 5.5.2 升至锁定的 5.7.0，官方 npm integrity 核对，依赖图仅该记录及三个 manifest 的要求变更，777 条依赖/许可证检查仍通过。旧 CMake 未应用 RN 原生统一参数；[5.7.0 官方实现](https://github.com/AppAndFlow/react-native-safe-area-context/blob/v5.7.0/android/src/main/jni/CMakeLists.txt) 对 RN 80+ 调用 `target_compile_reactnative_options`，本机 RN 源码给 Android 加 `RN_SERIALIZABLE_STATE`。修复后实际安全区目标 build.ninja 已含该定义，未禁用 New Architecture/Hermes/安全区，也未放宽签名或网络检查。

重建钱包 arm64 成功（1m19s），SHA256 `15f955e9b015d5d166904c9bd929d3b5a8b194fd2ea37f5e60a1899873550fc1`；重建管理端 arm64 成功（57s），SHA256 `ac40a22ff17202fd2d990ce026cec8e083f6d4d9187a314c2eb29d25cff97204`。钱包更新安装成功，实际 UI hierarchy 包名正确、首页可见、真实 PID 存活；进一步连接/故障验收另记。管理端此时尚待更新安装及启动。

Windows 的 ReactNative/Hermes/boost/Cxx 四个 NuGet 预取均全文件 SHA512 通过。新的 MSBuild Restore 使用校验后的本地附加源并正常执行 NuGet 还原，未绕过 NuGet 或替换模板 v145；当前 v143 仅为实际试验参数，仍不宣称工具链或桌面安装器通过。新传递 Windows SDK 包获取进行中。

一次包含启动节点和 ADB 点击/输入的组合命令被自动审批拒绝，工具仅给出 `blocked by policy`，没有具体理由。未执行被拒绝的点击/输入；改用已存在的 `npm run dev:node` 启动只读服务与 USB 转发，由用户在手机输入地址并点击连接，待核对页面。该限制与此前手机 OS 安装限制分别记录。

## 本批最终 Android 结果与覆盖

修复后的四份 preview APK 均已实际生成并通过构建入口的完整包检查。以下是当前产物，首屏失败的旧版本只保留历史 receipt，不能混用。

| 产品/ABI | 当前 APK SHA256 | receipt |
| --- | --- | --- |
| Wallet arm64-v8a | `15f955e9b015d5d166904c9bd929d3b5a8b194fd2ea37f5e60a1899873550fc1` | [钱包 ARM64](native-preview-2026-10-11/wallet-arm64-v8a-receipt.json) |
| Admin arm64-v8a | `ac40a22ff17202fd2d990ce026cec8e083f6d4d9187a314c2eb29d25cff97204` | [管理端 ARM64](native-preview-2026-10-11/admin-arm64-v8a-receipt.json) |
| Wallet x86_64 | `b27e3ff2669977b5c3e7f7b5562fb084656f6c6d4418ebfee9524ae771750b2e` | [钱包 x86](native-preview-2026-10-11/wallet-x86_64-receipt.json) |
| Admin x86_64 | `832685a3fe996f1465cb2f1e4eac6284a7cc18d1c31f99bcb812635958b27659` | [管理端 x86](native-preview-2026-10-11/admin-x86_64-receipt.json) |

Xiaomi 2211133C/fuxi、Android16、1080×2400、arm64-v8a：钱包和管理端更新安装 Success，两端真实首屏显示并持续有存活进程（29464/31540）。使用已有 `npm run dev:node` 运行回环只读节点 PID116648，手机 USB reverse 19100；用户在两端分别输入地址并点击连接。两份 UI hierarchy 实际显示 `windows / amd64`、软件 `0.0.1-dev`、进程116648及真实运行时间，与节点 HTTP 响应一致；未知余额、无链、无交易服务仍明确显示。证据见 [设备 smoke JSON](native-preview-2026-10-11/android-device-smoke.json)、[钱包 UI](native-preview-2026-10-11/wallet-connected-ui.xml)、[管理端 UI](native-preview-2026-10-11/admin-connected-ui.xml) 及同目录两份 APP 截图。没有把 `am start` 或本地广播请求当作连接成功。

构建日志分别为同目录 `wallet/admin-arm64/x86-startup-fix-build.log`。x86_64 只通过构建/包检查，模拟器未授权，没有运行结果；iOS、手机节点宿主、故障恢复/取消、管理端钱包工作区隔离、大字号/旋转/读屏和完整材质仍 not_run。截图还显示浅色页面上的白色 Android 状态栏图标，对比度需修复；没有将本批窄范围安装/连接提升为完整视觉验收。

当前保留节点 PID116648（exec session85013）及该手机 reverse19100 供用户查看；退出或清理前先核对进程身份和转发，不能停止其他服务。自有模拟器已停止；所有 Android Gradle/预取均完成。Windows MSBuild Restore session43783 仍在正常还原新的 WindowsAppSDK 包，多次传输连接关闭的历史保留；此前预取的四个 NuGet 均通过全文件 SHA512，不重取已验证文件。DesktopBridge/.NET SDK/v145 和 GUI/安装器未通过。

最终源码检查：`npm run check` exit0 passed，覆盖 handoff/生成契约、锁/许可、源码边界、格式、lint/TS、Go vet/test/build 和四项真实 HTTP/进程 SDK 测试；日志 [保存](native-preview-2026-10-11/check-after-device.log)。该次源码观察为206文件、SHA256 `c8aac525b5bb67a3f2b715f745e39edc5ef308f6941ec417149c8e56c10085fd`，不覆盖上文列明的完整原生/发行缺项。

升级安全区库后重新执行官方 `npm audit --json`，exit1，仍为30 high/5 moderate/0 low/0 critical；[新报告](native-preview-2026-10-11/npm-audit-after-startup-fix.json) 保留，B-SEC没有关闭。`git diff --check` exit0，仅换行属性提示，无新增空白错误。证据复制时钱包 UI 原文件名为 `phone-wallet-connection.xml`，首次误用 `connected.xml` 被 ENOENT 中止；更正真实路径并再次校验两端UI与HTTP的PID一致后，才写设备结果，没有以缺失文件填造通过。
