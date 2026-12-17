# MANAGER-NODE-025：管理端只读状态入口

结论：接受固定输入的有限源码比对，未发现明确新增问题。覆盖管理端 4 个集成 delta 和既有静态证据；共享观察桥接复用 024 的有界结论，实际 Android/Fabric/Modal、生命周期及跨 UID 验证仍未完成。

固定 candidate0.68.0，closure raw SHA-256 为 665b7774c4eaa55f4c8e954ba0aaf625855c35c0579afda44727245c11e39999；App 为 d3a23c364033f317c59a4423f0190bbe1d5d5f8637b81b2d8901fa96cacd118e。锁定 4 新源快照、4 原像、29 项本批直接/有界关联记录；另记必要接口/声明和编译来源辅助资料。没有重哈希旧 010 全部 class/JNI、829 源或 node62。

App 第 24 行仍默认 node；Studio 主布局与原样式保持。第 94–103 行仅在 Android 钱包区域加入紧凑入口，第 99 行 disabled 配合第 30–59 行 workspaceActive、workspace 和即时 AppState.currentState 打开守卫。第 135–146 行的全屏 Modal 位于 AppFrame 滚动布局之外，独立 SafeAreaProvider 提供 flex 外框。系统返回与共享页内返回均关闭并卸载；background、changeWorkspace 同样关闭，重入创建新实例，观察页没有通过 display:none 留存。

第 39–47 行的 blur 只门控背后查询，Modal 本身造成的 Activity blur 不进入关闭条件。第 104、122 行把 active 分别传给 WalletHome/AI 与节点查询；必要依赖的失效、取消及订阅清理接口与此相符。新 App 只控制显示/返回，没有新增观察 snapshot、钱包路径/标识、凭据、权限、业务命令或事件到 JS/Agent/记忆的通路。原 Panel 的手动刷新、生命周期终态和未中断既有 IO 的边界继续适用，原 guard 同步可能包含已有同步操作，不承诺绝对零磁盘写。

Android 三处登记仅增加同一个 observation 子工程、依赖和 CustodyObservationPackage。合并清单只有原 MainActivity、startup/profileinstaller 组件，没有新增认证、创建或写组件，也没有 sharedUserId。原观察器接收当前 admin Activity，从本应用 UID/数据 Context 派生目录；没有新接口读取独立钱包数据。这是源码隔离设计，实际跨 UID 行为没有运行验证。共享 native/钱包/AI 的既有语义按 024 与相关接口复用，没有复制观察算法或复核旧密码学/资金流程。

两轮 RN 命令均记录 TS/lint/Metro/Hermes exit0，初轮与仅 entry-guard 变化后的受影响复查均保留。最终 source map 的唯一 admin App 项 index499，与固定 App 逐字符一致（6746 UTF8 字节）；初轮 map 对应保留的 guard 前 App（6467 字节、e5a0a6…3a98）。Gradle 为 85 tasks/28 executed/57 up-to-date，覆盖 Kotlin、manifest 和 guard 前的内部 JS bundle；最终 JS 另行绑定，不能当作最终 APK。原 Java 编译任务本轮有执行记录且 raw 已列出；29 class 的内容身份沿用作者及 024 记录，任务执行不算旧算法测试。本批未重哈希旧 class。双 ABI 正常 JNI 缓存沿用 010，011 没有 CMake/JNI 构建或新 admin app JNI merge 证据。

metadata 初收集失败以事后文字说明保留，未冒称独立原始 raw；旧正则前像确会匹配 packagePreviewResources，修正版限定完整任务边界。close 初次捕获自身空重定向日志的 closure/handoff 原像保留；写入完成后仅修正 raw 绑定并增加关联说明。上述属于证据收集修正，没有据此重跑业务或抹去失败。

两项只读协作审查均未发现明确新问题。本批仅读文件、哈希与书面核对，没有运行程序、JS/JNI、测试、编译、权限/认证替身、设备、ADB 或网络；没有新 APK/安装或访问数据配置。专业验证、iOS/Windows、原 015/F001、认证/写入/资金及完整冻结不提升，原 020/021 needs_changes 历史保持。只写本目录与 node-infra/status.json、handoff.md；源码、全局、根配置、版本、提交、标签和其他 dirty 未写。
