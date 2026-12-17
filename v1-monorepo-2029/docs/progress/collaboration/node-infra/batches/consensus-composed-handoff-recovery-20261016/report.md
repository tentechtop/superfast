MANAGER-NODE-029 已交付一个可运行的离线 Recovery × Handoff 组合消费者，新增源码仅位于 `tests/models/consensus/composed-handoff-recovery/`。最终固定源码与测试证据相符；结果为本批有限场景通过，**不是完整组合安全、真实节点共识或协议冻结通过**。

实际缺口是旧 Handoff 明确独立于 Recovery/SafetyCore，两份契约也保留组合未完成。本批直接导入并逐步调用旧 Recovery/Handoff 的公开 actions/select/transition 和各自 observer，不复制旧状态机、不手写组件 ready/applied 标志。旧源码、配置与规范的 18 个固定输入收尾全部未变；新 6 文件的原始/LF SHA-256、逐轮源快照见 sources-final.json、reused-inputs-final.json 和 attempt-01/02/03。

实现保留可信 H0、H1/H2、同一诚实主体及完整七字段外层上下文。H1 通过真实模型动作到达 PREPARE/COMMIT/EXIT 签名、锁、view1、耐久 outbox 和旧字节重发，再经 Handoff 实际 VerifyFinal 与 Recovery finalIntent/apply、Handoff 完整应用/转换持久化进入 H2。H2 的 Recovery 槽仍执行原 journal/锁/EXIT/Sign 前置；保留成员 a0 的权重由 4 变为 1，退出成员 a3 不签 H2。未知/停签/不支持规则或任一投影未获确认时，另一组件的 ready 状态不能开放签票。旧请求回调绑定 slot、七字段上下文、kind、serial、epoch，仅当前已 flush 请求可执行真实 ReceiveAck。

关键抽象边界不能省略：旧 Recovery 固定单 key/单 H1/六字段，旧 Handoff 也无 chainID。本批显式为两个保留的 Recovery 实例作逐高度 alpha-renaming；旧 CONTEXT/KEY_ID/签名字节未改，同 atom 的旧抽象字节在两个槽中可以相同。七字段只是组合层的类型化 envelope，**不证明真实跨高度签名域隔离或 F2 编码**。World A 绑定本批唯一认证候选，未绑定的 B 被拒绝；可信 H0、外部给定的 valid-v1 FinalProof/QC、签名真实性、确定执行和独占签名器仍是前提。Recovery 不形成 QC，SafetyCore 未调用，H2 仅 PREPARE Sign/Send，无 H2 最终确认。

最终运行命令为 `node tests/models/consensus/composed-handoff-recovery/run.mjs .build/consensus-composed-handoff-recovery-20261016/attempt-03`。实际运行器 `D:\SoftwareSpace\nodejs\node.exe`，Node v24.16.0，win32/x64；这只是宿主 Node 检查，没有 Windows 产品构建或安装。最终退出 0，8 个断言组全部通过。精确 argv/cwd/时间/退出码/source-before-after/stdout/stderr 与三个结果文件哈希见 execution-association.json 和各轮 run.metadata.json。最终 results.json 原始 SHA-256 为 `ec5f6a3a1cd5f107623a9b837f602ad880173a7dbdf97dd8759e5c2c1855a7ca`。

| 主矩阵 | 完整规定重放 | 崩溃切点 | 实际观察的不同状态 | 最大 trace 深度 | trace 项 / 旧组件转换 |
| --- | ---: | ---: | ---: | ---: | ---: |
| retained a0 | 33 | 32 | 692 | 74 | 2313 / 2409 |
| exiting a3 | 22 | 21 | 373 | 60 | 1278 / 1341 |

