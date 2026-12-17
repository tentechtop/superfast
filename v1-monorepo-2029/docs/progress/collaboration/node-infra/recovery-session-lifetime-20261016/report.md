# Recovery Session 生命周期交付

MANAGER-NODE-016。本批只新增 `native/node-runtime/internal/recovery/session_concurrency_linux_test.go`，补上同一个真实恢复会话及其值拷贝在 Snapshot／Close 并发中的消费者证据。现有实现未暴露缺陷，`recovery.go` 与原 61 文件逐字节不变。

## 已执行及实际结果

复用公开 `recovery-v1.json`、facts／seed／bootOpen／recoverOpen 和真实 boot、enrollment、signedjournal。两组最后状态先正常登记、关闭并重开，再使用原 Session 加四个值拷贝进行测试。

|公开状态|关闭前完整读取|跨拷贝隔离读取|竞争成功／已关闭|关闭后零值拒绝|并发 Close|真实记录数／revision|
|---|---:|---:|---:|---:|---:|---:|
|signed-transfer-repeat-next-nonce|8|1|0／8|8|5|2／2|
|close-reopen-permanent-nonce-generation|8|1|0／8|8|5|3／3|

读成功时逐字段比对完整 StateView／Status；关闭后必须 ErrClosed 且两个输出为零。一个读者改动自己返回的 Accounts，另一 Session 拷贝仍读到完整期望。Close 返回稳定，所有别名重复 Close 后仍拒绝读取。Session 没有 RecordCount 字段：释放 Session 后通过现有 durablelog.Records 核对真实记录数，并核对完整日志字节未变；按 recovery → boot 顺序关闭后，同一个根 clean_restart、记忆检查点及恢复视图不变，未产生人工 HALT 或额外记录。

真实 Linux Go1.24.6、CGO_ENABLED=1、已有 Zig0.14.1 下 `go vet ./internal/recovery` 与新消费者 `-race` 通过。仅执行 `^TestRecoverySessionCopiesSnapshotAndClose$`，count=1、timeout=60s：1 顶层、2 子用例，0 失败／跳过／race 报告。24 条准备与运行命令全部 exit0；原始输出见 commands.json 与 new-lifecycle-race.stdout.raw。构建时编译的旧测试不等于执行，旧六项 race、kill／拒绝矩阵及钱包测试均未重跑。

本次竞争阶段全部由 Close 先完成，竞争成功数确为 0；关闭前的 8+1 次成功及关闭后的 8 次拒绝另由屏障保证。进入信号在调用前发出，不能证明每个 goroutine 都已排入 mutex 队列。本测试覆盖一次有界调度，不代表穷尽交错或断电恢复证明。

## 可追溯输入与产物

- 公开 fixture raw SHA256：`882edcf9f528ae347f06aa5df2e3745ab9e61715a12e8787a091740300325270`。
- 新测试 raw SHA256：`a9f9decbd1f451e52c13d806ea451ef33a5214ef65034826b92a1423b5c4195b`。
- 实际运行 ELF：`.build/collaboration/node-infra/recovery-session-lifetime-20261016/recovery-session.test`，25622696 bytes，raw SHA256 `91f3071526bd9adfbc7dc464c965873c0382e4f77f03f2a7d3583d31d6910eba`。
- execution-source-manifest.json 关联仓库／Windows staging／Linux staging 的全部 158 文件；其中 runtime 为原 61+新增 1。三个位置哈希一致。
- instrumented-inputs.json 保存本次 `go list -deps -test -race` 的 367 包记录、34 模块记录与 3433 选中文件哈希。该元数据不声称所有测试已执行。
- 复用012私有 Go／Zig及离线缓存；6个工具可执行文件与原锁一致。旧缓存复制到新私有目录后使用，下载／安装数0。新目录 `/tmp/superfast-recovery-session-20261016-ewKK37` 与 .build 产物保留；运行结束未遗留本批进程。
- 旧35保护基线仍为34未变＋1既有授权journal变更；本批35均未变，不刷新旧manifest。恢复实现前像留存且与现状相同。changes.json 保存精确关联。

## 接续与范围

仅请求集成者按 ci-request.md 把新名称加入现有 recovery-affected-tests 选择器，无需新增完整race job。本批根脚本未改、远程CI not_run。最终共享 handoff:status/check 只读结果与哈希观察另存，check exit=1；不运行 sync、不覆盖全局交接。

本批可供管理者接收测试与证据，不是完整里程碑。钱包 F001 及此前平台中断保持原状态，本批没有任何钱包复测；不替代 Android、具名专业审查、协议冻结、P2P／共识或可信链验收。状态仍为 unverified_development_state，finalized／production／funds=false。没有 Submit、签名或资金授权入口，也没有版本／提交／标签。

共享 handoff:check 的 exit1 原因是交接快照记录的源码已变化，列表包含本批新测试及钱包／冻结候选文件。完整原始列表见本批 final-handoff-check.stdout.raw；本批只读记录，不认领列表中的其他文件，不执行 sync。由集成者核对并更新全局快照。
