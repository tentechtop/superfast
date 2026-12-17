# 完整签名开发账户持久提交衔接候选

版本 `0.1.0`，draft，F2/F3/F7/F8 / M0.04，2026-10-14。
新实现位于独立 `tests/protocol/account-signed-journal-candidate`，复用旧
account-execution-candidate、account-proof-candidate、accountledger、durablelog
和 accountjournal 的纯 DevelopmentBootstrapID。原生产入口、旧模块及其依赖
保持边界。本候选把完整已签 envelope 与候选 TxID 存入**单一同步日志**，没有
unsigned 副日志、第二余额文件、真实密钥、生产 RPC 或资金授权。

## 1. 固定接口与事实类型

```go
OpenDevelopment(directory, name string, namespace [32]byte,
  given accountledger.DevelopmentState, limits durablelog.Limits) (*Store, error)
(*Store).SubmitEnvelope(envelope []byte) (Receipt, error)
(*Store).LookupEnvelope(envelope []byte) (ReplayView, bool, error)
(*Store).Snapshot() (StateView, error)
(*Store).Close() error
(Receipt).View() (SubmissionView, error)
```

Store 包装复制共享同一私有 core/mutex/state/closed/poison。没有 public Prepared、
外部 store、Match、verifier、callback、approved/verified 布尔值，也没有改变
scope/parameters/高度的入口。完整 envelope 固定使用旧 proof.DefaultLimits 的
398 字节预算，调用期间不得并发写输入 slice，完成后无 caller-owned alias。

StateView 精确字段为 Scope、Parameters、Accounts（地址排序独立复制）、
FeeTotalLE、Revision、Namespace[32]、BaseBootstrapID[32]、JournalID[32]、Meaning、
Trust、LocalDurable、Finalized、ProductionAccepted、FundsAuthorized。Meaning
固定 `development_signed_journal_state`，Trust 固定
`unverified_development_state`；LocalDurable=true 仅指本实例的本地同步边界，
后三项 false。初态未认证，StateView **不**提供 CryptographicMatch 标记。

SubmissionView 与不同类型 ReplayView 均含完整 19 个字段：Envelope、Raw、
CandidateTxID[32]、PublicKey[65]、SigningDigest[32]、Scope、Parameters、SenderAfter、
RecipientAfter、FeeDebitLE[32]、FeeTotalLE[32]、Revision、Meaning、Trust、LocalDurable、
CryptographicMatch、Finalized、ProductionAccepted、FundsAuthorized。Envelope/Raw
每次独立复制，其余都是值。live Meaning=`development_signed_append_receipt`，
查询 Meaning=`development_signed_replay_view`。Trust 固定 given/unverified，
LocalDurable 与 CryptographicMatch 为 true 只记录本地同步/完整字节主体匹配；
不认证初始资金，不把失败或未最终确认的链上操作报成成功，后三项恒 false。

只有本实例真实 Append 成功返回的 opaque Receipt 可以产生 SubmissionView。
重开/查询不补造原 Append receipt。零 Receipt.View 返回全零与 RECEIPT；已有
receipt 在关闭/poison 后只保留过去 ACK 事实，不能充当当前安全状态或新授权。

CandidateTxID 完全沿用旧 accountproof 完整 envelope 域及 Keccak 定义，不新增
交易 ID 算法。索引先通过旧 VerifyEnvelope 获取真实候选 ID，再逐字节比较完整
envelope。Lookup 未命中返回全零、false、nil；相同 ID 与不同 bytes 拒绝
TXID_COLLISION。重复原完整 envelope 的 Submit 返回 DUPLICATE_ENVELOPE，不
再次扣费、消费 nonce 或追加；通过 Lookup 读取原开发资料。相同 nonce 的不同
有效签名字节不能靠新 ID 绕过旧账务序列检查。

## 2. 唯一日志域和精确 payload

