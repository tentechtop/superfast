# F7 safetylog 独立工程审查

审查者：`/root/safety_vectors_review`。结果：`passed_with_scope_limits`。这是另一作者的工程核对，不是具名专业安全批准。未重跑 Go 或既有同源测试。

需求首先对照根 AGENTS §7.1、Recovery R01–R16、既有 contextwire/durablelog；在 Go 正式运行之前以独立 Python 标准库构造固定字节、语义 transcript、完整 journal/header/frame/hash 和调用方 prefix。保留实际初生成命令、stdout/stderr、报告和完整初始源码副本，再审 Go 实现与另一作者的外部 Linux 文件/子进程测试。

本次核对 16 份当前 LF 源码、10 个实际命令的 20 份原始 stdout/stderr、两个 ELF64 小端 x86_64 二进制、Python 报告的两份源码与四份文件 provider（另两项为 built-in）。所有绑定匹配当前文件；正式 report 的 sourceStable=true。旧 122 注册产物的版本、状态、摘要和实际 LF 源码均保持。逐项关联见 [JSON](engineering-review.json)。

实际运行是 codec 7 顶层/7 PASS，safetylog 18 顶层/138 PASS，其中 1 项为父进程 helper；合计 25 顶层/145 PASS，24 项功能测试。三次独立 child 实际完成 Bind/Intent/Halt sequence=1/2/5 的 ACK 后由 SIGKILL 终止，再按固定字节重开；目录在 Linux rootfs 0xef53。Python 实际通过 36 codec、26 transcript、5 prefix 与 1610 短前缀检查，完整 journal 为 5 条记录、1641 字节。

| 要求 | 核对结论 |
| --- | --- |
| S01 Strict complete Bind/Intent/Halt bytes; all seven Context fields, full chainID/keyID, tagged union, exact lengths/domain/version/phase, budgets and copies. | Independent 11 positive vectors/36 codec cases/1610 short prefixes plus 7 Go codec tests and external exact field/encode checks. |
| S02 Persist exact unsigned preimage once per purpose/view in one fixed key/context; do not add a local PREPARE prerequisite to COMMIT. | Independent 26 semantic transcripts, exact/conflicting raw intent slot tests, standalone COMMIT and different-phase block syntax cases. |
| S03 Maintain maximum EXIT target, reject new P/C below it, retain full original bytes and do not mint new receipt for old same intent. | Equal/lower/maximum u64 floor, repeat after exit, whole illegal replay rejection, and fixed transcript checks. |
| S04 Apply local observations only after a successful associated sync receipt; current unknown result poisons shared handles. | Real Linux appends and exact receipt/frame hashes; completed underlying append followed by injected error, stale receipt, budget, concurrent copied handles. These are wrapper ordering probes, not failed kernel fsync. |
| S05 Explicit successfully persisted HALT is terminal after reopen, has no Reset, and input rejection does not automatically halt. | Owner terminal/reopen/input tests, strict HALT-last transcript, and child HALT ACK at sequence5 then SIGKILL/reopen/new-intent rejection. |
| S06 Observed prefix must match an existing sequence/digest before initialization; missing constrained files must not receive a new header. | Read-only existence preflight, missing-file/sequence0/header-only tests, independent five prefix cases, known missing last prefix refusal and unchanged bytes. |
| S07 No fresh/trusted-history, cross-device fencing, full Recovery, voting/finality/funds permission or native-platform approval from the component. | Nil/stale internally consistent prefix rollback accepted as explicit expected limitation; no signer/runtime integration; CI Ubuntu-only configuration remains not_run. |

运行前唯一行动项是带 prefix 的缺失文件会被底层 Open 创建 header；已在最终源中加只读存在性预检查，并以 no-file/header-only/no-Bind 测试验证。Lstat 并非原子或全局 key fencing，沿用可信稳定路径前提。完整已持久化 HALT 重开保留；不可信输入拒绝不自动停用。

观察 prefix 只检查包含关系，旧 prefix 不要求最新。实际测试明确显示 nil/stale prefix 接受内部一致旧前缀，包括丢失 HALT；这是 `expected_limitation`，不是防回滚通过。COMMIT 无本机 PREPARE、不同阶段块不同被语法接受，也不授权第二票、Safe1、锁或最终性。

当前没有未解决的本批 actionable finding；全部剩余门槛仍按 JSON scopeLimits 留为未完成：完整恢复/可信历史/单调新鲜性锚、全局签名 key fencing、I/O 失败时可靠持久故障事实、真正签名与 outbox、账本原子效果与发布、完整 F1–F8、专业审查、真实断电/磁盘满、race、Android/iOS 和钱包资金。CI 新 Python 路径与上传已静态核对，远程执行未运行。Windows 交付仍取消。
