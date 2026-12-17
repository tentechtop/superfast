# Linux race 消费者选择

MANAGER-NODE-012，源码只读。六个现有具名测试，三份 Linux/amd64 CGO=1、`-race` 测试 ELF；每个具名测试运行一次。没有新增业务测试、改动 candidate 或扩大到 kill/拒绝/密码套件。

| 消费者 | 源码位置 | 实际并发范围 |
| --- | --- | --- |
| TestConcurrentUseAndClose | native/node-storage/store_test.go:64 | 8 个 goroutine 每个尝试 20 次 Apply/Get，主 goroutine 关闭 store；接受 ErrClosed，检查重复 Close。调度不保证每次操作在 Close 前执行，不能宣称覆盖所有重叠窗口。 |
| TestSessionCopiesShareConcurrentCloseAndSnapshots | native/node-runtime/internal/boot/session_linux_test.go:317 | 20 个 goroutine 对共享 core 的 Session 副本读取快照，另一个 goroutine Close；检查无撕裂快照、原 handle 共用关闭、真实 clean restart。 |
| TestTerminalFaultConcurrentCopiesAndRepeatedRelease | native/node-runtime/internal/boot/fault_latch_linux_test.go:315 | 16 个并发 HaltKnownHistory，只允许一次底层故障写；随后 16 个并发 Close/Abort，检查原故障错误和不重写持久 marker。底层写错误为现有注入，目录/Pebble/marker 路径仍实际执行。 |
| TestEnrollmentResumeOnlySealedImageAndOwnedCAS | native/node-runtime/internal/boot/enrollment_linux_test.go:77 | 持有 enrollment 期间 16 个并发 Begin 必须 BUSY；随后串行 seal/resume/无效 point/一次 Commit/重复拒绝，含真实文件和 Pebble。后半不称为并发 Commit 竞争。 |
| TestSignedSameNonceCompetitionAndSharedClose | tests/protocol/account-signed-journal-candidate/composition_linux_test.go:501 | 两个共享 Store wrapper、channel 同时放行不同候选的相同永久 nonce，要求只一笔成功，核对完整固定回执/状态/文件；之后串行关闭及历史回执稳定检查。 |
| TestSignedGuardFailurePoisonsCopiesWithoutASecondWrite | tests/protocol/account-signed-journal-candidate/composition_linux_test.go:572 | 串行 chmod 破坏守卫、失败、恢复权限、两个 wrapper 均保持 POISONED，旧回执不变。作为 instrumented guard-poison 控制检查，**不是新增并发覆盖**。 |

`-race` 是此前未运行的不同检查，不把普通同版成功改名为 race 成功。动态结果仅适用于实际执行到的代码、平台和调度；Go 检测器不证明 C 库内部、未运行路径或整条链没有数据竞争，也不替代专业/协议/资金前置。
