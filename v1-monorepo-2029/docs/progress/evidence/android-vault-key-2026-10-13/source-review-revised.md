# Android 包装钥匙公开入口修订独立审查

有界修订源码范围 passed，专业批准 false；原 [源码审查](source-review.json)保留。五份来源中仅公开测试 Java 改变，其余四份完全相同。去掉本次 Looper、bootstrap 观察及诊断修订后，与原源码逐字节一致；guard、钥匙策略和 Cipher 条件未改。详见 [JSON](source-review-revised.json)。

首编译因 Java8 options 过时警告与 Werror 失败，5命令/10原流保留；续接仅排除 options 警告，真实编译/D8通过后，首设备运行退出1：只通过 null Context 检查，随后 bootstrap 为 UNEXPECTED_EXCEPTION，未到 Keyguard 或 Keystore。原记录没有异常类型或消息，因此不能把 Looper 认作已证明故障原因。11命令/22原流、21原 class（8个未变 adapter）及原 DEX 保留。

SDK36 源码显示 systemMain 构造 ActivityThread，默认 Handler 需要当前线程 Looper。本次测试入口显式准备自己的线程/main Looper，记录真实前后状态和阶段，未启动 loop、产品 UI 或认证。仅 bootstrap 未完成时输出最多4层异常类型和每层8个 class/method；没有异常消息、用户材料或权限升级。

本修订尚未运行编译或设备；真实 APP、密钥创建/KeyInfo、逐次认证、AEAD 与资金权限仍未验证。我没有重跑任何编译、设备或旧套件。
