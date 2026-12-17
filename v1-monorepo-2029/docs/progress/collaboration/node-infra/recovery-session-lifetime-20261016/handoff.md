# MANAGER-NODE-016 交接

状态：ready_for_review。仅新增恢复 Session 并发消费者，现有实现保持原样。Linux真实-race仅运行新选择器：1顶层＋2子用例通过；每组8次关闭前成功、1次跨拷贝隔离读取、8次关闭后ErrClosed零值；竞争阶段0成功／8已关闭，5个Close结果稳定。真实日志记录数2／3、文件字节、重开检查点和完整状态保持。

本批代码：`native/node-runtime/internal/recovery/session_concurrency_linux_test.go`。原61文件、旧35关联与公开fixture均核对不变；详见 [报告](report.md)、[变更](changes.json)、[验证](validation.json)、[运行](execution.json) 和 [源码/交付清单](source-manifest.json)。ELF、原始命令与日志、工具锁和图输入均关联保存。未改recovery.go；前像保留。

集成者唯一共享修改请求见 [CI请求](ci-request.md)：只扩展已有recovery选择器。根CI未修改，远程CI未运行。钱包／手机／凭据／全局文件未写；F001及专业审查未闭合。此有界生命周期证据不提升可信链、完整冻结或里程碑状态，不推进版本或标签。原012/014等已通过检查不重复。

共享 handoff:check 的 exit1 原因是交接快照记录的源码已变化，列表包含本批新测试及钱包／冻结候选文件。完整原始列表见本批 final-handoff-check.stdout.raw；本批只读记录，不认领列表中的其他文件，不执行 sync。由集成者核对并更新全局快照。
