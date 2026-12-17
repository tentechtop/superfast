# Java 子进程已知选项过滤修订

2026-10-16，MANAGER-WALLET-FIX-017。仅修改check.cjs的child env过滤，加入JDK_JAVAC_OPTIONS；Windows按环境名忽略大小写匹配五个已知选项，POSIX保持精确匹配。过滤外代码、process.env、用户持久环境、package、workflow、编译源列表和运行main均保持。原像及diff独存，旧009 needs_changes工程记录保留，不回溯声称旧运行受影响。

五个键为CLASSPATH、JAVA_TOOL_OPTIONS、_JAVA_OPTIONS、JDK_JAVA_OPTIONS、JDK_JAVAC_OPTIONS。这只是已知JDK选项过滤，不代表所有继承环境都完成安全隔离。

验证仅针对新边界：27项纯断言直接取本修订实际过滤片段，检查Windows键名变体删除、POSIX精确匹配及输入不变。新runner子环境设置公开的无效javac选项及Windows混合键名一次；真实JDK21/API36下四JVM命令exit0，当前8源干净编译25class，原公开main16组232通过。原16/232只是复用，不加成业务或独立安全信用。没有运行旧runner作对照、缺JDK负例或旧原生/kill/race/015。

原始退出码、stderr、源/SDK/class hash与过滤键名保留，真实环境值未记录。没有伪造JDK/SDK或改写绑定；Linux/远程CI保持未运行，不安装工具或触发远程。FIX016三组件/test与旧class/raw/execution完全保持；实际Android、Handler、Activity、JNI/AppUID、OOM、专业和F001均未提升。原015据管理者平台拦截未重试。

candidate0.66.3/542项draft，仅一项源patch，541其他对象/内容保持；软件0.0.1，无完成里程碑/提交/tag。用户配置和数据保留，真实写入口/资金/完整冻结继续未完成。机器证据见同名目录的scope/preimage、verification、invocation、原raw、closure与handoff。

登记检查通过、ready仍false；handoff:sync/check通过，833源，摘要1fffd8292f2faa9f81e616530afcfedf01ce6c457d84335012adc4f8f1d7493b。收尾可变节点top用022准确previous副本匹配021原hash，原guard拒绝保留在工具历史/association说明中，不刷新旧证据。完整登记输出及交接返回见freeze-check.raw.txt/closing-handoff.json。
