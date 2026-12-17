# F7 同步追加日志独立工程审查

2026-10-12，审查者 `/root/durable_review`。结果：`passed_with_scope_limits`。仅独立 Agent 工程审查，具名专业安全审查未完成。

审查先读根 AGENTS、AI_HANDOFF、统一规则 §12、Recovery R01–R16、存储 ADR 和 sol 迁移清单，再核对本批新代码、固定字节、真实文件/子进程测试与候选规范。先提出问题并在正式运行前核对修订；最终只读取证据和当前字节，不重复运行新旧测试，不修改 registry、旧 artifact 或产品入口。

## 结论与要求对应

- **D01**：Every Open validates the complete image then syncs file and directory before returning. log.go openWithPlatform；TestEveryOpenRequiresFileAndDirectorySync (four injected failure cases), valid fixed files and actual header SIGKILL. 结果：passed_with_declared_scope。
- **D02**：A complete write and successful Sync precede any opaque Append receipt; failed I/O poisons the shared state. log.go Append/writeFullAt/logState；Short-write, partial-write, zero-progress, stat/Sync failures; unknown completion and value-copy handles. 结果：passed_with_declared_scope。
- **D03**：Exclusive same-fd inode flock, safe descriptor traversal, strict file owner/mode/link/type checks. platform_linux.go；Actual two-process contention/SIGKILL release; path/symlink/hardlink/mode/FIFO/type and inode/size changes. Different-UID negative path remains not_run. 结果：passed_with_declared_scope。
- **D04**：Bounded canonical replay rejects unknown header/version, damaged sequence/hash/length and incomplete/tail bytes without repair. log.go replay；Independent 26-case corpus, exact 477-byte disk output, 477 short file prefixes; Python 478 prefixes include the full image. 结果：passed_with_declared_scope。
- **D05**：Memory copies and handle copies cannot bypass the single lifecycle/serialization boundary. Record/Receipt copy accessors, private shared logState；Mutated inputs/results, zero receipt, two copied handles sharing 16 concurrent operations and post-close rejection. 结果：passed_with_declared_scope。
- **D06**：Full rollback, clones, known unsafe history and unsupported platforms must not be promoted to signer safety. Linux&&!android / unsupported tags and README/candidate scope；Concurrent cross-directory clone and complete-prefix rollback accepted as expected limitation; HALTED/freshness/fencing remain unimplemented. 结果：scope_explicit_not_full_recovery_approval。

## 正式运行前已处理的审查观察

- **R01**（independent reviewer during intermediate source read）：An early existing-file Open did not establish its own file/directory sync boundary. Final openWithPlatform always performs validated replay then File.Sync -> directory.Sync -> guard, including prior unacknowledged creations; four failure cases added before formal runtime.
- **R02**（independent reviewer）：A linux build tag also includes Android under Go build constraints. Final platform and both Linux test files explicitly require linux && !android, while fallback includes android.
- **R03**（independent reviewer/test owner alignment）：Initial Python body-length overflow case classification differed from Go resource-limit classification. Independent fixed corpus and Python parser now require limits for the oversized lengths; exact Go errors.Is matching passed.
- **R04**（implementation owner self-review, independently rechecked）：A value copy of a public Log containing its own mutex could share one file while creating independent locks/state. Public handles point to one private logState; copied-handle concurrency, closed and zero-state cases passed.
- **R05**（independent reviewer coverage check）：Initial tests did not yet provide behavioral evidence for safe-path/link/mode/type/inode checks. Final actual Linux filesystem tests cover the relevant rejection and unchanged bytes/metadata; different-UID behavior remains not_run.

上述为设计/中间源码与材料修订，不虚构为已经发生的产品运行失败。最终源码未发现未关闭的可行动问题。

## 原始事实与来源关联

- 正式新路径有 8 个实际命令 exit 0、16 份原始 stdout/stderr 与 10 个当前 LF source 绑定，全部重新计算并匹配。Linux amd64/CGO 0 目标明确；实际 WSL 执行命令指向当前 SHA 匹配的 ELF64/LE/x86_64 二进制。
- raw runtime 为 18 顶层/80 PASS 名称，其中 1 个 child helper 在普通运行时 no-op，实际功能顶层为 17；没有 FAIL/SKIP。ext4 类型值 0xef53，测试日志均使用 Linux /tmp，仓库 /mnt/f 仅保存源码/二进制。
- raw 显示 header child PID 22、append child PID 30、holder PID 35：前两者在返回操作且独立读到 ACK 后 SIGKILL，再精确重开；同 inode 第二进程被锁拒绝，holder SIGKILL 后重新打开成功。这些没有覆盖同步前全部切点或断电。
- 独立 Python 为 26 cases/478 prefixes（含完整 477 字节）；Go 检查 477 个短文件前缀。两个 Python source SHA 与 4 个有独立文件的 stdlib provider SHA 匹配；_json/_struct 为无独立路径的内置模块，不伪造文件摘要。
- WSL stderr 原始 132 字节保留，UTF-16LE 解码为 localhost 代理未镜像到 NAT 模式的提示；退出码为 0，不能将其记作空 stderr，也没有据此改变文件/进程测试结果。
- 3 个实际 PowerShell 下载 primary raw 文件及 3 个公开 sol KV/adapter/license 文件摘要匹配。早先 Node fetch 与 ignored helper 顶层 await 失败被单独保留；没有把失败下载宣称通过。sol 仅作为窄接口/复制/同步问题参考，没有导入旧网络、密钥、业务或 Pebble 依赖。

[固定 Go1.24.6 File.Sync 源码](https://raw.githubusercontent.com/golang/go/go1.24.6/src/os/file_posix.go)将同步交给文件描述符 Fsync；[历史 Linux fsync 文档](https://raw.githubusercontent.com/mkerrisk/man-pages/master/man2/fsync.2)区分文件与目录项同步；[flock 文档](https://raw.githubusercontent.com/mkerrisk/man-pages/master/man2/flock.2)说明 open file description 和 advisory 范围。原始版权保留；这些 API 来源不能代替全部硬件/宿主验收。

## 保留未完成项

- Only the new bounded append-only Linux candidate was reviewed; no production KV, ledger transaction or signer was accepted.
- Process SIGKILL evidence covers returned header and three-append ACK plus lock-holder death, not power loss or all pre-sync/pre-ACK cut points.
- I/O wrappers exercise ordering and error propagation; actual disk-full, media errors and failed kernel fsync are not run.
- Different-UID negative checks, race detection, Android/iOS/native lifecycle and remote CI are not run.
- Complete valid prefix rollback and cross-directory clone are observed expected limitations, not security passes.
- Same-UID malicious mutation, pinned-directory ancestry trust, cross-device key fencing, persisted HALTED and an external freshness anchor remain host requirements.
- Opaque payloads and local receipts cannot establish full context/keyID safety records, authentic history, Safe1/lock/EXIT/outbox, account or funds authorization.
- Complete F1-F8 freeze and named professional storage/cryptography/consensus approval remain incomplete; Windows cancellation remains in force.

详细 SHA、16 份 raw 关联、源绑定、二进制与 scope 在同目录 engineering-review.json。局部分项通过不提升 M0.04、完整 Recovery、共识、钱包资金或发行状态。
