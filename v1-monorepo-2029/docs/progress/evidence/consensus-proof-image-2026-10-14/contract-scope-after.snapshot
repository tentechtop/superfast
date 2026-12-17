# F1/F7 received TC 与 QC1 的单一耐久观察映像

候选 `0.1.0`，2026-10-14，M0.04 未完成。新增到已锁依赖的
`tests/protocol/timeout-journal-candidate`，旧 TC-only 模块、规范、测试和依赖
全部保留。它把收到的 TC、QC1 和同 view 的双 QC1 冲突放进同一个真实 Linux
durablelog，再发布同一个 private image。它不签票、不建本机 EXIT 意图、不判
Safe1、不设置协议锁、不进高度、不接生产 main/RPC；给定历史、区块内容、最终性
和资金权限仍未认证。

## 1. 固定输入与最小 API

```go
OpenProofJournal(directory,name string,b Bootstrap,l durablelog.Limits)(*ProofJournal,error)
(*ProofJournal).ObserveTC(raw []byte)(ProofReceipt,error)
(*ProofJournal).ObserveQC1(raw []byte)(ProofReceipt,error)
(*ProofJournal).Snapshot()(ProofStateView,error)
(*ProofJournal).ReplayRecords()([]ProofReplayView,error)
(*ProofJournal).Close()error
(ProofReceipt).View()(ProofEntryView,error)
```

复用同 package 旧 Bootstrap、DefaultLimits、bootstrapCore/checkTC，以及旧
contextbinding、certwire、quorumbitmap、PoP VerifiedKey 和 durablelog；不接受外部
store/verifier/verified bool/证明替身。固定完整七字段 Context、namespace 和全
给定成员/权重/PK/PoP。旧 bootstrap 校验、ID/KeyID/canonical PK 唯一、全员 PoP、
成员按 ID 排序、正且至多 256-bit 的复制权重与完整 W 原样适用。未响应成员仍在
分母；opaque KeyID 不认证注册关系或 stake 唯一所有权。

4096 members/256 records 是本地预算，不是协议人数限制。所给旧 durablelog
limits 只收紧默认范围，MaxRecords 1..256；不剪裁全给定集合。旧 TC 验证工作
预算 844/bitmap 516 保留。新 QC1 为 364+ceil(N/8)，最大 876，使用单独固定
MaxMessageBytes=251 的原 verifier，复用已 PoP 验证 keys；原 TC verifier 的
219 字节预算不变。新 payload 最大 1771；旧 digest helper 的 866 字节局部预算
不变，新纯 digest helper 在 1771 内重现同一旧 durable record 摘要规则。

复制 ProofJournal 共用同一 private core/mutex/closed/poison/terminal 状态。
原输入调用结束后和每次输出修改均不影响 owned image；不承诺调用者同时写
输入 slice 安全。所有新字段都是观察资料，不是持有后可签票的 token。

## 2. 独立域与唯一 append payload

baseID 是旧完整 canonical `SFCTBOOT` bootstrap 的 SHA256：已绑定完整 namespace、
网络三元组、height/rules/set/parent、全部排序成员的 ID/KeyID/Weight/PK/PoP。
新 JournalID=SHA256(**44 bytes**)：ASCII8 `SFCPJID1`、u16LE format1、u16LE 固定
suite1、baseID32。旧 Header138 使用同一给定网络三元组及新 JournalID。等价排序
不变，任何给定字段变化另域；新旧 v1 日志不互开，没有第二个余额或状态文件。

所有 payload 以 ASCII8 `SFCPAPP1`、u16LE1、kind u8 开头，共 11 bytes。

- kind1：u32LE tcLength + 完整 TC。最大 15+844=859。
- kind2：u32LE qcLength + 完整 QC1。最大 15+876=891。
- kind3：u32LE aLength + 当前完整 stored QC1 + u32LE bLength + 新完整 QC1。
  最大 19+2*876=1771。

长度由固定完整 Snapshot 决定，严格无尾字节，不接收签名/JSON/hash/boolean
代替原证明，不给 payload 添加另一种 TC/QC wire。kind3 两份 raw 都保存，不能
只留摘要或清空第一份。收到 TC 不调用 safetylog.AppendIntent。

## 3. 完整验证与确定观察转换

初态 floor0、无 TC/QC1/冲突、Halted=false、sequence/digest0。它不意味着协议
view 入口或无锁。Observe 先检查 JOURNAL/CLOSED/POISONED/HALTED，再验证输入。