初始化先用旧 accountledger 完整检查、复制并取得地址排序的 owned bootstrap。
不保留 given.Accounts slice。把相同 owned Scope/Parameters/Accounts/FeeTotalLE
交给纯 `accountjournal.DevelopmentBootstrapID(namespace,given)` 获取 BaseBootstrapID。
它复用已固定 `SFACTBT1/u16v1/namespace/完整网络/规则/高度/全部参数/费用/排序
账户全部字段` 的 `310+70*N` 载体与 SHA256，不重新抄写该算法。namespace 非零。

本 signed 日志 JournalID 精确为 **SHA256(ASCII8 `SFASJID1` + u16LE 格式版本 1 +
u16LE 固定 accountproof.SignatureSuite 1 + BaseBootstrapID[32])**，输入固定 44 字节。
签名套件显式绑定，不从文件或调用者传入兼容模式。旧 durablelog.Header 使用相同网络
三元组及这个新 JournalID，不能把 unsigned 日志当成 signed 日志打开。
重新打开必须传入相同完整 bootstrap；账户输入排序不同但内容等价仍匹配。
初态及全日志一起替换或回滚不能由这两个 hash 认证或检出。

每条 durablelog payload 为 **54+完整 envelopeLength** 字节：

| 偏移    | 内容                                                          |
| ------- | ------------------------------------------------------------- |
| 0–7     | ASCII8 `SFASAPP1`                                             |
| 8–9     | u16LE 格式版本 1                                              |
| 10–17   | u64LE Revision，首条 1，之后严格加一                          |
| 18–49   | CandidateTxID[32]，必须等于重验 envelope 的旧 proof 候选 ID   |
| 50–53   | u32LE envelopeLength                                          |
| 54–末尾 | 完整、精确的旧签名 envelope，含完整 unsigned raw 和 signature |

transfer payload 为 452 字节，close 为 420 字节。外层 durablelog sequence 必须
等于 Revision。只接受 exact payload/完整 EOF；未知域/版本、长度不符、半帧、
尾部、多余 bytes、跳 revision 或 ID 篡改拒绝。完整 envelope 的密码学/账户
错误保持独立分类，不用 JSON、raw-only 摘要、服务端 bool 或旧 receipt 代替。

## 3. shadow-before-IO 与重新验签重放

Submit 在 shared mutex 下依次检查 Store 健康、398 预算并复制、旧 VerifyEnvelope
完整验证、候选 ID/完整 envelope 的重复与碰撞、wrapper revision 是否可前进。
然后从当前 owned snapshot 创建私有旧 DevelopmentExecutor，完整
PrepareEnvelope → Inspect → CommitEnvelope，核对 inspect/receipt 的完整
envelope/raw、候选 ID、公钥、SigningDigest、本次 Scope/Parameters 关联，取得
新 snapshot。全部签名与账户算法仅调用旧实现，无外部 verifier 或另一份资金
规则。本次 shadow revision 从 0 到 1；对外 Revision 使用日志严格全局序列。

下一 state、snapshot、完整查询索引、envelope/raw、frame 和 receipt 的本层数据
全部在 I/O 前预分配并检查完成。载荷/条数/总日志字节预算失败无 I/O、不 poison。
实际 durablelog.Append 完成完整写、File.Sync 和 guard 并返回 nil error 后，本层
仅一次发布下一 private state 指针并返回预建 opaque receipt；不再调用可能失败
的 Commit/Verify，不另写余额或读取变化后的状态补上下文。

Append 错误只有**准确等于**旧 durablelog.ErrLimits 才是已确认写前资源拒绝，
其余未知/混合/guard/stat/write/sync 错误均 poison；后续 Submit/Lookup/Snapshot
不返回成功。Close 仍可释放资源，shared closed 在底层关闭前标记，复制包装
不能绕过。旧 durablelog 自身同步后 Record 分配/OOM 仍存在，本层预分配不
扩展成全依赖栈、进程或设备绝无同步后失败的承诺。

