# 单高度共识安全状态内核候选

这是可执行的独立 Go 开发候选，所有结果标为 `UnverifiedDevelopment`。它实现候选安全状态转换及精确请求确认顺序，没有接入节点运行服务。当前节点仍不能据此进行多节点投票、出块或最终确认。

依据为 `docs/protocol-freeze/consensus-state-machine.md` 的 Safe1、逐事件转换、EXIT/TC 和持久化顺序。规则没有因此冻结；F1-02 慢交接、真实历史和块合法性仍未解决。

## 已实现的事件

| 入口 | 实际行为 | 范围 |
| --- | --- | --- |
| `NewGiven` | 创建给定完整上下文、给定 keyID 的 view 0 开发状态 | 不是受信初始化、恢复或启用验证者 |
| `NewGivenCertificates` | 拷贝完整给定成员表，核每个 PoP，保留规范 ID 排序与正整数权重 | 不认证成员历史、质押来源、集合摘要或 keyID 资格 |
| `InspectQC1/InspectTC` | 复用严格证书 codec、七字段绑定、规范命题 ID、完整集合整数 quorum 与实际 BLS 聚合验签 | 有效证明只相对于给定集合；不输出生产证书权限 |
| `PlanPrepare` | 核七字段、当前 view、EXIT/floor、Safe1 的锁/justify 子谓词及唯一阶段意图 | 完整合法块、父历史和 leader/handover 是未建立的外部前提；不接收 PROPOSE 网络消息 |
| `PlanQC1` | 暂存已进入 view 及旧 view 的 high/lock 更新；旧证明不补旧票、不退轮 | 未来 QC 明确拒绝，需先由 TC 进入；不实现未来证据缓存 |
| `PlanCommit` | 核规范 P2 与完整 P1/QC1 ID 链接，暂存锁与唯一第二阶段意图 | 可没有本机第一票；已有第一票时须同块。无签名输出 |
| `PlanTimeout` | 从当前 v 暂存 EXIT(v+1) 与单调 exitedBelow，保留锁 | 不推进 view/高度；溢出 HALT；不实现计时器或 STATUS |
| `PlanTC` | 暂存更高 view 的完整入口证明及单调 floor/EXIT，保留锁 | 不实现收单票、1/3 放大、leader 交接或活性 |
| `Persist` | 单请求调用外部完整责任观察接口，精确匹配回执内容后生成私有请求绑定 receipt | 不应用状态，不产生 CandidateIntent；测试中的完整 ACK 是显式假设 |
| `Acknowledge` | 仅一次消费匹配 owner/epoch/revision 的 receipt，应用候选状态，再返回可选 CandidateIntent | CandidateIntent 不是签名许可，不可交给生产签名器 |
| `Recheck` | 重核该 owner 保存的原命题、当前 view/EXIT、第一阶段 Safe1 或第二阶段安全锁 | 不验证外部块/历史；通过只表示这个开发谓词仍成立 |
| `Stop` | 终止本机后续动作，使在途回执失效 | 不证明中断或排空已开始的存储 IO |
| `Snapshot` | 返回有序、拥有独立字节副本的观察与 pending 责任 | 不代表磁盘新旧状态或可信恢复点 |

同 view 不同块的有效 QC1 使本机 HALT，内存快照保留两个完整证明；同一命题的不同有效聚合证明按相同规范 ID 识别，不另造命题。同 slot 重复意图明确拒绝，本候选没有重发签名/outbox API。锁只随更高 QC1 提高；TC/EXIT 不清锁。挂起/停止后的重新启用、QC2/FinalProof（包括迟到完整最终证明）、实际块执行、跨高度、应用账本、leader 投票收集及网络事件均未实现，`Unsupported` 明确拒绝。

有效冲突观察位于普通 busy 门之前，适用于 `PlanQC1`、`PlanPrepare` 的 justify 与 `PlanCommit` 的 QC。它同时比较已接受的证明和 pending 责任中已验证、尚未应用的证明；后者只用于识别冲突，不提高已接受锁。冲突使旧请求/receipt 及候选的后续 `Recheck` 失效，pending 图像保留用于诊断。重复、无效或异上下文证明不误停机；普通非冲突更新仍串行。HALTED/UNKNOWN 的原 mode/reason 保持不变。

冲突与 `Acknowledge` 以同一把 mutex 排序：若 ACK 先完成，已返回候选仍在之后的 `Recheck` 被拒绝；这里不声称能抹去已完成的调用或中断外部 IO。

