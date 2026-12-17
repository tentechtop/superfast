# 原生构建修复与私有工具链（2026-10-12）

工作包 M0.03；触发为 superfast heartbeat 与用户授权持续按计划开发。范围是 Android 状态栏、共享源码进入实际包的缓存与检查、Windows 依赖恢复及私有 .NET 工具链。根 AGENTS 7.1、M0 验收、批准的 Studio 设计及原生预览规范继续适用。没有链、密钥、签名登录、资金或 AI 实现，本批不提升完整平台/安全/协议冻结门槛。

开始 Git HEAD 为 b700eac9ef5d79be8cd49340fe6ef2711cebe108，已有 dirty/untracked 改动保留，无本批提交。开始 handoff status/check 通过，207 文件摘要 `008915e96ce663d524564b8d1962de429e9629846984b4be516e9bb0ec304305`；最终摘要由收尾 sync/check 保存，是观察点。

## Android 实际修复

要求→实现→验证：共享 AppFrame 以 dark-content 承托已批准浅色安全区；API35+ 不依赖背景色写入，Windows 分支不挂移动 StatusBar。两端 ARM64 更新安装、已安装 base.apk 哈希、首屏进程、原生 LIGHT_STATUS_BARS、截图均核对通过。根代理另查看两端实际截图，深色时钟/Wi-Fi/充电图标可见。[详细设备及四包记录](android-statusbar-2026-10-12/README.md)保留旧版和覆盖边界。

实际失败是第一次正常构建仍 UP-TO-DATE 且 APK 哈希未变，共享 packages 在 APP 根外未被 Gradle bundle 输入跟踪。两端 BundleHermesCTask 追加 packages/design-system 的源码/JSON/资产和根 manifest/lock；既有任务输入/输出与正常缓存保留。首轮正常 bundle 执行、换 ABI 复用、无源码变化重复 ARM64 构建复用且 APK 哈希相同。强制单任务诊断仅作定位，不冒充正常缓存修复验证。

build 入口强制源码新鲜度检查：实际 APK 内 HBC 与生成 HBC 的 SHA256 相同，composed map 的已打包应用及共享源码按 LF 与磁盘一致，缺必需源或失配则在复制发布目录前失败。四包各 11 个工作区源码核对通过。独立 JSON 负例五项拒绝；真实 AppFrame 临时变化被完整 verifier 拒绝且原始字节恢复；根代理另改变生成 HBC 单字节，门禁因 APK/HBC 不一致退出1，恢复后哈希相同。证明范围为可信本地构建输出一致性，不是字节码反编译、依赖/资产完整性或原生业务验收。

本批新 APK SHA256：

| 产品 / ABI | SHA256 |
| --- | --- |
| wallet / arm64-v8a | 55d7ebbf97b701b84e1e5279428c9762df2ddadf3b5b265f2a7d1a0aa1b30699 |
| wallet / x86_64 | bde53ed352360c718c7549f9174f28a36572bcc6a8a14db1e74f204a70481a8f |
| admin / arm64-v8a | 54ecb26936215ee7627991069e4fd10d1de44604872a5fbf44280c53bea7441a |
| admin / x86_64 | dbdb053260c59566d4aa8b3a428af77bac385ffdd88d0e3986659f3415eb22c8 |

新包首屏尚未连接节点；没有注入 tap/text 或把旧包用户手动连接推定为新包通过。故障恢复、工作区、可访问性、旧 Android/x86 实机、iOS 和完整材质仍 not_run。

## Windows 依赖与 SDK

前批唯一 WindowsAppSDK 预取 session58958 已退出0。Runtime/ML/WinUI 全长及官方 SHA512 均通过；ML/WinUI 另由子代理独立核对。正常 NuGet Restore 仍在 InteractiveExperiences 包发生三次连接关闭，session67732/PID123496 按身份结束，保留实机 exit -1 和主动中断原因。官方 catalog 元数据记录26273721字节；根代理唯一预取 session56571 经分段恢复后退出0，整包 SHA512 再独立匹配。默认 NuGet 签名检查没有关闭；缓存完整不等于完整依赖图还原。

`.NET SDK 10.0.401` 官方 ZIP 完整300608304字节和 SHA512 通过。新离线准备器检查 ZIP 安全路径、条目/展开资源限制与 Windows 别名，逐文件对比5577文件/807336133字节；固定私有目录 `.build/tools/dotnet-10.0.401-win-x64` 的 --list-sdks / --info 实际退出0、SDK10.0.401/x64。第二次复用及 VerifyOnly 均退出0，整树/EXE/只核验标记哈希相同，11项父进程环境未变。

