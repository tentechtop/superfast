# F1 Recovery 独立有限模型批次

日期：2026-10-12。批次：`F1-RECOVERY-20261012`。本批完成单 key、固定 H1 上的本地恢复模型、非空崩溃见证与错误探针；完整 F1 仍未运行，不能据此进入真实共识、签名器或账本实现。Windows 构建和打包继续取消，本批不操作手机或资金。

实际实现位于 [Recovery README](../../../../tests/models/consensus/recovery/README.md)。候选协议仍为 v0.1.1，[恢复契约](../../../protocol-freeze/recovery-contract.md) 为 draft 0.1。模型版本 0.1.0，工具为 Node.js v24.16.0 标准库 DFS/真实 enabled-edge 重放，不依赖业务节点或既有 SafetyCore 的守卫函数。

| 要求 | 实现 | 实际证据 |
| --- | --- | --- |
| 同一意图完整落盘与确认后才实际签名 | `BeginWrite` → `FlushCommit` → `ReceiveAck`，单 pending 串行；COMMIT 锁和意图、EXIT 和承诺原子写 | R03/R05/R06，签前未耐久变体 R03 |
| 未返回 ACK 的完整新映像也可恢复，已 ACK 承诺不可丢 | Crash 保留物理已 flush 映像，Restart 不读 checker 历史 | 24 种 crash cut × A/B；R04/R05/R06/R07/R08 |
| 实际签名历史不可撤销，重发保持原字节 | `signed`/`sent` 外部历史与 cache/durable outbox 分离；Resend 只用本地保存原消息 | 六类票完整签发与退出后原消息重发；丢缓存无 outbox 则退出后不能补旧签 |
| 签名产生时重核当前锁/退出/入口/最终状态 | `Sign` 当前守卫；旧意图不会因重启自动变成签名权限 | 后来锁、EXIT、独立 TC 入口、无需自身 PREPARE 的 COMMIT 见证 |
| 原子提交与一次应用，确认/恢复核对后再发布 | `finalIntent`；apply flush 同时保存 toy state/receipt/completion/applied，效果在 flush 发生，完成标记阻止再次 apply | R08/R09；先发布与重复 apply 变体；flush 未 ACK 后恢复一次发布 |
| 已知疑点停签，隐蔽回滚/clone 不假装可检测 | `ObserveHazard` 与未知假设破坏分开；全球历史不反馈本地 Enable | 两种已知信号恢复后仍 halt；4 种隐藏假设破坏实际触发独立断言 |

正式结果固定在 `final-*` 文件；开发报告和首次未加 final 的报告保留其当时输入摘要，未改写成新源码结果。每份正式报告含实际命令、Node 版本、7 个模型文件和 3 个规范文件的 LF SHA256；stdout 和 shell 捕获退出码分别保存。`run-summary.json` 汇总所有真实退出码；`source-hash-check.json` 记录最终 60 项当前摘要核对。

| 正式检查 | A / B 实际规模 | 结果 / 捕获退出码 |
| --- | --- | --- |
| [第一票 view0 窄图](final-narrow-explore.json)，crash1/send2 | 各 2,600 状态 / 3,651 边 / 深度 25 | 有界完整 `passed` / 0 |
| [全部本地阶段 view0 图](final-allphase-view0-explore.json)，crash1/send1 | 各 49,468 状态 / 67,548 边 / 深度 38 | 有界完整 `passed` / 0 |
| [view0/1 主图](final-main-explore.json)，crash1/send2，10 万状态预算 | 各 100,000 状态 / 118,731 边 / 深度 57 | `interrupted:state_budget` / 2 |
| [非空见证](final-witnesses.json)，crash 上限 2 | 每 world 34 条，其中 24 个明确 crash cut；共 68 条 | 存在性重放完成 / 0 |
| [错误变体](final-mutations.json) | 7 条真实匹配断言违例 | 期待反例全部抓到 / 0 |
| [假设破坏](final-assumptions.json) | 4 条，含应用 ACK 后及 flush 未 ACK 时回滚 | 期待外部违例全部抓到 / 0 |
| [回归输出](final-tests.stdout.txt) | 28 / 28 | 0 |
| [限定格式检查](final-format.stdout.txt) | 七模型文件 | 0 |

错误变体抓到的第一个断言分别为：签前未 durable `R03`；恢复清 journal `R04`；恢复清锁 `R05`；恢复清 EXIT `R06`；先发布后提交 `R08`；恢复重复 apply `R09`；outbox 前发送 `R07`。这些探针的 `passed` 只表示期待的反例已实际找到，不表示错误版本安全。

未知回滚示例：原 PREPARE A 已产生后完整磁盘被恢复成旧空映像，节点没有可观察信号，重新本地核验仍可启用并签 PREPARE B；checker 先看到 `R04` 丢承诺，再看到同 key/context/view/phase 的 `R02` 冲突。`HiddenClone` 只注入另一同 key 宿主的冲突签名，未建第二宿主的全部写/ACK/Sign 流水线；这是外部观察灵敏度与独占假设破坏，不是生产检测器或完整 T15。应用已发生但尚未发布时回滚也直接被 `R08` 检出；不等待后续重复应用才发现。

精确未覆盖：真实 fsync/介质/断电/IO 错误与跨文件事务；支持规则/可信父历史/独占租约的真实核验；异步旧实例回调/请求代际；完整网络/SafetyCore 组合与 typed QC1/TC/FinalProof 的真实可行性、权重和密码学；多高度/无限 view/无限崩溃发送；Pacemaker/Handoff、活性公平性与剩余 I01–I12/T01–T16；真实账本/RPC/资金/钱包；专业安全审查。第一票窄图额外排除 COMMIT/锁/QC/view1/提交，全部阶段 view0 图额外排除 view1；主图明确尚未穷尽。

独立只读工程审查由另一代理提供 [review.md](review.md)，不是专业安全批准。本目录除 `review.md` 外由模型代理负责；契约与进度/manifest/npm 集成分别由其他代理和根代理负责。没有修改原 SafetyCore 七源文件。最终自有 Recovery CLI/测试进程结果见 [processes.json](processes.json)。
