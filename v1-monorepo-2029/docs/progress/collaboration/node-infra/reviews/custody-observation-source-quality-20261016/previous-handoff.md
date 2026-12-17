# 节点交接：Recovery Session 生命周期

MANAGER-NODE-016 已交付，ready_for_review。新增一个真实恢复会话及其值拷贝并发 Snapshot／Close 消费者；Linux CGO1 -race 仅新选择器1顶层＋2子用例通过，未改实现。原61文件与旧35关联保留。两组真实记录数2／3，关闭后拒绝、跨拷贝读取隔离、原根重开及完整状态核对通过。本次竞争读取均在Close之后，覆盖范围见报告。

本批精确路径及产物见 [状态](status.json)；完整 [交接](recovery-session-lifetime-20261016/handoff.md)、[报告](recovery-session-lifetime-20261016/report.md)、[实际验证](recovery-session-lifetime-20261016/validation.json)。仅请求集成者 [扩展现有CI选择器](recovery-session-lifetime-20261016/ci-request.md)。不改全局文件，不版本／提交／标签。

钱包F001及原015平台中断保持；本批普通Go生命周期检查不是替代复测，Android／完整冻结／专业审查／可信链前置仍未完成。Windows交付取消保持，finalized／production／funds=false。

共享 handoff:check 的 exit1 原因是交接快照记录的源码已变化，列表包含本批新测试及钱包／冻结候选文件。完整原始列表见本批 final-handoff-check.stdout.raw；本批只读记录，不认领列表中的其他文件，不执行 sync。由集成者核对并更新全局快照。
