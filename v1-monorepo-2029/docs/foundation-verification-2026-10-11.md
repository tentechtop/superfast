# M0 工程基座验证

日期：2026-10-11。环境：Windows amd64、Go 1.24.6、Node 24.16.0、npm 11.13.0。Git 已初始化，尚无提交，未推送；当前源码摘要另保存在 `.build/foundation-source-manifest.json`。没有连接或启动 sol 旧网络。

状态：**运行程序与共享客户端基础验证通过；M0 整体验收尚未完成，不能发行。** 没有数据库/P2P/创世链/共识/资金交易/密钥签名/管理登录或 AI。

## 实际执行

| 命令/路径 | 结果 | 证据范围 |
| --- | --- | --- |
| `npm run check` | 通过 | schema/生成物一致；锁定依赖和许可证元数据、静态导入/边界/已知秘密模式；Prettier、ESLint、严格 TS、go vet；Go 行为检查、节点可执行文件、TS SDK 真实进程测试。 |
| Go API 行为测试 | 3 项通过 | 拒绝非回环监听、只读/Host 边界、实例实际进程、业务能力 false、未初始化 ready=503。 |
| Node 客户端测试 | 4 项通过 | 地址/明文/凭证限制、超时/取消、格式/版本/大小/重定向/HTTP 错误；真实节点 PID/实例、停止报错和重启重连，并拒绝伪造链/能力及未知字段。 |
| Windows `go build -trimpath` | 通过 | 当前本机运行程序编译。 |
| `GOOS=linux GOARCH=amd64 go build -trimpath` | 通过 | Linux amd64 交叉编译；未在 Linux 启动，不能算 Linux 运行验收。 |
| `go test -race ./...` | 未通过 | 本机 CGO 未启用，工具拒绝执行；未得到并发检测结论。Ubuntu CI 已配置该命令，尚未远程运行。 |
| wallet `react-native bundle --platform android --dev false` | 通过 | 原生 TSX 及共享模块的 Android JS 打包，不是 APK 编译或设备运行。 |
| wallet `react-native bundle --platform ios --dev false` | 通过 | iOS JS 打包，不是 Xcode 编译或真机运行。 |
| admin `react-native bundle --platform windows --dev false` | 通过 | Windows JS 打包，不是完整桌面程序编译或安装。 |
| admin Windows `MSBuild windows/SuperfastAdmin.sln /t:Restore,Build /p:Configuration=Debug /p:Platform=x64` | 失败 | MSB4019：所选 Visual Studio 缺少 `Microsoft/DesktopBridge/Microsoft.DesktopBridge.props`。RNW CLI 另报告未找到 .NET SDK/nuget 工具。尚无安装包。 |
| 单独 admin `SuperfastAdmin.vcxproj` Restore/Build | 未完成 | 尝试绕过打包工程检查 Win32 核心，停留在 NuGet 还原阶段；已停止此次尝试，未得到编译结果。 |
| wallet Android `gradlew.bat assembleDebug --no-daemon --max-workers=2` | 未进入编译 | 已确认本机存在 Android 36、Build Tools 36.0.0 和 NDK 27.1.12297006。首次 Gradle 9.0.0 下载超时；第二次按本机系统代理、官方 downloads.gradle.org 与官方 SHA256 下载，进度到 10% 后停止本次尝试。尚无 APK，不算 Android 原生验证通过。 |
| `npm audit --json --registry=https://registry.npmjs.org` | 未通过 | 官方审计摘要 39 个受影响依赖项：31 high、7 moderate、1 low、0 critical；此计数含传递影响，不是 39 个独立产品漏洞。相关报告存 `.build/npm-audit.json`。 |
| `npm audit --omit=dev --json` | 未通过 | 相同摘要；RN/RNW 的依赖树包含开发工具，不能据生产依赖分类判断具体运行时可达性。尚未完成逐项分析与修复。 |

第一次使用默认镜像执行 audit 时，镜像接口返回 NOT_IMPLEMENTED；随后改用官方接口取得真实报告。没有把扫描失败解释成无漏洞。

## 门禁与未通过项

基础门禁 `npm run check` 不代替依赖安全检查；`npm run security:check` 在高风险项或审计错误时返回非零。CI 分别配置基础检查和安全检查，现有依赖告警使安全 job 不应放行。GitHub workflow 未推送、未执行，也未设置远程分支保护。

不能盲目使用 audit 的强制自动修复：当前建议中包含不匹配的 RN/RNW/CLI 主版本，可能破坏平台兼容。下一步核查实际可达路径、已修复版本与上游兼容更新；仍未解决的高风险项保持阻断，不能仅因开发工具分类而豁免。

后续还须补齐 Windows 打包/运行环境、Android 构建下载/还原与设备验收、macOS/Xcode/iOS 设备，实际三端连接、键盘/字号/读屏/工作区隔离、平台前后台与原生按压反馈。Android SDK 已存在，不能把缺少环境变量误说成没有 SDK。精细玻璃与完整页面仍待实现，本次使用实底原生壳。

