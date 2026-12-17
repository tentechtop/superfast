# Windows 原生构建与桌面交付边界审查

2026-10-12；独立只读审查。依据根/admin AGENTS、AI_HANDOFF、current/NEXT_TASK、实际 RNW/CLI 0.84.0、工程与正常 Restore 生成的 19 包锁。审查只新增本目录证据，不改原生工程、布局、依赖、手机或系统。源码位置和原始字节 SHA256 见 `windows-native-build-review.json`。

## 实际结果

| 项目 | 结果及覆盖范围 |
| --- | --- |
| 工程/官方锁定源码审查 | passed；静态核对构建、bundle、CLI、包/运行时边界 |
| Windows 锁定 Hermes 编译器执行 | passed；NuGet `Microsoft.JavaScript.Hermes/0.0.0-2605.6002-2279da22/tools/native/release/x86/hermes.exe --version` exit 0；Hermes 1.0.0，HBC **99**，见 `windows-hermes-version.txt` |
| Release/x64 原生编译 | not_run；本审查不重复构建，当前前置报告仍缺受支持 VS≥18.6.1/v145/DesktopBridge |
| 安装、首屏、节点连接、生命周期 | not_run；不能由静态审查、依赖还原或 Hermes 执行推出通过 |

私有 .NET 10.0.401、SDK22621、19 包正常 Restore 的已通过证据由上一批保留；工程仍采用新架构和 v145。模板中旧 `MinimumVisualStudioVersion=17.0`、SLN 17.x 标头不能覆盖已锁 RNW/CLI 的更严格工具链要求。

## 要求 → 实现 → 验证路径

| 要求 | 实现位置 | 后续实际验证 |
| --- | --- | --- |
| Release 离线加载本次 JS/Hermes | `Bundle.props:17` Release 默认 UseBundle=true；`Bundle.Cpp.targets` 定义 BUNDLE 并标记 DeploymentContent；`SuperfastAdmin.cpp:43–49` 从 EXE 目录 `Bundle/index.windows.bundle` 加载 | 本次构建独立目录；核对内置 HBC99、生成/部署摘要、composed map 中已打包应用/shared 源码与磁盘；实际首屏且无 Metro |
| 保留真实原生平台与支持工具链 | `ExperimentalFeatures.props` RnwNewArch=true/UseExperimentalNuget=true；app vcxproj:53 v145；RNW EnsureRnwNewArch | 前置通过后受支持 MSBuild Release/x64；保留每步退出码/日志；不传 v143 |
| 可安装/运行的桌面包 | `SuperfastAdmin.Package.wapproj:16–18,67` 导入 DesktopBridge；引用 app；Composition.Package.targets 引入 VCLibs.Desktop | 核对实际打包 manifest/依赖/签名/版本；本机真实安装、启动、联网和卸载各自记录 |
| 关闭 UI 不停止节点、托盘与可选开机启动 | admin AGENTS 要求；当前 WinMain 仅创建/启动 ReactNativeWin32App | 当前未实现节点监督、托盘或自动启动；未来实现后分别验证，不能由独立 Go EXE 存在推出通过 |

## Release bundle 的实际构建链

官方本地 `node_modules/react-native-windows/PropertySheets/Bundle.props` 默认：app root `superfast-admin`；入口 `index.js`；BundleOutputPath/BundleContentRoot=`windows/SuperfastAdmin/Bundle`；BundleAssetName=`index.windows.bundle`。SourceMapDir 默认 `FullOutDir/sourcemaps/react`，基础名同 BundleAssetName。

`Bundle.Common.targets:11–25` 的实际顺序：

1. MakeBundle（PrepareForBuild 前）执行 `npx @react-native-community/cli bundle --platform windows --entry-file index.js --bundle-output <bundle> --assets-dest <BundleContentRoot> --dev false --reset-cache --sourcemap-output <base>.packager.map --minify false`。
2. 锁定 NuGet x86 主机 Hermes 工具（即使目标 x64）执行 `-emit-binary -out <bundle>.hbc <bundle> -O -output-source-map`，HBC 覆盖 `.bundle`，编译 map 移至 `<base>.compiler.map`。
3. RN `scripts/compose-source-maps.js` 合成 `<base>.map`；资产也必须进入实际部署的 Bundle 目录。

MakeBundle 的 Metro Exec 带 **ContinueOnError=true**。若 Metro 失败而目录残留旧 JS，后续编译可能使用旧内容；因此 MSBuild exit 0 本身不足以证明当前 JS 已交付。建议入口使用唯一、原为空的本批 bundle/map 目录，另有退出码严格的 Metro/Hermes 检查，并核对真正部署的 HBC 与已打包工作区源码；不得依赖文件存在/旧 map、Android HBC98 或强行跳过检查。资产、第三方依赖内容和实际 native runtime 另验，不扩大源码新鲜度的宣称。

