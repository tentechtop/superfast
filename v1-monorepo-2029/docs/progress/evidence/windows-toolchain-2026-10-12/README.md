# Windows 原生工具链只读审查（2026-10-12）

当前不能静默补齐工具链：进程没有提升管理员令牌；现有 VS2026 BuildTools 18.4.2 低于锁定 RNW 0.84.0 要求的 18.6.1，且缺 C++、v145 和 DesktopBridge。此次只读取主机与微软公开元数据、下载两份小型 bootstrapper 并核验，未执行安装器、编译或修改系统。

`host-inventory.json` 保存 Installer 4.4.38.63497、既有 BuildTools 实例 `6156f3df` / `E:\softspace\vsst`、全部相关组件查询、三个策略位置及令牌结果。实例当前没有报告需要重启；这个结果不能预测更新后的重启要求。

官方稳定渠道当前为 **18.10.3+12224.181**。`https://aka.ms/vs/18/stable/channel` 和 `https://aka.ms/vs/stable/channel` 实际返回同一 `VisualStudio.18.Release.chman`；JSON 内容的 channel ID 为 `VisualStudio.18.Release`。官方文档示例中的 `VisualStudio.18.Stable` 与此次实际元数据不同，应优先使用既有注册实例及真实 channel ID，不猜测迁移。发布历史列出 2026-09-29 发布的 18.10.3。

`setup-bootstrapper-verification.json` 记录可按 channel 精确校验的通用 `vs_Setup.exe`：5,691,440 字节，SHA256 `b5f98e377151f7d0f245acc50d5833422d2ff2a9becc3ae13f30ebf83406eedc`，Authenticode `Valid`、Microsoft Corporation、文件版本 18.10.12224.181。文件已安全移动至 `F:\workSpace2029\superfast\.build\native-downloads\vs_Setup-18.10.3.exe`，移动前后摘要一致。执行前还应重新验证完整长度、摘要和签名。

`bootstrapper-verification.json` 另外记录发布历史指向的专用 BuildTools bootstrapper：5,693,376 字节、Microsoft 有效签名、18.10.3，保存在 `.build/native-downloads/vs_BuildTools-18.10.3.exe`。它的实际 SHA256 与官方 URL 摘要路径一致；channel 没有为这份专用 EXE 提供独立 payload 长度和摘要，因此本批没有把它当作通过 channel 精确校验的执行输入。

`toolchain-update-review.json` 提供未执行的 update → modify 参数、BuildTools 组件与恢复边界。微软组件目录支持 `Workload.VCTools`、`VC.Tools.x86.x64`、`Windows11SDK.22621`、`Workload.UniversalBuildTools` 和 `ComponentGroup.UWP.VC.BuildTools`。UniversalBuildTools 的必需包装组件是 `ComponentGroup.UWP.BuildTools`；IDE 对应 `ComponentGroup.UWP.Support`。产品映射改变后仍须检查真实 DesktopBridge props/targets、MakeAppx/SignTool 和合格 native 工具链，不能仅凭组件或目录存在视作完成。

异常 catalog 原件和重试均保留。channel 预期 31,207,558 字节 / SHA256 `5a0474ac0d50b9805144617bc0e9fd93c18a7a80a1a82ec690e9bf6b8a25ccc8`，官方 CDN 实际两次返回 18,375,498 字节 / `7c3ba7bdc81a44b65b98dbc1c7cebc3d49249624a642f08ee7e8ae6fb7534867`。响应没有 Content-Encoding，Content-Length 为实际长度；指定 identity、查询参数重试仍相同。内含 detached signature，但本批没有验证它。不能据此认定压缩、格式转换或 payload 更新是原因，也不能忽略 channel 的完整性失败。这些 catalog 仅作交叉诊断，不传入安装器；官方安装器必须正常获取并校验自己的元数据和组件。

微软文档明确标准用户不能编程使用 `--quiet` / `--passive`，即使 AllowStandardUserControl 允许手工更新也一样。应在执行入口启动任何安装器前检查提升令牌，失败即留证，不自行 RunAs、修改注册表策略或打开 UAC。`--wait` 只用于 bootstrapper；已安装的 `Installer/setup.exe` 不支持该参数，调用方也应等待子进程。`--norestart` 延后重启；3010 表示必须重启后才可使用，1641 表示已启动重启，0 才是成功完成的通常返回值。安装前后的实际返回码、日志、vswhere 和文件检查才能决定后续状态。

官方依据：

- [Visual Studio 2026 发布历史](https://learn.microsoft.com/en-us/visualstudio/releases/2026/release-history)
- [BuildTools 工作负载与组件目录](https://learn.microsoft.com/en-us/visualstudio/install/workload-component-id-vs-build-tools?view=visualstudio)
- [安装器命令行参数与退出码](https://learn.microsoft.com/en-us/visualstudio/install/use-command-line-parameters-to-install-visual-studio?view=visualstudio)
- [命令示例、等待与提升要求](https://learn.microsoft.com/en-us/visualstudio/install/command-line-parameter-examples?view=visualstudio)
- [标准用户策略与注册表优先级](https://learn.microsoft.com/en-us/visualstudio/install/configure-policies-for-enterprise-deployments?view=visualstudio)
- [DesktopBridge C++ 框架包](https://learn.microsoft.com/en-us/troubleshoot/developer/visualstudio/cpp/libraries/c-runtime-packages-desktop-bridge)