以上是两个主矩阵合计 55 条规定重放、53 个跨高度切点、3591 个调度 trace 项、3750 次实际旧组件转换；不是全可达图状态数。全宿主 Crash/Restart 各调用三个组件，拒绝的迟回调不调用组件转换，因此两种计数不同。每个配置固定一条交付/磁盘顺序，在该顺序每个跨高度边界插入一次全宿主崩溃；H1 投票 prelude 本身没有新增全切点探索。`graphExhausted:false` 始终保留，无任意调度安全或活性证明。默认每矩阵 256 步/重放、256 重放、15000ms，观察快照数上界可由前两界导出为 65792。真实两矩阵约 613ms/306ms，只是本机模型运行时间，不是链性能。

切点包含 finalIntent、commitIntent、两份 apply、transition 的 Begin/flush/ack 间隙、发布前后、Handoff EnableH2 与 H2 Recovery 启用/签名/outbox 前后。所有规定重放最终保持两个单应用投影及历史前缀，并可继续 H2，退出主体无 H2 新签名。applyHistory 的两个记录分别来自 Recovery 和 Handoff 的实际 apply flush，是同一 H1 的两个抽象投影，不是两次经济执行，也未证明真实跨组件原子事务。物理撕裂/损坏仍不在旧整映像原子假设内。独立缺数据、单投影 flush 未 ack、unknown recovery、known rollback/clone 信号与 unsupported→InstallR2→重新核验的断言另行记录。

两个仅位于新目录的错误变体留下实际 bad-Sign 反例：missing-admission-gate 在 6 步后命中 C01/C02；missing-recovery-completion 在 25 步后命中 C02。每条反例确实调用旧 Recovery Sign，正确消费者对相同前缀分别在第 1 步 r2 VerifyHistory、第 11 步 Handoff apply 拒绝。反例、完整非空基线、切点表和预算边界见 counterexamples.json、witnesses.json、crash-cuts.json、budget-fixtures.json。旧组件 mutation 始终 null。

审阅发现并修正一个真实报告缺陷：attempt-01 只在每次重放前检查时间，最后重放越界可能仍 passed。原轮实际约 615ms/277ms，未触发超时，但不能据此忽略源码缺口。修复将检查覆盖 prelude/prefix/Crash/Restart/迟回调/drive、重放后及成功返回前，保留中断轨迹；新增受控单调时钟仅在最后一个切点后跨 deadline 的回归，结果为 interrupted。步骤和重放上限也得到 interrupted。它们是单独的预算夹具，不计入主矩阵 55/53，也不是实际运行超时或性能证据。首轮源码/输出完整保留，attempt-02 验证修复，attempt-03 在局部格式化后绑定最终字节。

使用现有本地 Prettier 只格式化/检查新目录的 5 个 MJS/JSON 文件，未下载依赖；初轮四个新 MJS 语法检查、预算修复后两项受影响语法检查和最终 scoped format 均 exit0。最终消费者加载并解析最终四个 MJS。两名并行只读审阅者核对实际转换/门/观察与计数，原预算问题已复核修正；格式化后还核对最终六个源哈希。它们属于 AI 工程审阅，专业批准仍 not_run。

只写新源码、本方 batch/status/handoff 与同名 .build。未运行旧全套/六 race/crypto/钱包/C/JNI/原015，未访问模型/网络/凭据/ADB/手机；未改 native/runtime、旧模型、根配置/CI、全局 current/SESSION_LOG/manifest/版本/提交/tag。018 标准 handoff 通过沿用管理者交付，不对钱包019 WIP 重算摘要或 sync。根 CI 的精确增量请求和后续依赖见本方 handoff；当前自动接线未完成、远程 CI 未运行。

下一实现前置仍包括：在新所有权范围内连接 SafetyCore 实际形成的证书与两阶段命题，消除现有 typed proof 假设；扩展真正组合的调度/高度/集合及加权论证；F2 七字段规范字节与实际签名域、F4/F5 转换派生、F7/F8 真实耐久/同步/独占恢复和专业审查。当前运行节点依旧没有真实 P2P/HotStuff-2/区块同步及完整块验证管线。fullProtocolFrozen/funds/milestone 全部 false，不保存完成版本或 tag。