`InjectBundleContent` 是 DeploymentContent 元数据；不能据此保证直接 Build 的 EXE 同目录已完整复制 Bundle。本 app 硬编码读取 EXE 的 `Bundle` 子目录，实际交付入口必须验证或明确复制当前生成的 bundle/资产到该位置，再核对摘要。

## 可复用命令与副作用

支持工具链齐全后，根目录现有官方 npm 路径的构建专用命令如下（本次未执行，仍受前置阻断）：

```powershell
npm run windows --workspace=@superfast/admin -- --release --arch x64 --no-packager --no-deploy --no-launch --no-telemetry --msbuildprops RestoreLockedMode=true,WindowsTargetPlatformVersion=10.0.22621.0
```

CLI 默认 Build **整个 SLN**，包含包装工程，因此 DesktopBridge 仍是依赖。当前 SLN 只有 Debug/Release×x86/x64/ARM64；**不要加 `--bundle`**，官方 CLI 的该选项会选择工程不存在的 ReleaseBundle/DebugBundle；普通 Release 已自动 bundle。[RNW 0.84 CLI 选项](https://microsoft.github.io/react-native-windows/docs/run-windows-cli/)与本地 `runWindowsOptions.js`/`utils/deploy.js:53–60` 一致。

直接 app vcxproj 可以用于独立原生编译步骤，但 `RequireSolution.targets:12–14` 在 PrepareForBuild 检查 **SolutionPath、SolutionDir、SolutionFileName** 三个值，须传真实解法上下文，不能只沿用前次 Restore 的 SolutionDir：

```powershell
& <受支持VS的MSBuild.exe> <app.vcxproj> /t:Restore /p:Configuration=Release /p:Platform=x64 /p:RestoreLockedMode=true /p:SolutionPath=<完整SuperfastAdmin.sln> /p:SolutionDir=<windows目录含尾斜杠> /p:SolutionFileName=SuperfastAdmin.sln
& <同一MSBuild.exe> <app.vcxproj> /t:Build /p:Configuration=Release /p:Platform=x64 /p:SolutionPath=<同上> /p:SolutionDir=<同上> /p:SolutionFileName=SuperfastAdmin.sln
```

入口应显式传本批 OutDir/IntDir/bundle/map 路径、锁定SDK版本并保留真实日志。直接 app Build 和包装 Build 是独立结果；跳过包装工程不能称安装器完成或 DesktopBridge 通过。

`run-windows` 默认桌面部署不只是启动 EXE：锁定 `utils/deploy.js:269–330` 会启用 Developer Mode、部署 MSIX/layout、查询 Get-AppxPackage 并增加 CheckNetIsolation loopback exemption。仅 `--no-launch` 仍可能改变部署/系统状态，构建专用步骤必须带 `--no-deploy`。签名开关且有证书文件才选包部署；默认未配置证书时走 layout（DeployAppRecipe，或安装依赖后调用旧 Debug DeployLayout fallback）。Release 默认 CLI 运行不能视作已验证生产安装路线。

## WinAppSDK packaged/unpackaged 与交付缺项

app vcxproj 的 AppxPackage=false 表示此 Win32 app 由外部包装工程包裹；它**没有证明便携 EXE 的运行时闭包已准备好**。锁定 WindowsAppSDK 1.8.260508005/Foundation1.8.260505001 自动 bootstrap 仅在 `WindowsPackageType=None`、非 self-contained、Exe/Winexe 时启用；本 app 未显式选择 WindowsPackageType=None，WinMain 未手动调用 bootstrap。RNW `WinUI.props:15` 还默认 WindowsAppSdkAutoInitialize=false，以避免 WinAppSDK≥1.7 重复编译 initializer。

后续须从受支持 MSBuild 的实际属性/编译列表核对 WindowsPackageType、WindowsAppSDKSelfContained、BootstrapInitialize 和自动初始化；不能凭 NuGet Restore、AppxPackage=false 或输出 Bootstrap.dll 推定未包装启动有效。WindowsAppSDK 的官方[未包装部署说明](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/deploy-unpackaged-apps)要求部署相应 runtime 并初始化，VC++ runtime 也属于交付依赖；MSIX 与自包含方式有各自部署路线，应选择并实际验证。

NuGet Foundation C.props 会在 Build 后复制 Bootstrap.dll；Hermes.targets 会复制平台 hermes.dll/可选 hermes-icu.dll；ReactNative/WinUI/资源与 VCLibs 仍需验证实际依赖闭包。生成一个 EXE 不能代替包 manifest、DLL、资源、Bundle 与 runtime 安装的核验。

当前 manifest 仍是模板 Identity=SuperfastAdmin/Publisher=CN=hcg/Version=1.0.0.0，包显示名与 app Window title 仍 SuperfastAdmin；实际 npm 软件版本0.0.1。Windows preview 身份、显示名、版本和签名边界需按内部预览明确处理并验证，不能把模板身份作为已批准正式发布身份。正式签名/发行、节点组合安装器、托盘与可选自动启动均保留未完成。