TC 复用旧 checkTC：严格 DecodeTC/whole Context/BindExit、原 EXIT219 字节、完整
bitmap/full W strict `3Y>2W`、全部 canonical PoP keys 对原字节 FastAggregateVerify。
完整密码学成功后要求 target>floor，否则 NO_ADVANCE/零 receipt/无写。成功保留
全部已观察 QC1 与冲突资料，更新 floor/latestTC；不把换轮当清锁。

QC1 先复制有界全 raw，严格旧 DecodeQC1、whole seven-field Context、BindPrepare
并核对原 PREPARE251/value，旧完整 Tally strict `3Y>2W`，按位图选已验证 keys 用
原 verifier 对 **原 PREPARE251** FastAggregateVerify。原 PrepareID 来自旧 binding，
不预哈希再签，不复制签名算法。完整 crypto 后按顺序检查：

1. view>floor 拒绝 FUTURE_QC1，不进入 view、不发明 future cache。
2. 尚无 observed QC1，保存其完整 raw/PrepareID/view/blockHash；view0 可编码仍只
   是语法及给定集合上的观察，不新增可信初始 view。
3. 先查每个本映像已接受 view 的第一份完整 QC1 proof/PrepareID。有界表在 live
   路径仅由已 ACK 的追加更新；Open 从全部完整重验且建立本次 Sync 边界的记录
   重建，不能证明这些记录曾获原 Append ACK，也不制造原 live receipt。最多
   256 records，不被更高 observedView 或 TC 清除；此重建不证明既有 known HALT
   可解除，也不授权签票。
4. 该 view 已保存且 same canonical PrepareID，拒绝 NO_ADVANCE；即便有另一份
   合法 signer bitmap/聚合证明也不追加，不替换第一份 raw。
5. 该 view 已保存但 canonical PrepareID 不同：完整验证两份 proof，原子追加
   kind3，保留最高 observed QC1，保存 ConflictA=该 view 第一份 raw、ConflictB=
   新 raw，发布 Halted=true。这项检查先于 lower-view 拒绝，不能丢掉旧已知 view
   的冲突；冲突 view 可以小于最高 observedView。
   Append 成功仍返回历史 ACK receipt；之后所有 Observe 拒绝 HALTED。无效外部
   数据不触发 halt，不罚没、不回写链、不清第一证明、不声称区块合法或作恶责任。
6. 该 view 从未保存且 view<observedView，拒绝 NO_ADVANCE；新的 higher view 保存
   第一份完整 proof 并更新最高 observed，保留 floor/latestTC/全部旧已知 view。

这里只检测本映像曾实际保存 view 的双证明，不声称覆盖全网络或未保存历史。

Halted 的 Snapshot/ReplayRecords 可读有限本地事实。terminal 不能由公开 bool
设置或解除，没有恢复签票/known HALT/反回滚授权。Close 和 poison 规则仍适用。

## 4. 一次真实 Append 与完整重放

Open 固定旧 bootstrap 校验/PoP/full Snapshot，再新域、真实 durablelog.Open，
无目录创建、改权限、尾修复或好前缀。完整给定初态必须匹配已有 Header。

每次 Observe 在 mutex 下验证完整证明和上述转换；next image、records、payload、
receipt、序号及预期摘要全部在 Append 前构造。预算不足 LOG_LIMIT 且无写/发布。
预期 digest 精确旧 `SFDREC01`+u16LE1+u64LE sequence+previous32+u32LE length+payload
的 SHA256；首 previous 是完整固定 Header138 的 SHA256，随后是上个 record digest。
真实唯一 Append 返回后核对 opaque ACK sequence、全 payload、digest 全部相等，
才一次发布 private state 指针。没有 Append 后可能失败的 live Commit；关联失败
APPEND_RECEIPT poison/零新 receipt/no publish，即使文件可能已经完整写入。
仅 exact old ErrLimits 是已知 pre-I/O 可继续的拒绝；未知/混合/guard/写/Sync 错误
全部 poison，同 core 的 Snapshot/Replay/Observe 拒绝。Close 仍释放并 shared closed。
过去 receipt 只保留历史 ACK，不授权后续动作。

新层 preallocation 不消除旧 receipt.Payload() 输出复制及 durablelog Sync 后的
Record 分配；不承诺 Go OOM/任意进程故障全栈原子保证。

Open 每 record 顺序固定：真实 old log 先验证全部 outer header/hash/连续序列；新层
再次检查 sequence=i+1；若前 image 已 Halted，任何额外 record REPLAY_TERMINAL；
然后严格 payload domain/version/kind/length/cap，失败 REPLAY_FRAME。

