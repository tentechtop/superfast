# 公共观察 JNI 失败路径修订

2026-10-16，MANAGER-WALLET-FIX-015。仅修订 `native/wallet-custody/observation/observation_jni.c` 的 `keys()`，保留原像和独立 diff。类查找、数组分配/填充、method lookup、调用和数组长度读取后立即检查失败或 pending exception，进入原清理出口；已有异常继续传给外层，不清除后包装成功。其他 JNI、C 责任状态机、Java 字段、认证和产品入口保持。

API24 ARM64、x86_64 的单个 JNI translation unit 常规编译及 ELF/符号静态核对通过，复用原007每ABI四个 closure 静态库和一个辅助 secp 库，原库不重建。没有新增或执行运行程序、测试、动态绑定；没有重跑23组/279主进程检查/8次SIGKILL、旧005/006/recovery或Go race，也未编译Java。原007结果仍只适用于原版本，新JNI运行、Android和独立/专业审阅均未运行。

017只读审阅的58源、98旧产物、62节点、12metadata、13交付原hash已关联。开场因节点共享status已前进018而停止；使用018目录保存的准确017 status/handoff前像匹配旧hash，未刷新旧证据。017指出的P3失败路径在本源修订处理，未将其当作运行故障复现。018的四源修订审阅不属于本批结论。

未来接线保留017限制：Java232外框严格，内部177仅opaque副本，不是独立decoder或认证；local trylock BUSY和current/CAS BUSY的停票副作用不同；观察会同步已有guard；取消后可能保留DURABLE记录和ACK_REVOKED，不能据outcome显示完成；destroy必须等worker全部join。

candidate0.65.3，535项draft，JNI entry0.1.1；534项原对象/内容保持。软件0.0.1，本批未完成里程碑，不提交或打完成标签。配置、数据及其他开发者改动保留；没有设备、认证、凭据或Windows工具链操作。F001、真实入口接线、可信账户/模拟、逐笔签名与真实回执仍未完成。

原015独立运行复核据管理者被平台以`possible cybersecurity risk`拦截，原始拒绝payload未提供；本批未重试或绕过。机器证据见同名目录的preimage、review-association、compile raw、closure、handoff和ownership-audit。

收尾材料检查通过但ready=false；handoff:sync/check通过，826源，摘要c4c616503ae7b3e7237100c5e18279880e2efdfa50cdf5e7d6c5448e43a7e829。命令返回及输出范围见closing-handoff.json；freeze工具返回被截短，如实保留为部分输出，不冒充完整raw。