## 完整持久化责任的实际缺口

`ResponsibilitySnapshot` 是类型化责任要求，不是新的磁盘或 wire 格式。它包含完整七字段与 keyID、旧/新 revision、安全状态、所有已知 QC/TC 原字节、锁/floor/EXIT、原规范意图及旧 `safetyrecord` 编码。私有 request/receipt 按指针、owner、epoch 和一次消费绑定，不能用公开布尔值或复制的旧日志 ACK 代替。

现有 `safetylog` 只能保存 Bind/Intent/Halt，不能原子保存本内核完整锁、最高 QC 与 view 入口。`NewLegacySafetyLogRejector` 实际读取旧 store 的完整 binding 后，在 `AppendIntent` **之前**返回 `ErrUnsupportedAtomicState`；这会 HALT，不拆成两次旧 append 冒充原子事务。没有正向生产持久化实现。

测试 store 接口返回相同责任图像，仅用于检验顺序、拒绝和候选进展；这不是物理耐久证明。store 调用和一次外部错误分类都在无内核锁、受 recover 保护的边界内执行。合法包装的 unsupported 归一为内部 sentinel，其他外部错误归一为 `RESPONSIBILITY_FAILED`；callback 或 `Is/Unwrap` panic 归一为 `RESPONSIBILITY_PANIC`，不调用外部 `Error`，不返回原始错误或其载荷。锁内故障处理只读取私有 outcome，再核 owner/pending/epoch/mode，不执行外部错误方法。

仍活动的请求发生普通写失败、内容错误或上述 panic 时进入 UNKNOWN 并保留 pending；若分类期间重入 Stop 或观测到冲突，原终态保持。`Is/Unwrap` 可重入 Snapshot/Stop，这些方法执行期间不持有内核锁。这里不保证终止任意挂起的外部方法或 IO，也未声明能处理任意运行时/OOM 故障。Stop 及上述未知状态没有可信重启恢复入口，冲突 HALT 的内存证据也未获耐久保证。

## 复用与独立对照

复用 `contextwire/contextbinding/contextid`、`certwire`、`quorumbitmap`、现有 BLS `verify` 与 `safetyrecord/safetylog`；没有复制 codec、权重公式、签名算法或日志编码。给定完整集合超过现有 verifier 本地工作预算时整份拒绝，不裁剪或改变 quorum 分母；这不是共识人数上限。

公开测试读取固定 `proof-image-v0.1.json` 和 `timeout-journal-v0.1.json` 的真实公开证书，经过实际验签，不产生新签名。`testdata/safety-facts.json` 的五条 Safe1 事实独立来自旧模型固定预期；其余序列是显式规范期望，具体执行映射以测试和证据为准。旧 SafetyCore 只有六字段与 JSON 元组 ID，这些语义对照不认证七字段、chainID 高位、规范字节或完整历史；新消费者另测七字段拒绝。旧模型/旧密码套件没有重跑。

只运行本新包的 Linux CGO/race 测试 ELF。具体命令、固定输入/源码/工具/ELF 哈希、原始输出与失败保存在 `docs/progress/evidence/consensus-core-candidate-2026-10-16/`。独立专业审查、物理掉电、真实多节点与所有资金流程均未完成。

021 边界修正另存于 `docs/progress/evidence/consensus-core-boundary-fix-2026-10-16/`，旧 020 固定源码及其运行结果保持原样。新 `kernel_test.go` 通过现有公开 fixture/API 复现旧错误方法 panic、pending 冲突后仍可确认的失败；正向结构 ACK 仍为开发假设。修后结果与精确覆盖以该批原始输出为准。

## 接入实际节点的最小下一步

先实现并审查完整原子安全状态事务与不可伪造的耐久 receipt：覆盖旧新状态、证明/意图、排他 writer、未知写结果及停止/重启恢复，不能增加一个 `trusted=true` 开关代替。随后提供经历史认证的上下文/成员表、父块与完整合法块结果，补齐合法 view/leader 交接。生产独占签名器须在耐久确认后重新核当前安全条件，并保存原签名/outbox。

再实现 QC2/FinalProof 与原子块执行、跨高度规则/集合交接、真实网络与多节点运行。只有真实投票、出块、最终确认和适用审查完成，才能报告节点可共识。本候选不取得这些权限，也不改变原 F001/015、安全、完整冻结和逐笔资金授权门槛。