首次在暂存 SDK 执行后 Directory.Move 遇到 Access denied，失败 receipt/日志/暂存保留；修正为逐文件核对后先安全移动，在最终路径执行并写完成标记。审查另发现失败报告可能残留 passed，catch 已统一重置 failed。7项危险路径、坏长度、非法输出到源码均拒绝。没有全局 .NET/VS 修改或未知目录删除。

根代理独立临时 PATH 前置检查 exit1：dotnet-sdk 分项改为 passed，SDK22621/包装工具也通过；VS>=18.6.1/v145、DesktopBridge 仍 failed，结束恢复原 PATH。未重复已知 MSB4019 的原生 Build，未用 v143 宣称支持。两次 `/t:Restore` 中 v143 仅供现有 VS2022 读取依赖工程的诊断覆盖，vcxproj 前后哈希未变；不含编译。

耐久文件在 [Windows 本批目录](windows-native-2026-10-12/prerequisites-private-sdk.json)：官方包元数据/完整摘要、两次 Restore 请求/日志/结果、SDK准备/复用/VerifyOnly/父环境/负例/失败收据。正常 Restore 重试结果与最终检查另追加于本页收尾记录。

正常 Restore 重试最终自行退出0，用时420.70秒，19包、0警告/0错误，session69325/PID97324已结束；没有停止重试或关闭默认签名检查。[实际还原摘要](windows-native-2026-10-12/nuget-restore-retry-summary.json)分列生成的5个目标与未编译边界。WebView2先响应OK但正文未开始的等待记录保留，最终正常完成，不需要预取或绕过。

NuGet生成的 `superfast-admin/windows/SuperfastAdmin/packages.lock.json` 原样保留，SHA256为 `336af93e3f3daf583ab0665bd7dc8fb7c01aefb828c6a4e69298d9201fb23d4a`，纳入最终源码观察。根代理另核对19包的lock contentHash与正常还原metadata一致，并重新计算8个有官方完整归档清单的实际缓存包SHA512/长度，全部匹配。[锁/缓存结果](windows-native-2026-10-12/nuget-lock-cache-verification.json)不替代安全或许可证专业批准。lock的contentHash采用排除签名元数据的原始内容口径，和整个签名ZIP的SHA512分别保存，依据 [NuGet官方说明](https://github.com/NuGet/Home/wiki/Nupkg-Metadata-File)。未改lock哈希去迎合整包摘要，也未更换包内容。

## 审查、资源与后续

android_statusbar 实现/设备/缓存验证；windows_toolchain_review 实现 SDK 准备及正负例；nuget_metadata 独立审查元数据、SDK 与 Android 构建门禁；根代理另复核源码、前置、截图、HBC 负例及资源。均为工程 AI 审查，不代表专业共识/资金/安全批准。

已有只读节点 session85013/PID116648 保留，实际 runtime/live=200、ready=503/chain=null/capabilities=false，instanceId 与此前一致；USB reverse19100 保留。Android 构建/两份唯一预取已结束，SDK旧失败暂存保留。安全 audit 30high/5moderate、race、远程CI、iOS及 F1–F8 未闭合；用户模型/思考选择规范已记录，AI安全存储/设置/推理尚未实现，真实凭据未保存。

下一项继续 M0.03：按正常 Restore 的最终结果接续依赖；补齐受支持 VS2026 C++/v145/DesktopBridge，前置通过后才实际原生编译/安装。独立推进移动故障/工作区/可访问性和集中冻结，不重取已校验的大包或扩大平台结果。

## 收尾实际检查

`npm run check` exit0：handoff、生成契约、777份依赖许可元数据/锁、源码边界、格式、ESLint、TypeScript、Go vet/test/build及4个真实SDK网络/节点测试通过。PS三脚本解析零错误、拒绝SDK输出覆盖package.json（源哈希不变）、HBC配对负例、12个本地文档链接及git diff --check通过。正常还原后新增lock也通过适用格式检查。未改npm依赖版本，所以沿用此前仍失败的audit，不以NuGet无错误替代它。全量检查日志与最终命令/源码摘要单独耐久保存。

第一次收尾sync在新日志条目尚未追加时按规则拒绝，check未进入业务验证；追加实际日志后sync/check通过，没有修改门禁。最终正常Restore及所有本批构建/预取/SDK子进程已结束，节点与USB reverse继续保留。
