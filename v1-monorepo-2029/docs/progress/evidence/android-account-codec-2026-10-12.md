# F8 Android Hermes 账户编码器实际运行

2026-10-12，`F8-ANDROID-HERMES-CODEC-20261012`，M0.04。真实 Android 16 / x86_64 / Hermes Release 运行 **327/327 案例通过、24190 次断言、251 个固定资料案例、1204 个 proper prefix、0 错误**。本批完成共享 unsigned codec 的独立 Android 诊断；未实现账户签名、账本执行或钱包资金功能。

起点为已通过交接检查的 394 源条目，摘要 `a1630d298aaeee7af1fa18758cc3e3682a0caa0a66276ed7404d6215b3ba9d0c`，候选 0.24.0 / 197 draft。Git HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`，既有 dirty 改动保留。旧 Go/TS codec、资料与产品工程不修改，不重跑旧 Go/Python/Node 功能套件，Windows 交付继续取消。

## 实现及独立包

- `tests/native/wallet-account-codec/runner.ts`：先记录实际 Hermes 特性，再惰性导入共享 codec，不补 polyfill。完整检查 4 statements + 87 旧字节案例 + 160 新 host 案例、所有字段、精确整数、错误顺序、复制和当前运行时的 host 边界。
- `tests/native/wallet-account-codec/index.js`：仅诊断页面及固定报告标记，不导入产品入口、不读取账户、签名或连接节点。页面明确显示诊断用途。
- `scripts/prepare-account-codec-diagnostic.mjs`：在全新 ignored overlay 中复用现有 SDK/JDK/依赖和公有 debug key，独立包名 `com.superfastwallet.codecdiagnostic`。产品钱包及管理端 APK 不覆盖，六份产品配置原件保持。
- `docs/protocol-freeze/android-account-codec-validation.md`：区分准备、编译、包检查、设备执行与完整资金/协议验收。

`completed-build.json` 记录 D 目录实际离线构建，7 命令退出 0，10 源绑定稳定。格式/类型检查复用未改变的 B 版本通过证据，仅对修订生成器重查格式/语法和受影响构建。实际使用 Node 24.16.0、Java 21、RN 0.84.1、CLI 20.2.0、SDK/build-tools 36，NDK 和 Gradle 使用既有缓存。

| 产物      | 实际结果                                                                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APK       | 17420249 bytes，SHA256 `64cc2204019529e191c7977acb18cd39cc47b5ba347c3563fb82a8e662ca1416`                                                                                                         |
| HBC       | 1196608 bytes，版本 98，SHA256 `ed9c138bff29d60432a65286ebb4cebdb0d593e081375f2b75726642719604c8`                                                                                                 |
| 包检查    | 独立 AppId，只有 x86_64 native libraries，`libhermesvm.so`/`libreactnative.so` 存在，APK 内 HBC 与生成 HBC 完整字节相同                                                                           |
| 签名/权限 | apksigner 验证 APK v2 公有 Android Debug 签名；无 INTERNET，allowBackup=false，usesCleartextTraffic=false                                                                                         |
| 来源      | packager map 503 sources，runner/index/codec/两份 JSON 的完整 contents 精确匹配 5 个 LF 摘要；compiler map 1 source；composed map 499 sources，3 个 JS/TS contents 匹配，实际组合函数输出完全相等 |

`completed-artifact-inspection.json` 保存 31 份 overlay 文件、6 份产品配置原件、实际 Node require cache 198 文件、Python 63 runtime 文件及工具/可执行程序/产物摘要。合成 map 没有两个 JSON 的映射；完整 JSON 内容由 packager map 绑定，不伪补不存在的 compiler mappings。首次已通过的 aapt/signature/archive 命令只复核 raw 和摘要，不重复执行。

## 真实设备、授权和结果

初次 `final-device-preflight.json` 的 `emulator-5554` 为 unauthorized；只读 getprop 实际退出 1，安装/执行当时 not_run。用户随后明确回复“打开窗口，我来授权”。确认同一 task-owned AVD/端口/headless 进程后通过 console 停止，保留 userdata，使用 `WindowStyle Normal` 打开同一 `superfast-m0-preview`，见 `visible-emulator-process.json`。不修改 ADB 信任 key、不清空数据、不操作实体手机。

`actual-native-run.json`：2026-10-12 11:47:23.988–11:47:27.144 UTC；serial `emulator-5554`，Android 16 / API 36 / x86_64，独立 AppId，PID **3637**。15 个 ADB 命令中 14 个退出 0；安装前 `pm path` 的预期负结果为退出 1 且输出为空。安装及启动成功，pull 回来的 `/data/app/.../base.apk` 与构建 APK 完整 SHA256 相同。结果从该 PID 的真实 `ReactNativeJS` 日志标记解析，未清除其他应用日志。

`actual-native-result.json` 与运行报告嵌入内容相同。HermesInternal=true，Build=Release，Bytecode Version=98，OSS Release Version=250829098.0.9，Object.hasOwn/Proxy/Symbol/BigInt 实际可用。327 案例均通过；38 个实际 host feature 案例通过，另外 5 项 not_supported：native Buffer、SharedArrayBuffer、resizable、detached、cross-realm。它们不计入通过案例。捕获 TypedArray.set 的实际原型替换/恢复探针通过；所有 caller getter 探针不触发。

`diagnostic-screen.png` 为同一运行 PID/serial 下实际截图，已查看，页面计数与日志报告一致。模拟器窗口及诊断页面按用户请求保留，设备应用进程可能继续运行；本批不自动关闭用户正在看的窗口。

## 失败与修订保留

所有失败记录保留，不用后续通过覆盖首次事实。

1. A `build.json`：前六项格式/类型/准备/autolink 退出 0，Gradle 退出 1；绝对目录 require 忽略 Metro 包 exports。保留原始流和生成器完整修前 snapshot，改标准 package specifier。
2. 静态 reviewer 指出 TypedArray.set 在共享原型继承；runner 修正适用性检测及 finally 恢复完整 descriptor/继承拓扑。保存与 A 源绑定相符的修前 snapshot、owner 修后 snapshot，再正式格式化；共享 codec 不修改。
3. B `revised-build.json`：格式/类型/准备/autolink 退出 0，Gradle 1；Gradle/Metro 根目录不同导致入口错误解析到 `F:\tests`。
4. C `final-build.json`：根改 workspace 后 CLI 因该 package 未直接声明 RN 而没有 bundle command，Gradle 1。保留第二/第三修前源码 snapshot。最终 D 将 Gradle/CLI/Metro 根统一至独立 overlay，workspace 仅提供 watch/resolver/显式输入，不改生产依赖；排除 `.build/**` 缓存输入。
5. `artifact-inspection.json` 首次失败是审计 helper 假定旧库名 `libhermes.so`；本版实际为 `libhermesvm.so`。修 helper 后 archive 通过。`revised-artifact-inspection.json` 失败是强求 composed JSON mapping；修为实际 packager/编译/组合关系并验证精确组合，无 APK 重建。
6. completed inspection helper 曾发生局部 `c` 重复声明的 SyntaxError，修复 shell 文本又发生 PowerShell ParserError；完整语法前 snapshot 保留，均在任何检查执行前失败，修正 lexical scope 后完成。它们不是 APK 或 codec 的运行失败。
7. 可见窗口 helper 首次保护拒绝，是实际 qemu 程序名为 `qemu-system-x86_64-headless.exe`；只读核实实际命令行后修正，首次未停止进程。保留原 helper snapshot，随后确认自有目标才 console stop/start。
8. `native-run.json` 首次把未安装包的 `pm path` 退出 1 当失败，尚未安装。保存原 helper snapshot，修负查询预期后才执行安装；最终 15 命令按各自预期通过。AVD console 的 CRCRLF 名称解析、结果文件 basename 的只读误查也已纠正，不修改设备或覆盖旧报告。

## 审查、交接与未完成

源码作者只独立审查另一作者的材料：`cross-review.json/md` 覆盖 runner/index/验收规范；`generator-review.json/md` 覆盖生成器与三 helper，保存完整审查源 snapshot。生成器并发修订时的绑定 guard 拒绝保留，未写入错误版本的源 snapshot。`engineering-review.json/md` 独立核对最终源码、所有实际 raw/编译/包/映射/设备/PID/结果及失败阶段关联；不重新执行功能套件。AI 工程审查不是具名专业批准。

登记四个新 F8 draft，候选 0.25.0 / 201 条，旧 197 条的版本/状态/LF 摘要保持。完整 F1–F8 仍 41 个 pending、ready=false，M0.04 in_progress / not_release_ready。此诊断没有补齐账户签名、安全存储、可信模拟、真实账本/nonce/费用/关闭、管理登录、Agent 或资金执行；Android ARM/产品集成与 iOS 另待验收。

收尾源/产物/原始流/修订阶段/旧条目保护/审查及格式、source、freeze 拒绝、handoff sync/check 见 `final-closing.json`。M0 里程碑未完成，本批不创建完成 commit/tag；每个实际完成里程碑的版本管理要求继续适用。下批接真实资金签名/envelope、可信状态及模拟/显示绑定和账户原子执行的集中前置，不重复本版已通过案例。
