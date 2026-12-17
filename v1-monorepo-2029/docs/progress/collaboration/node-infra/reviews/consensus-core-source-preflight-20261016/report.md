MANAGER-NODE-030：**固定中间快照的 preliminary 源码预审，needs_changes**。020 在派工时仍 in_progress，本报告不评定作者最终交付。发现一项独立的外部错误处理边界问题，以及一项已知共同 QC 入口问题的 pending 边界延伸；均为静态事件序列，没有执行或动态复现。作者可继续写，后续最终差异须另行固定复审。

先复制了当前包的 8 份非执行源快照，再只基于这些快照审阅；必要接口/规范/已有记录另存 12 份 DEP 快照。各文件 copy 前、快照和 copy 后 SHA-256 全部一致，记录于 snapshot-inputs.json/dependency-inputs.json。该检查只证明每份文件复制期间稳定，不声称多文件原子抓取或可构建一致性。关键输入：kernel.go `03ab3db74efc30b5a591d7a0277021faf27da5ac051703ecb253530adb965cc6`；responsibility.go `2bde10e17b508ab89fb2415a6a393385413f69f91ec5a3e9ad08349d23d8da5f`；certificates.go `98538dde50718f458ff08b74012572175415a958146ff60a232661232624d237`；公开测试 `fba89de48137ea22be855f65e66f02fe08bffee0270dee1997b35fc8891478e3`。以下行号均指本目录 020 快照，不能直接套到之后变化的 live 源码。

**030-Q1，P2，独立新边界：持锁执行外部 error 的 Is/Unwrap，可死锁或绕过 UNKNOWN 转换。** responsibility.go 57–68 行的 failRequest 取得 s.mu 后在第 64 行调用 errors.Is(err, ErrUnsupportedAtomicState)。传入 err 来自第 108–111 行的外部 PersistCandidate 返回；observeResponsibility 的 recover 已在第 73–81 行的调用结束时退出。Go error 的 Is/Unwrap 是外部类型可实现的方法，不能当作无副作用字段比较。

静态前置序列：NewGiven/PlanPrepare 产生 r；Persist 在 105 行标记 writing=true 后无锁调用外部 store；store 正常返回带自定义 Is/Unwrap 方法的 error。failRequest 随后持锁调用该方法。如果方法重入 m.Stop() 或 Snapshot()，kernel.go 228–235/199–205 行尝试取得同一把 mutex，调用无法完成；如果方法 panic，则越过已经退出的 callback recover，机器未执行 stop(Unknown)，仍保留 Development＋pending/writing=true。这里没有 CandidateIntent、生产签名或资金权限绕过，影响是候选故障处理、诊断状态和可用性。

最小修复：在无内核锁且受相同 recover 保护的外部边界内完成 error 分类，归一为固定内部 outcome；failRequest 持锁后只检查该内部分类，并保留当前 owner/pending/epoch/mode 重核。若只支持精确内部 sentinel，应明确定义该契约，避免在持锁分支调用任意错误方法。应新增 Is panic、Unwrap/Is 重入 Stop、以及先 Stop 再错误分类的公开回归；本方未写或运行这些用例。现有测试 500–510 行只覆盖 PersistCandidate 方法体直接 panic。此问题与作者 CORE-Q1 的 callback panic 修复相关，但触发点在 callback 已退出后的错误方法调用，不重复认领原已修路径。

**030-Q2，P2，CORE-Q3 的剩余边界：pending 先拒绝，冲突 QC 未进入 HALT 观察。** kernel.go 213–219 行 ready 在 pending 非空时返回 WRITE_PENDING。PlanQC1 411–414 行先 ready 后共同 qc；PlanPrepare 373–384、PlanCommit 438–446 行也先检查 pending。本快照已经修正“正常 idle 路径先 Safe1/旧 view 拒绝而漏冲突”的原 CORE-Q3，但未覆盖 pending 情况。

可用固定公开 fixture 描述的静态序列：确认学习 QC1(0,A)，使 known/lock 保存 0A；PlanPrepare(0,A,nil) 产生尚未完成的请求 r；在持有这个 pending 时调用 PlanQC1(QC1(0,B))。该调用直接返回 WRITE_PENDING，不执行 414 行 qc，不保存冲突证据、不停用 epoch。r 仍能通过结构回显开发 store 的 Persist/Acknowledge，并在 Recheck 下得到开发谓词成功：stored 命题、view0、floor/EXIT 和同块锁条件仍成立。该正向 ACK 是明确的测试假设，不是物理耐久证明。