- kind1：完整 TC crypto，然后 strict target>floor，保留 QC1。
- kind2：完整 QC1 crypto，再 FUTURE_QC1/低 view/same ID 条件。若同 view 不同 ID，
  拒绝 REPLAY_CONFLICT_REQUIRED，不能以单证明 kind2 暗自写 terminal。
- kind3：完整验证 A 后完整验证 B，再检查 A.view 必须有曾实际保存的 first proof
  CONFLICT_ORDER；A 必须 exact 该 view first raw CONFLICT_STORED；B.view 必须等于
  A.view CONFLICT_VIEW；两 canonical PrepareID 必须不同 CONFLICT_SAME。历史 first
  proof 已满足 view<=floor。保留最高 observed，通过才发布 terminal 私有重放 image。

crypto 错误先于这些关系条件；任何 failure 整 Open 返回 nil，不发布任何前缀、
不截断/改权限/修复。重开每条完整证明重新验证，不从 replay 构造原 live ACK。

## 5. 完整投影与固定失败

ProofStateView **25 fields**：Context、Namespace[32]、JournalID[32]、MemberCount u64、
TotalWeight string、ViewFloor u64、LatestTC []byte、ObservedQC1 []byte、
ObservedPrepareID[32]、ObservedView u64、ObservedBlockHash[32]、ConflictA []byte、
ConflictB []byte、Halted bool、Sequence u64、RecordDigest[32]、Meaning、Trust、
LocalDurable、CryptographicMatch、HistoryAuthenticated、BlockValidated、SigningAuthorized、
Finalized、FundsAuthorized。初所有 raw/ID/view/block/conflict/digest 空或零。
Meaning=`development_consensus_proof_state`、Trust=`unverified_given_history`、
LocalDurable=true、CryptographicMatch=(Sequence>0)，最后五项恒 false。
Halted 只是本映像停止接受 received proof 的事实，不是 signing permission。

ProofEntryView **3 fields**：Kind uint8、Payload []byte（完整新 append payload）、
Image ProofStateView（该 record 后的完整映像）。live Image.Meaning=
`development_consensus_proof_append_receipt`；独立 ProofReplayView 的 Image.Meaning=
`development_consensus_proof_replay_view`。除 Meaning 外同一 record 的 live/replay
字段一致，所有 slices 每次复制；零 ProofReceipt.View 返回全零及 RECEIPT。

复用原 Error type，Error() 固定 `timeoutjournal: `+Code，无路径/provider/raw 内容。
bootstrap/log/invalid handle 分类原样复用；TC 验证错误原样。QC1 decoder 的 certwire
错误 QC1_<code>，contextwire 错误 QC1_PREPARE_<code>，bitmap/Borsh 为 BITMAP_<code>，
binding BIND_<code>/BIND_INTERNAL；QUORUM、BLS_<code>、DECODE_INTERNAL、FUTURE_QC1、
NO_ADVANCE、HALTED、CONFLICT_ORDER/STORED/VIEW/SAME、APPEND_RECEIPT。
重放验证/转换错误均加 REPLAY_，特殊 REPLAY_SEQUENCE/FRAME/TERMINAL/CONFLICT_REQUIRED
如上。unknown 保留 fixed internal code，失败为零输出，不给未确认证明 fake receipt。

## 6. 有界验收与仍未完成

新 Linux tests 只运行 `^TestProofJournal`，由 CONSENSUS_PROOF_JOURNAL_VECTORS 读取
独立冻结资料，完整比较新域/header/frame/image/live/replay及失败无写。真实文件
覆盖 TC 保留 QC1、future、same-ID不同proof、双proof terminal、坏重放、复制/
普通并发/预算/poison，0700/euid fixture 必须实测。子进程真实全映像 ACK→SIGKILL→
重开比较 full TC/QC1/conflict/seq/digest，辅助 test 父 skip 不算独立验收通过。
作者只格式化，根执行唯一新 vet/build/Linux，旧全部候选来源与同版 suite 不重跑。

这没有认证历史集合、验证区块内容/父子执行、设置 protocol lock/Safe1、建立
TC view-entry/STATUS/timer/签票/提交或生产网络。known HALT/新鲜性/反回滚/克隆/
fencing、完整 F1/F7 恢复、物理断电/真实磁盘异常、race、钱包及资金、其他平台与
专业审查均未完成；有效证明和本地 hash 链不能消除这些门槛。
