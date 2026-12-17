# 006 后继源码小修订 · 2026-10-16

MANAGER-WALLET-FIX-013，独立于已交007公共模块。只修改NativeVaultHost、NativeCustodyOwner、ProtectedCustodyActivity和custody_host_jni四个源；SecretBuffer、host/recovery C、006/007原产物与公共观察九源不改。旧006原始review/closure和007原始交付不被新diff冒充已审。

已写的源码修正：Q2消费字符/空格/U+ append失败，显示“输入过长/字符无效”，失败保留原输入和预算；Q1在共享creationGate内终检stop/close并完成结果/记录stop，异步逐个cancel不再充当最终成功判断，不把长IO放全局锁；Q3在本owner WRITING时区分HANDLE消费与真正过期，以开始前固定elapsedRealtime边界、原C期限和生命周期/锁屏检查继续约束，不复活owner；JNI先准确收集回调异常再清理受控副本，清理异常也不可转成成功。

仅静态/编译通过：API36 Java声明编译，API24 ARM64/x86_64 JNI分别链接旧006原生产archive。四个原closure archive及一个旧producer辅助secp archive/ABI分别保存hash。没有运行controller/JNI/UI或修改动态绑定，没有执行被拦截015程序或换环境/权限验证它，也没有重跑旧18/26/F0014组/23、恢复/Unicode或新00723组。新控制流/时间边界和异常实际运行均仍not_run。

首次两ABI CMake配置因反斜杠路径被解释成转义\w而失败，初始stdout/stderr/退出码保留；仅规范构建参数为正斜杠后配置/编译通过，不伪称首轮成功。Java仍有原兼容API deprecated提示。没有设备/配置/数据/凭据/PIN/APK/Windows工具链操作。

Q2的源码缺口已处理，Android实际提示仍未验；Q1/Q3为源码顺序修正候选，不写成动态复现/验证通过。共享finalization是成功/stop的逻辑线性化点，不承诺物理IO立即开始，也不抹掉更早已完成的磁盘事实。elapsedRealtime和C MONOTONIC不同源，前者不刷新、包括挂起，原C工作线程期限继续保持。006独立执行性复核据管理者因possible cybersecurity risk被平台拦截，原payload未提供，执行not_run；没有重试，F001继续open。专业/侧信道/Android系统认证/完整冻结和资金闭环仍未完成，产品入口保持关闭。

机器交付：同名目录preimages、scope、原diff、compile/metadata、closure/handoff及ownership-audit。candidate0.65.1/535draft，4明确修订+1新合同，530旧对象/LF保持；软件0.0.1，无完成里程碑/提交/tag/推送。007公共责任模块依旧未接真实入口；下一做允许范围内适当审阅，不能以此编译或007测试替代被拦截的独立运行。

后继CI附加0.65.2：按MANAGER-NOTICE-014有限续审node016原1主2子race，62current/158execution+staged/81delivery/1ELF核对。两份top metadata已移交017，使用其精确previous-status/handoff历史raw，不刷新旧hash。只给rootCI selector加exact新分支，0.1.6→0.1.7，语法/格式/plan --race通过，未重跑或执行remote。535总数不变、534其他对象/LF保持；前述四源候选仍原0.65.1静态证据，F001不关闭。
