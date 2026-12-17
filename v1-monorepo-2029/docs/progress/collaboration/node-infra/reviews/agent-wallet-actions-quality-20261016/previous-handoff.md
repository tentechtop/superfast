# 节点基础设施交接

MANAGER-NODE-026 已完成作者定向验证并待读取/独立源码审阅。交付：docs/progress/collaboration/node-infra/batches/recovery-parent-lifetime-20261016/。

父 boot 完成 Close/Abort/HALT/Report 后，子 recovery.Snapshot 返回空StateView/Status及父现有错误；新增检查不提前关闭子，原Close仍释放journal。生产只加五行（含两行注释），新公开Linux消费者一个。旧源02d04979…211f7a2→修后b06882bc…ebdee33；同一消费者16ab30ac…6c5a23。

旧源只运行新selector一次：8子例96次终止后调用均未拒绝，exit1首次失败/ELF/raw保留。修后Linux Go1.24.6/CGO1/Zig0.14.1 -race只跑新selector及受影响原copies/Close测试一次，exit0、14 PASS条目、96/96拒绝；日志真实锁释放/records2或3/checkpoint186字节及identity/fixed文件保持。原并发场景success/closed3/5、7/1；不是穷举父终止交错或IO中断证明。

父重叠读取可线性化在健康检查；Report只是公开synthetic cause API测试，非IO注入。Pebble物理WAL/SST/时间戳不在不变断言内，正常restart probe写在比较区间之后。Trust仍unverified_development_state，全production/finality/funds=false，无Submit/签名/RPC/新鲜性新增权能。

159仓库构建输入和48raw记录精确关联；运行时原62改1增1为63。boot/storage/shared、原并发源与fixture不变，旧历史身份不刷新，其他dirty保留。24外部命令包含预期旧失败、diff exit1及收尾全局check只报本批两个Go路径；未sync全局。cached工具和cache仅复制到本批私有Linux根，无下载或Windows安装/产品构建。

请读取report.md、validation.json、changes.json、contract-review.json、old/fixed-source-result.json、commands.json、execution-source-manifest.old/fixed.json、source-manifest.json。最小集成请求见ci-request.md：钱包侧独立Go源码审阅、根选择器加RecoveryParentLifetime$、由集成者统一登记这两源及全局视图。无父/shared接口变更请求。

未运行其他旧crypto/账户/23kill/六race、钱包015/F001/C/JNI/设备/网络；F001原状，专业/全链/F1-F8/P2P/资金/里程碑均不提升。仅写两个Go文件、本批docs/.build与本方status/handoff；全局/root/manifest/版本/提交/tag未写。原025及历史交付保留，无需跨对话回信。
