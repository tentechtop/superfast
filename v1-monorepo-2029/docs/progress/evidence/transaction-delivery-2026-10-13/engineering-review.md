# 已签交易提交与接续工程证据独立审查

本批有界 Node 编排、真实计时器和宿主文件关闭/重开范围 passed，专业批准 false。五主来源、两只读 codec、两个新消费文件及默认编译产物绑定稳定，原源码审查/类型失败/源快照保留。只读核对15实际命令与30份原始流，不重跑任何候选、套件或设备。详见 [JSON](engineering-review.json)。

66项主消费套件只运行一次（21顶层/45子项），独立 timeout-only 只运行一次1项；两实际退出0、合计67通过/0失败。独立 timer 观测15004ms、send signal aborted，状态仍 broadcast_unknown/attempt1；迟到 accepted 后两次 event-loop turn 写入数2→2，新的控制器只查原txID且不send。没有把 ACK 或 not_found 升为最终结果。

实际文件案例只做公开宿主文件写入/fsync(file)/rename/关闭重开；没有目录同步、跨进程锁、kill 或断电，不能宣称原生耐久 journal。并发案例有同revision lookup barrier与memoryCAS，不能宣称生产跨进程CAS或端点 fencing。签名、网络和最终性适配器都是明示 scripted ports；真实设备签名、网络RPC、最终证明/链回执与资金未验证。

两个consumer可用环境变量替换require模块，命令记录没有单独保存当时变量值或实际require.resolve路径：当前默认产物和来源被准确pin，但不把它写成强制运行加载证明。这个证据范围限制不是已证明的产品缺陷。

16+停止预留背压、调用时副本、CAS失败停止、post-CAS网络核对、取消、同字节三次上限和每次终态恢复再验已被当前有界消费覆盖。其余RPC阶段的timeout、原生任务/生命周期、真正耐久与信任适配、完整多笔任务、专业/完整冻结、完整钱包和区块链仍未验收。