候选状态机固定规范 SHA `8f7478cfe021625da220c4baec9ee5750c8f93beea7d7a131186c24236564299` 第 71/162 行要求有效同 view 冲突证据留存并 HALTED；README 第 25 行也未声明 busy 例外。当前包没有队列或“必须先重投冲突再接纳旧 ACK”的宿主保证。最小修复是把上下文已匹配的终止性冲突观察从普通请求资格检查中分离：保持普通 lock/view 变更串行，但有效冲突可以像 Stop 一样使旧 pending/receipt 失效并保留两份证明。若设计选择返回 backpressure 代表尚未消费，则须在实际宿主实现并验证任何旧请求接纳前处理该证明的保证，不能仅以注释宣称满足 HALT。本项属于共同入口修复的延伸边界，不重复报告原 Safe1 顺序问题。公开测试 369–384 行只覆盖 idle 的 prepare/old-commit 冲突，未覆盖上述 pending 序列。

作者已承认的三项修复在快照中的对应事实分别是：直接 callback panic 转为固定 RESPONSIBILITY_PANIC，再在仍活动的请求上 Unknown；qc/learn 留存旧与新两份完整 private proof handle；PlanPrepare 在 Safe1 前、PlanCommit 在旧 view/link 检查前调用共同 qc。它们不能自动证明上述两处未覆盖路径已经闭合，内存冲突证据也未获真实耐久保证。

其余有限静态观察没有确定的新问题：Safe1 的 BASE 不清不同块锁，justify 须低于当前 view、匹配块且高于冲突锁；旧 QC 只学习不退 view，Recheck 仍核 entry/floor/EXIT；TC/EXIT 保锁并单调，view/revision 达 uint64 上界停止。Prepare/Commit 复用完整 contextbinding/contextwire/contextid，Commit 的完整 P1 字节、阶段和规范 QC1 ID 再与 CandidateQC1 对照。共享 Machine 副本指向同一 mutex/state；receipt 通过私有 request 指针、owner、epoch、revision 和一次消费绑定；Persist 不产生 CandidateIntent，只有 Acknowledge 应用状态后返回候选。Snapshot/Request/QC/TC 的公开字节是副本。以上是源码控制流判断，不是运行/race/密码学结果。

证书 provider 的真实职责与 given 前提必须分开：NewGivenCertificates 复制成员/权重/key/PoP，核规范成员排序/别名、正整数全表 quorum、每个 PoP，再由 InspectQC1/TC 调用现有 codec、完整七字段绑定和 BLS 聚合验签。源码确实调用这些既有 provider；本批没有执行验签。给定成员表、有效质押来源、setDigest 与历史表的真实性、绑定 key 的链上资格、可信父历史和完整 ValidBlock 仍未认证。NewGiven、候选 Snapshot bool、Recheck nil 和给定 ACK 都不产生生产 Sign/ready/finality 权限；未发现新增此类公共授权入口。

完整持久化是明确未实现范围：ResponsibilitySnapshot 是完整责任要求；公开测试 229–234 行 assumedStore 只作结构回显。实际 legacy rejector 在 responsibility.go 167–174 行核旧 safetylog binding 后，AppendIntent 之前返回 ErrUnsupportedAtomicState。固定 safetyrecord 只有 Bind/Intent/Halt，不能保存完整 lock/highQC/view 入口，不把旧 ACK 或回显当作这些状态已耐久。真正原子 store/恢复/独占签名器、可信历史/块验证、F1-02 leader/handover、QC2/FinalProof、账本应用、跨高度、网络及真实节点共识均未实现或未验收，属于保留前置，不另列成伪装成已完成的缺陷。

本批仅文件复制、读取、SHA-256、JSON 和静态分析，未运行 Go/JS/tests/编译/bundle/模型/网络/设备/C/JNI/原015，未扩展029同版本检查。没有写作者020代码、测试或证据、旧029/旧模型、root/global/current/manifest/版本；只写本 review 及本方 status/handoff。作者记录中的执行描述不计为本方验证。两名并行只读审阅者协助，仍不是专业批准。F001 open，fullProtocolFrozen/funds/milestone 均 false。一次收尾 closure/live-hash 观察另存 closing-observation.json；任何新版本差异均未被本报告补审。

收尾唯一一次观察已完成：作者 closure 出现，固定副本 SHA `ced0b5a7bac33b8e74f4acd550a679b073ccb586d1d54349b40de3e73d3db07f`。其引用的 source-manifest 副本 SHA `2a59f73c31d28f39346b1f98e187a6f94150f467fe7b042f38363c2e2771206d` 与声明匹配；所列 8 文件也全部匹配这次已记录的 live 哈希，但仅 6 文件与审阅快照相同。最终 kernel.go 已变为 `90c073281b2b7dff7912cb1003efc66158a40155002f118013dff780ab84ccfc`，公开测试已变为 `2d1f3a969886c95952c2fc9ae7d011f4b091d0f120eb0d5d2efc2b0132883047`。**这两份新内容没有读取/补审，不能据本报告宣布作者最终版仍存在或已修复上述路径，也不能宣布最终通过。** 未轮询、未二次观察 live closure/源码；只读取已复制闭包的 manifest 引用以完成同一次收尾关联。请后续单独固定这两处最终差异及相关接口再复审。
