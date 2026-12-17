# Windows 原生前置与依赖恢复批次

时间：2026-10-11 深夜至 2026-10-12（Asia/Shanghai）。范围 M0.03；按 AGENTS 7.1、开发计划 M0.03、原生构建说明完成前置核对、可重复检查和依赖恢复。本批没有完成 Windows 客户端或安装器。

开始状态：handoff:status/check 通过，206 源文件摘要 `c8aac525b5bb67a3f2b715f745e39edc5ef308f6941ec417149c8e56c10085fd`。Git HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`，既有 dirty/untracked 变化已核对保留；本批没有提交。

| 要求 | 实现/证据 | 实际结果与边界 |
| --- | --- | --- |
| 使用锁定 RNW 的受支持工具链 | `scripts/check-windows-prerequisites.ps1`，从 RNW/CLI 0.84.0 源码读取要求；记录来源 SHA256 | 主机检查 exit1：VS >=18.6.1/v145、.NET SDK10.0 缺项；SDK22621/包装工具通过；没有降到 v143 宣称受支持 |
| 前置检查可重复且不改系统 | `npm run check:admin:windows:prerequisites -- --OutputPath .build/windows-prerequisites-root-20261012.json` | 实际 7 项检查、3 项失败；PS7 Parser 零错；输出源码路径的负例被拒绝，package.json 哈希未变 |
| Windows 实际编译证据 | VS2026 的 MSBuild，Release/x64、工程原 v145、SDK22621 | exit1/MSB4019：缺 VC/v180/Microsoft.Cpp.Default.props；未到 C++ 编译，没有 EXE/安装器 |
| 原生 NuGet 正常还原及下载完整性 | 新增三个 WindowsAppSDK 精确版本元数据，官方 catalog 的 packageHash/size | 元数据逐字段核对通过；完整三包下载/还原尚未完成，不能把 Range 长度检查当整包通过 |
| 用户新确认模型/思考设置 | 根 AGENTS、protocol-v1 §13、wallet-agent-design | 记录开发 API 与用户可选模型/思考要求；实际仅 GET /v1/models 200/10 标识，未实现设置页面或推理/工具调用 |

## 工具链与失败保留

锁定 CLI 默认 VS 最低 18.6.0，RNW `rnw-dependencies.ps1` 为 18.6.1；检查取后者。工程 v145，默认 SDK22621，.NET SDK10.0。VS2022 Community 17.14 当前只有 MSVC14.44/v143；VS2026 BuildTools 18.4 低于要求且缺 VC。两个实例均缺 DesktopBridge，当前 dotnet 只有 host/runtime，没有 SDK。

[RNW 0.84 发布说明](https://devblogs.microsoft.com/react-native/react-native-windows-v0-84-is-here/)要求 VS2026，旧手动环境页面不能覆盖锁定代码的要求。已完整 SHA512 校验的 RN NuGet 内 x64 DLL 的 PE LinkerVersion 14.51 是补充观察，不是全面 ABI 证明；[微软 ABI 文档](https://learn.microsoft.com/en-us/cpp/porting/binary-compat-2015-2017?view=msvc-170)要求链接器至少与所有输入二进制中所用最新工具链相同。没有以 v143 降级解决发行构建。

旧 Restore session43783/PID122348 连续收到 Runtime/ML/WinUI 大包传输关闭错误；根代理按绝对 MSBuild 路径和本工程 Restore 命令核对身份后停止，仅此任务进程。状态 `interrupted`，已有日志与缓存保留，没有终止其他开发者进程。原有四个 NuGet 完整校验结果保留；新增三包使用同一预取脚本，正常还原仍须在下载完整和工具链补齐后执行。

独立核对 .NET10.0.401 win-x64 ZIP 的官方 release metadata、校验清单及 HEAD：size300608304、精确 URL/SHA512 一致，已加入预取清单；这里只是 [来源证据](windows-native-2026-10-11/dotnet-sdk-source-metadata.json)。没有下载整包、安装或执行，旧 partial ZIP 未被信任。后续先完整摘要验证，再使用私有 SDK 目录和构建进程 PATH，不需要把全局配置修改混入本批。

16:11:22 UTC 更新：[下载观察](windows-native-2026-10-11/download-observation.json)记录 Runtime 包 150757509 字节下载完成，预取器整包 SHA512 通过，根代理再次独立计算得到同一官方摘要 `c0acf51aefeada182e531f3eff8ce61deebdc07a35b2833a3a6375fd1b7402271185fae059c58c93a3da2e587bf3aa01bb8d63abd18f4d11bad2a32dd144793a`。ML 当时只有部分 Range，WinUI 未开始；两者整包验证 `not_run`，唯一预取仍在运行。原有四包加本次 Runtime 可用文件不代表完整 restore 已通过。

## 审查与验证

工程审查由两个独立子代理及根代理完成：官方元数据转换、工具链来源/版本、文件及组件检查、报告路径限制、真实门禁失败和新模型配置条目。发现的报告路径误覆盖风险已限制至指定目录 JSON；包装范围补 MakeAppx/SignTool。没有共识/资金代码或专业安全批准。

根代理实际执行 npm 前置入口 exit1，独立 PS7 解析及非法输出路径负例通过；源码边界检查与 git diff --check 通过。没有更改业务/Go/SDK 实现，不重复上一版本已通过的运行测试。最终格式/交接结果另附。本批不改变此前 npm audit 30 high/5 moderate、iOS、远程 CI、移动完整验收和完整冻结阻断。

补充实际核对：`npm run format:check` exit0，当前要求/构建/Agent 文档 52 个本地链接可解析；三个官方 NuGet 来源与清单独立转换一致，.NET 官方来源/校验清单/HEAD 一致。只读节点进程116648的身份与 runtime 再次匹配，chain=null。没有重跑无变化的 Go/SDK 业务测试，也没有提升旧 audit/原生/冻结结果。

耐久文件见 [本批目录](windows-native-2026-10-11/nuget-source-metadata.json)：官方依赖元数据、实际主机 JSON、真实构建/还原失败日志、下载观察及脱敏模型发现。下载观察是保存时点，下一批先检查记录的进程/日志，不并发重复预取。仅完整长度+官方 SHA512 通过后才能记整包成功。

下一步：完成预取并正常还原；补齐合格 VS2026/v145/DesktopBridge 与完整 .NET10 SDK，重复前置检查后实际原生编译/安装。可独立继续 Android 故障/状态栏/工作区验证和完整冻结，不把只读便携节点或 APK 预览当完整链。

最终handoff:sync/check均exit0，207源文件摘要 `008915e96ce663d524564b8d1962de429e9629846984b4be516e9bb0ec304305`；当前基础/原生/安全/业务状态没有自动提升。实际命令结果归档见 [最终检查](windows-native-2026-10-11/final-checks.json)。
