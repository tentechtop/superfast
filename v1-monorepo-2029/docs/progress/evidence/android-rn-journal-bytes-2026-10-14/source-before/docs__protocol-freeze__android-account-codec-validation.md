# Android Hermes 账户编码器隔离验收

版本 0.1.0，draft，F8 / M0.04，2026-10-12。此验收只运行已登记 unsigned account codec 的公开静态事实和原生 host 探针。独立诊断包不读取两端账户/数据、不连接节点、不签名、不提交，不能据此宣布钱包资金功能或完整协议通过。

`tests/native/wallet-account-codec/runner.ts` 先记录真实 HermesInternal/runtime properties，再在 try 内惰性加载旧共享 codec。导入失败须记录真实失败，不先补 polyfill。完整核对旧 4 statements + 87 字节 cases、新 160 JSON host cases、1204 个 proper prefix、完整字段/整数精度/错误顺序、复制及实际 JS host。所有计数来自执行；不支持的 Buffer/SAB/resizable/detach/cross-realm 等分别 not_supported，不计作通过。

`index.js` 是仅测试入口：注册 SuperfastWallet 以匹配模板 Activity，页面及日志明确“编码器诊断，非钱包/资金功能”。报告只包含测试计数、引擎特性和脱敏失败标签，不打印钱包、私钥、API 配置或交易数据。

`scripts/prepare-account-codec-diagnostic.mjs` 仅在全新 `.build/native-codec-diagnostic/<id>` 生成 overlay，固定白名单读取既有 Android 模板，使用已知公有 debug key。独立 AppId `com.superfastwallet.codecdiagnostic`，不覆盖 wallet/admin preview；namespace 保留模板以复用类，副本 MainApplication 关闭 dev support，Manifest 无 INTERNET、不备份、不允许 cleartext。Gradle 跟踪 harness、共用源码与两份固定资料；已有 SDK/JDK/NDK/Hermes/依赖离线复用，不恢复 Windows 交付或安装工具链。

原生 passed 必须具备：静态格式/类型与工程审查、实际 Android 构建和独立包/ABI/签名/权限/完整 HBC 确认、源码及 Metro source map/APK/bundle 摘要、指定授权模拟器或设备安装/运行、真实 Hermes 结果与 app PID/serial/时间/日志关联。原设备业务和 iOS 另外验收；编译器输出或生成模板不能替代执行。

ADB unauthorized、无设备或没有结果时，安装/执行明确 not_run/blocked，保留实际命令与原始输出；不能修改信任 key、接管其他设备或在未授权设备执行命令来绕过。已授权构建与资料准备可独立完成；用户操作是后续设备运行的最后前置。完整 F1–F8、资金签名/账本/安全存储与专业门槛不降低。
