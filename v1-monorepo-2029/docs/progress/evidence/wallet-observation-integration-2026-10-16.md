# Android 设置的只读本地钱包状态接线

2026-10-16，MANAGER-WALLET-010。独立钱包增加“本地钱包状态”设置入口，RN页只挂载现有原生Panel及返回按钮。新library/空manifest/ReactPackage/ViewManager从框架currentActivity取得Context，仅注册只读View，没有NativeModule、React方法或JS路径、walletID、secret、授权参数/观察结果事件。snapshot不进入AI或记忆；Android缺组件/其他平台显示简短真实不支持。admin/iOS未接。

包装沿用原Panel的手动刷新/详情、后台/失焦与终态语义，RN控制外框尺寸，本地requestLayout重测；onDrop/detach在UI线程幂等close，不用JS计时/取消绕过Request，也不声称中断已开始IO。原CustodyObservation/Panel/Summary/Request、C/JNI/host/owner/keys及原custody manifest保持；创建/导入/备份/认证/签名/发布入口均不接。

实际ADB开场结果为11785d69 offline，已保存原观测。没有重新打APK、安装、截图、访问手机配置/数据或设置PIN。既存APK的时间保持开场观测，仅记录其旧文件身份，不当新功能验证。

适用缓存检查通过：RN类型检查、变更lint、Metro和Hermes编译；离线Gradle新库Java、钱包Kotlin、正常JNI合并。首次PowerShell未引用-D参数被拆为Gradle task而失败，原日志保留；只修正参数数组后编译通过，26任务执行、65沿用缓存。没有assemble/APK/test任务。声明实际为9个必要Java源加1个生成BuildConfig，29class，不含ProtectedCustodyActivity/NativeHost/Owner/SecretBuffer/公开test。主app字节码含只读package。

NDK只构建原superfast_custody_observation及正常依赖；源目录为root相对既有锁定缓存或显式Gradle属性，原provider tree检查保留，无下载/本机F或D硬编码/陈旧so兜底。双ABI合并各只有正常observer.so，唯一JNI为nativeObserve；正常构建图/符号无test seam、host-owner JNI或公开GCM。旧公开vectors仅满足原CMake配置声明，不在正常目标构建图/产品库中。库manifest没有组件/权限，app合并manifest没有custody Activity。

这些是编译、接线和产物范围证据。实际Fabric互操作/挂载尺寸、真机页面刷新/详情/退出/前后台、Context/alias/磁盘读取、Handler/AppUID/JNI及资源失败、独立与专业审查仍未验证。原观察会同步既有guard，不承诺绝对零写syscall。未重跑原16/232、27过滤、23/279/8kill、race或原015；未安装工具/操作凭据或Windows产品。F001、全局重启fencing、完整冻结、可信账户/模拟、逐笔签名、节点真实回执和资金闭环仍未完成。

candidate0.67.0/548项draft，5个明确修订+6新项，537旧对象保持；软件0.0.1，无完成里程碑/提交/tag/push。022/023只读旧版源码比较保持有限范围，旧needs_changes记录未覆盖。原015平台拦截不重试。原像、源/依赖/产物hash、完整编译日志、metadata、closure和handoff见同名目录。

登记检查通过、ready仍false；handoff:sync/check通过，839源，摘要506ae230abf89ef6ac1dd5b33b7248357bbe7a62948bc75ae79aa22b7ea874d6。完整登记输出和交接返回见freeze-check.raw.txt/closing-handoff.json。
