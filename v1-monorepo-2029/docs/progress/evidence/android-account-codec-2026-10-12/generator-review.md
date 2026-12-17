# Android 编码器诊断生成器静态审查

审查者 `/root/native_codec_harness_owner` 独立审查生成器及根代理编写的 Gradle、APK 签名验证和 APK 内容检查 helper。本审查明确排除审查者编写的 runner，未执行功能套件、ADB 或构建。

结果：`passed`；未解决发现：`[]`；专业批准：`false`；实际原生执行：`not_run`。精确源码绑定及完整只读快照见 `generator-review.json`。

生成器只在独占的新 `.build/native-codec-diagnostic` 目录准备诊断工程，拒绝覆盖现存 ID；固定 application ID 为 `com.superfastwallet.codecdiagnostic`。既有产品工程及应用数据不作为修改目标。实际模板仅有 INTERNET 权限，诊断副本移除此权限、保留禁止备份并关闭明文流量和开发支持。Android 模板公开调试密钥有固定哈希，未读取钱包密钥或其他产品凭据。

生成器不执行编译或安装。构建 helper 限定诊断目录和 AppId，只构建 CodecDiagnostic/x86_64，使用已安装 SDK/JDK，Gradle 参数为 offline，生成配置禁用 SDK 与 Java 工具链下载。签名 helper 仅验证诊断 APK。最终 `react.root` 与 Metro `projectRoot` 同为独占 overlay，workspace watchFolders 和 resolver 显式保留，autolink 工作目录仍为 overlay；source 配置排除 `.build/**`，显式共用模块、harness、两个 JSON 及 lock 输入保持跟踪。

APK 内容检查只核对完整 HBC 字节、魔数和版本、ZIP 唯一条目、库目录及原始哈希，并明确记录 `nativeExecution=not_run`。这些记录不能证明 Hermes 已在设备执行；库目录检查也不等于 ELF 架构头解析。本静态审查不替代编译、安装、设备结果、钱包资金功能、完整协议冻结或专业审查。

前两次保存审查时源码 binding 变化，严格 guard 均在首个源码快照写入前拒绝保存；首次保护记录见 `generator-review-binding-guard.json`。最终 APK-inspect helper 按实际归档使用 `libhermesvm.so`，其原稿与首次检查失败由根代理保留。本审查绑定最终 `7a01439d7f4c1888209f5b94d3d802c51f4e4c8b871320fd86f4f32d28e4d7e3` 版本，不覆盖旧构建证据。
