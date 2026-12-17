# F1-HANDOFF-20261012：两高度集合与规则交接有限验证

本批完成独立单宿主有限模型、真实运行与证据保存。正常探索的四个配置图均在实际预算内穷尽，回归 31/31、35 条合法见证、8 条匹配错误变体、268 项 typed 输入检查通过。结论仅适用于报告内的固定集合、H0→H1→H2、view 0/1 和有限崩溃次数；完整 F1、I01–I12、T01–T16 与协议冻结仍未完成。

模型源码：[README](../../../../tests/models/consensus/handoff/README.md)、[core](../../../../tests/models/consensus/handoff/core.mjs)、[独立 checker](../../../../tests/models/consensus/handoff/checker.mjs)、[scenarios](../../../../tests/models/consensus/handoff/scenarios.mjs)、[CLI](../../../../tests/models/consensus/handoff/run.mjs)、[31 项回归](../../../../tests/models/consensus/handoff/model.test.mjs)、[固定配置](../../../../tests/models/consensus/handoff/configs.json)。候选仍为 [v0.1.1](../../../protocol-freeze/consensus-state-machine.md)，[模型任务规格](../../../protocol-freeze/consensus-model-spec.md)与 [draft0.1 交接契约](../../../protocol-freeze/handoff-contract.md)未被本批改写。

| 要求                                                 | 本批实现                                                                                                                    | 实际验证                                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| H1 全轮按历史旧集合与旧规则验完整最终证据            | QC1/QC2 精确 BigInt `3Y>2W`、原始唯一身份/key、完整上下文/phase/view/block/qc1ID、H0 父与 toy end-state 绑定                | 三配置 view0/1 全法定子集图、268 typed 原始输入、仅 QC2/新集合错误变体                                      |
| 新名单来自旧 FinalProof 绑定结束状态，非 leader 自报 | 固定 deterministic typed end-state 派生 V2/R2，忽略辅助 leaderClaim                                                         | 无交集合法 H2 入口见证、leader-list 启用轨迹反例                                                            |
| 完整 H1 应用与耐久转换确认后才启用 H2                | commitIntent/apply/transition 均 BeginWrite→FlushCommit→ReceiveAck；单个 pending 整像串行事务；RestartVerify 重新核验物理像 | 15 个 Crash cut、apply/transition flush 未收到旧 ACK 后恢复可进入 H2；提前/仅 volatile 转换反例             |
| 未知 R2 完成保留 H1 后停止 H2，升级重新核验          | metadata 验证/持久化不要求 R2 软件支持；Enable/资格要求支持；InstallR2 不填缺父历史/块/执行输入                             | 未支持保留/发布/升级见证、三种缺输入的升级隔离/补数据见证、ignore-unsupported 反例                          |
| 历史成员与权重独立按高度使用                         | C06 完全无交集；OVERLAP 同 key 变权重及退出/加入；新成员不补 H1、退出成员不输出 H2                                          | retained 旧4→新1两轮资格见证；旧Y5/W10 被误用新Y9/W11 接受的 I04 反例                                       |
| 阈值与原始输入不能被浮点/重复/声明权重抬升           | BOUNDARY Y4/W6 严格拒绝，C06_BIG 真实 admitQC 上 >2^53 权重；忽略声明权重，拒重复/别名                                      | 31 回归与输入矩阵（183 预期接受、85 预期拒绝）；typed validity 必须 literal true                            |
| 崩溃不撤销外部事实或已确认承诺                       | accepted/资格输出/effects/published 与 required/disk 分离保存                                                               | Crash-loss 真实启用轨迹触发 I08；无 proof/坏 receipt/未知 proofID synthetic 恢复均 HALTED、无启用/输出/发布 |

`EmitVoteEligibility` 仅输出不可撤销的上下文/成员/历史权重资格 atom；没有真实签名、锁、signJournal、PREPARE/COMMIT 网络投票或 I03 结论。`EnableH2` 是本地上下文就绪，退出成员可以保留该上下文但不能输出 H2 资格。可信 H0/可用历史、typed 签名真伪、typed R1 执行、独占宿主及原子不回滚耐久存储是显式前提；观察器不向宿主提供额外可信数据。

实际固定来源报告：