Open 按相同 bootstrap 打开并完整同步校验单一日志后，从初态逐条执行：payload
精确格式 → 严格 Revision/外序列 → 旧完整 VerifyEnvelope → stored ID 匹配 →
重复/碰撞 → 私有完整 executor shadow 验签与账务。任何错误拒绝整个 Open、
返回 nil Store 并关闭；不发布有效前缀、不截断、修复、改权限或跳过坏尾。
重新验证后只能生成 replay view，不补造过去失败 Append 的成功 ACK。

## 4. 固定失败与验证范围

Error 只有 Code，Error()=`accountsignedjournal: `+Code，无路径、provider 文本、
原始输入、签名或堆栈。所有失败返回整个零值。

- STORE、CLOSED、POISONED、RECEIPT、NAMESPACE。
- BOOTSTRAP_<旧 ledger.Code> / BOOTSTRAP_INTERNAL。
- ENVELOPE_LIMIT、PROOF_<旧 proof.Code>、DUPLICATE_ENVELOPE、TXID_COLLISION、
  REVISION_EXHAUSTED、EXECUTION_<旧 executor.Code>、SHADOW_INTERNAL。
- LOG_UNSUPPORTED、LOG_LIMIT、LOG_PATH、LOG_LOCKED、LOG_HEADER、LOG_CORRUPT、
  LOG_IO、LOG_CLOSED、LOG_POISONED、LOG_INTERNAL。
- REPLAY_FRAME、REPLAY_REVISION、REPLAY_TXID、REPLAY_DUPLICATE、
  REPLAY_TXID_COLLISION、REPLAY_PROOF_<code>、REPLAY_EXECUTION_<code>、REPLAY_INTERNAL。

Open 优先 namespace/bootstrap → log 参数/路径/文件 → 上述完整逐条重放。
Submit/Lookup 先可用状态，再 envelope 预算/旧 proof；Submit 再重复/revision/
shadow/写前资源预算/Append。拒绝不发布、不扣费、不消费 nonce，不用旧记录
制造新 receipt。日志预算仅为本地开发上限，不作为链的账户/验证者数量规则。

需求对应：新 codec 只实现域/frame，bootstrap/hash/签名/账务复用旧权威候选；
新 journal 私有 mutex 与完整 shadow/一次 publish；独立事实与新 Linux 消费者
对应完整已签文件、状态、费用、反重放、receipt/replay 与 poison/重启边界。
作者只格式化，不运行新旧行为套件；实际命令与结果由根保存，本文件不预填
通过。原旧 crypto/codec/plan/ledger/journal 同版套件不重复作为本批计数。

完整冻结、生产套件、专业、设备本笔签名、可信初态/历史/模拟、共识最终性、
权益/总供应原子状态根、known HALT、新鲜性、反回滚、克隆/fencing、物理断电、
磁盘异常和 Android/iOS 持久化均为独立未完成门槛。LocalDurable 或真实密码学
匹配不能赋予 FundsAuthorized，不将开发已签重放当成真实资金或完整钱包。

## 2026-10-16 只读身份查询

`DevelopmentIdentity(namespace, given)` 返回 `(baseBootstrapID, journalID, error)`，
直接复用既有 `accountjournal.DevelopmentBootstrapID` 的完整给定状态校验／规范化，
再调用本包原 private `signedJournalID`。不打开日志、不写文件、不返回store或receipt；
错误时两个值都为零。原SFASJID1域、签名suite及账务字节均不改变。
节点可据此替换其薄ID适配，具体消费者更新由节点owner另批完成，不能把查询结果当可信状态。
旧公开固定bootstrap的两场景、顺序规范化、namespace绑定、无输入修改及错误零值由新消费者核对；
不重跑旧signed journal／crypto／ledger suite。旧受保护源摘要保留本次共享API变更前的版本。