两端 Android wrapper 统一使用官方 Gradle 9.0.0 地址并校验 SHA256 `8fad3d78296ca518113f3d29016617c7f9367dc005f932bd9d93bf45ba46072b`，来源为该官方发行的 `.sha256` 文件。只在构建进程临时使用本机代理，未将代理设置或凭据写入项目。

完整业务冻结包、HotStuff-2 模型、安全审查、储存故障、P2P 公网/NAT、密钥/绑定/登录与所有资金业务均未验收。源码和模板存在不能替代这些结果。

## 下一项

补齐 M0 协议/接口与平台验收，清理已知依赖风险；同时完成 [sol 初查清单](sol-reuse-review.md) 的审查。通过对应门槛后实施同步持久化的嵌入式 KV 和新的安全 P2P 层，再进入确定性链功能。

本批源码快照：148 个文件；清单 SHA256 `3ff78d6b226434ede17bdfdc700829fdbaeae91cd5917ca9df4e4f9e4cf9efe0`。清单含原生模板与当前工程源码，不包含设计图或 node_modules；它不是 Git 提交或发行批准。

交接核对补记（2026-10-11）：现存 `.build/foundation-source-manifest.json` 实际文件摘要为 `83bcb8938d9697f56e4709ecc6f1fac3a672d2f279ee24994068f16744de9c84`，与上面旧记录不符。已原样保存到 `docs/progress/evidence/foundation-source-2026-10-11.json`，不把它认作旧测试运行版本。旧结果与范围保留；本次交接基础检查和新源码快照另记 `docs/progress/evidence/handoff-2026-10-11.md`，不得通过改写旧摘要掩盖差异。

后续原生批次见 [NATIVE-PREVIEW-20261011](progress/evidence/native-preview-2026-10-11.md)：依赖补丁/清洁安装、Gradle9.3.1/独立 preview、Windows 节点便携 ZIP 与摘要、AAR 完整校验、实际 WSL Linux 进程检查已有新增结果。audit 仍 30 high/5 moderate；Android 首次构建 failed 后重试，Windows GUI/安装器、iOS、race 与远程 CI 没有通过结果。旧表保留当时状态，最新实际结果以新增证据/current.json 为准，不据旧表否定新增结果或据新批次改写历史。

## Android 原生预览的后续实际结果

本节补充此前失败记录，不覆盖其历史范围。两端四份 preview APK 已实际构建及校验；Xiaomi Android16 上两端安装、可见首屏和人工操作后的真实只读节点连接通过。旧包安全区组件 SIGSEGV 已按官方统一原生编译参数修至 safe-area-context 5.7.0，失败栈和旧 receipt 保留。当前包/设备/截图/命令及范围见 [本批证据](progress/evidence/native-preview-2026-10-11.md) 和 [设备结果](progress/evidence/native-preview-2026-10-11/android-device-smoke.json)。

这仅为原生只读基座的分项结果：无账本、密钥、签名登录、资金或 AI。状态栏对比度、故障恢复、工作区隔离、完整视觉/可访问性、iOS与手机节点宿主仍未验收。Windows 四个预取 NuGet 完整 SHA512 通过，新增 WindowsAppSDK 传递包仍在正常还原时遇到传输中断；DesktopBridge/.NET SDK/v145、GUI 与组合安装器未通过。安全/race/远程CI/完整冻结门槛保留。

2026-10-12 补记：Android 两端浅底状态栏对比度已在新 ARM64 包及 Android16 手机上核对通过；共享源码未进入 Gradle bundle 缓存输入的问题已修复，四包重新构建并加入源码新鲜度门禁。新包安装后连接状态未保留，新包节点连接仍为 not_run，旧人工连接结果仅对应旧包。详见 [本批 Android 记录](progress/evidence/android-statusbar-2026-10-12/README.md)。WindowsAppSDK Runtime/ML/WinUI 及 InteractiveExperiences 已完整校验；私有 .NET10.0.401 已执行核对，前置 SDK 分项通过，VS/v145/DesktopBridge 仍失败。全部移动、Windows 安装器与业务门槛没有完成。

2026-10-12 后续移动连接批次：成功查询改为明确时间和过期状态的只读运行快照，后台/隐藏工作区取消、迟到响应隔离与两个实例独立通过SDK/实际HTTP测试；完整客户端回归19/19。四份新APK实际构建、包校验和源码新鲜度通过，Android16两端ARM安装/已装摘要/首屏及管理端默认tab选中语义通过。真机连接/取消/过期/AppState/切页/TalkBack仍未操作，不由SDK结果推定。详见 [新批次证据](progress/evidence/mobile-connection-2026-10-12.md)。用户已取消Windows交付，本批没有Windows构建、安装器或工具链安装；M0、安全和完整冻结状态不提升。