| 报告                                                   | 精确运行边界                                                  | 状态 / 动作边 / 最大深度     | 真实退出 / 完整性                     |
| ------------------------------------------------------ | ------------------------------------------------------------- | ---------------------------- | ------------------------------------- |
| [final-narrow-explore.json](final-narrow-explore.json) | C06/newcomer/view0/crash≤1/minimal/支持 R2/完整数据           | 467 / 985 / 20               | 0；完整穷尽                           |
| [final-explore.json](final-explore.json) C06           | newcomer/view0..1/crash≤1/all 旧 QC 子集/支持 R2/完整数据     | 83,165 / 164,446 / 21        | 0；完整穷尽                           |
| 同报告 OVERLAP                                         | 同上；固定同 key 改权重集合                                   | 83,165 / 164,446 / 21        | 0；完整穷尽                           |
| 同报告 BOUNDARY                                        | 同上；旧 W6/严格阈值                                          | 14,327 / 28,675 / 21         | 0；完整穷尽                           |
| [final-witnesses.json](final-witnesses.json)           | 35 条固定合法轨迹，含 15 Crash cut；实际 maxView1/maxCrashes2 | 443 个真实 enabled edges     | 0；见证完成，不是该全部配置图穷尽     |
| [final-mutations.json](final-mutations.json)           | 7 个错误变体＋OVERLAP 历史权重额外变体                        | 62 个真实 enabled edges      | 0；8 个匹配断言反例，不是正常算法成功 |
| [final-inputs.json](final-inputs.json)                 | C06/OVERLAP/BOUNDARY/C06_BIG 原始 typed 证据输入              | 268 项；183 预期接受/85 拒绝 | 0；有限输入矩阵完成                   |

各探索预算为每图 100,000 状态、30,000ms、无深度截止；未发生预算或深度截断。31 回归另外实际验证截断返回 `interrupted`/exit2，CLI 固定见证边界不会被忽略的请求参数伪造。合法见证和变体合计 43 条轨迹、505 个 enabled edges。单 view 图不宣称完整多 view；三主图只穷尽 newcomer/支持 R2/完整数据配置，retained/exiting、未知 R2、缺输入与额外 Crash 的结果是明确固定见证。

真实命令、工具版本、配置、source LF hashes、stdout 与退出码见 [run-summary.json](run-summary.json) 和五份报告 `.model.command`；每份报告同时保存 `.stdout.txt` 与 `.exit.txt`。回归与格式分别保存 [final-tests.stdout.txt](final-tests.stdout.txt) / [final-tests.exit.txt](final-tests.exit.txt)、[final-format.stdout.txt](final-format.stdout.txt) / [final-format.exit.txt](final-format.exit.txt)。不依赖全局忽略的 `.log` 文件。

五份报告各含七模型源码＋候选＋模型规格＋已固定契约共十项 UTF-8/LF SHA256。[source-hash-check.json](source-hash-check.json) 实际 50/50 与当前文件匹配。契约 hash 为 `fd03dda78a541aebdb6c1db40db24d8235b85baf2036e1c47a124a9be158519c`。旧 SafetyCore/Recovery 共十四源仅做只读 LF hash 保留核对，14/14 未变化；不沿用旧证据为本批通过。汇总生成器为 [collect-summary.mjs](collect-summary.mjs)，只核对来源与输出，不引入新模型 oracle。

[processes.json](processes.json) 记录实际结束观察：没有匹配本批 CLI/回归的活跃 Node 进程，所有本代理启动的实际调用已返回 exit0；本批没有创建后台服务或终止其他开发者进程。[独立 review.md](review.md) 由审查代理单独维护，不由模型实现者覆盖。

尚未覆盖：完整 SafetyCore/Recovery/网络组合与证书可行性证明、真实密码学/确定性执行/磁盘 fsync、F2 二进制编码与完整 schema、任意空/零/负/重复派生集合与完整 C07 拆身份、全规则迁移/治理冲突、H2 最终性与 H3、无限高度/轮次/崩溃、旧异步回调、完整同步/长程/回滚信任、安全与经济专业审查。synthetic 损坏映像只测试 mutable API 拒绝，不是假定正确存储下可达的反例。Windows 构建/打包/工具链安装继续取消；F6 加权中位数不被本批 quorum 模型替代；未实现真实钱包资金或共识。

所有权：本代理仅新增 handoff 七源及本目录模型证据（review.md 除外）；契约由 nuget_metadata 维护；全局入口/manifest/current/session/handoff 由根代理整合。无需修改旧模型、候选、根依赖或手机状态。
