# 原生只读钱包观察面板

2026-10-16，MANAGER-WALLET-008。新增CustodyObservationSummary、CustodyObservationPanel和CustodyObservationRequest。Panel在单任务worker中实际构造现有Context验证观察器并调用observe，读取Snapshot后按epoch交付。既有观察器、C/JNI、host/owner、密钥和认证实现保持；没有注册RN、Activity、manifest或产品入口，也未在手机上线。

界面采用黑底荧光绿，只显示简短状态/错误、刷新和可展开详情。Summary解释现有232字节外框的code、责任/密文状态、key存在/未归属数量、guard/pending及needsObservation；177内部副本不读取或解码。严格已知无本地事实才显示“未发现本地创建记录”，错误/未知保留为错误/待核查；alias存在、CRC/密文匹配、DURABLE报告均不赋予认证、备份、创建完成、重试写或资金权限。所有authority flags仍false。

只手动读取，不自动初始/恢复刷新。重复刷新或旧worker未退出时不再排队；后台、失焦、不可见使epoch失效。旧结果标“上次观察”，返回后须手动刷新；迟到回调只释放单任务预约，不能覆盖结果。detach或close永久关闭该组件，executor.shutdown不打断已开始的本地IO。FD由原观察器本次调用关闭；组件没有co_claim/native指针，也不恢复写owner。组件需要Activity宿主以接收pause/stop/destroy；无可验证宿主时刷新禁用。

API36/JDK21仅编译三个新组件与一个新公开消费者，产生7个class；精确复用31个既有class，未重编/改变。新JDK消费者10组153检查通过，覆盖空/责任/未知/pending/未归属/错误外框、opaque复制、authority全false、重复刷新/后台迟到/关闭后交付。测试包只含合成公开外框，不调用Android/JNI、alias、认证或native fixture，不能代表实际磁盘读取、手机操作或生命周期时序通过。

018四源有界只读对照及019 keys局部源码审阅已有限关联；两份可变top metadata使用019保存的准确018前像，原hash不刷新。它们没有新运行验证，不关闭F001，不审本批新增组件。原007/013/FIX015结果分别保留原版本，未重跑旧23/279/8kill、旧认证/controller/native套件或Go race。

candidate0.66.0/540项draft，新增5项，535项旧对象/内容保持；软件0.0.1，无完成里程碑、提交或tag。真实Android/JNI/面板布局触摸/后台、资源故障、独立和专业审查未运行；创建/导入写入口、全局重启fencing、可信账户/模拟、逐笔签名、节点最终回执及资金闭环仍未完成。原015独立运行据管理者被平台以possible cybersecurity risk拦截，本批未重试或绕过。设备、配置、数据、凭据、PIN及Windows工具链未操作。

原像、源/依赖hash、编译/消费者raw、closure、handoff和所有权审计见同名目录。

收尾登记检查通过，ready仍false；handoff:sync/check通过，831源，摘要a0e5e6369a17e3e37edb7aae5f7d3d47dbcc0d8a4c72af97ebb9afef388f33a8。原始登记输出及交接返回见freeze-check.raw.txt/closing-handoff.json。
