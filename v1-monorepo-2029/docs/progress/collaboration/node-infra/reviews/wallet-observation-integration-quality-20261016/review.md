# MANAGER-NODE-024：钱包只读观察入口

结论：接受本次固定输入的有限源码比对，未发现明确新增问题。结论覆盖独立钱包的本地状态显示桥接及已有静态编译证据，不代表 Fabric、真机读取、生命周期或专业安全验收通过。

固定 candidate 0.67.0 的 closure raw SHA-256 为 404990d7911c00302fff95c751171fe88ef3d2c1d6b277ddb197334ab4af2d9d。保留 11 份精确非执行源码快照、5 份原像；核对 82 项 closure 证据记录，另记 5 项辅助资料及 7 个必要依赖身份。未扩大到旧 Java/native 全闭包或 node62。

ViewManager 第 22–24 行从框架取得 currentActivity，第 62–75 行拒绝无效 Activity，否则将实际 Activity 传给原 Panel；原 Observer 继续派生应用目录并检查 UID。Package 只注册 ViewManager，NativeModule 列表为空。JS 页面第 53 行仅提供标准 View 的 style，没有新增钱包路径、钱包标识、凭据、授权布尔、业务命令、观察事件或 snapshot 回传/AI 记忆通路。AndroidVaultKeys 完整声明可编译不代表它的写方法被 JS 注册。

AgentWalletApp 新 delta 以 observationOpen 选择页面并停用 Agent active 标记；页面的返回按钮和 hardware-back 均退出路由。drop/detach 在主线程幂等关闭 Panel、清理重测回调；同一实例关闭后保持终态，路由退出卸载，重入创建新实例。原 Panel 仍只允许手动刷新；正常 pause/stop 使请求失效并把已有摘要标旧，恢复不自动读取，晚到 ticket 不能提交。destroy/detach/失败的终态和 worker 收尾沿用原实现，不宣称中止进行中的 IO。

外层尺寸由 RN 管理，wrapper 第 42–55、78–85 行把原生子布局请求合并到 UI 回调，按当前外框 EXACTLY 重测；关闭、未 attached 或零尺寸时跳过。本地 RN 存在条件启用的 legacy/Fabric interop、按名称创建 ViewManager 及 EXACTLY 测量路径。因此没有仅因缺 codegen 推定失败，也没有把声明或静态编译冒称实际 Fabric 交互验证。两名只读协作者分别核对桥接及编译图，均未发现确定的新源码问题。

新 Gradle 白名单为 9 显式 Java 加 1 AGP BuildConfig，实际 source 记录和 29 个 class 对应，排除 ProtectedCustodyActivity、owner、host 写入口。原正常目标实际位于 native/wallet-custody/observation/CMakeLists.txt；android/CMakeLists.txt 并不存在。新 wrapper 的 EXCLUDE_FROM_ALL 与显式 target 只构建正常 observer；双 ABI 各 27 条正常命令、21 条编译，没有 host JNI、测试消费者或测试 seam 宏/包装命令。缺源会失败，沿用 provider lock 校验，无陈旧 so fallback；新增工程源无本机绝对路径硬编码。工具/产物证据中的本地绝对路径属于正常来源信息。

已存双 ABI 符号各只有 nativeObserve 这一项 JNI 导出；空 library manifest 和 app 合并清单没有新增认证或写入组件。原观察仍可能同步已有 guard，不承诺绝对零磁盘写，也不因此打开创建/导入、认证、发布、签名或资金入口。

已有证据保留初轮 PowerShell 拆分 -D 参数失败；修正为参数数组后的离线 Gradle 为 26 executed/65 up-to-date，Java/app Kotlin、两个正常 JNI 合并、Metro/Hermes/lint 仅为静态检查。Hermes 警告保留，记录为 exit0。tsc 只有开头组合工具历史的通过声明，本固定证据没有独立 raw，本批未复跑。11785d69 的原一次 ADB 状态是 offline；没有新 APK 或安装，旧 3da163… APK 不算本批验证。

本批只读取文件、哈希并写审查交付；没有运行编译、测试、脚本、JNI、权限/认证替身、设备或网络。Android/Fabric/实际读取/生命周期、admin/iOS、专业验证、原 015/F001、资金及完整冻结仍未完成，旧 020/021 needs_changes 历史保持。源码、钱包/手机、全局、根配置、旧记录、版本、提交和标签均未写；Windows 产品交付仍取消。
