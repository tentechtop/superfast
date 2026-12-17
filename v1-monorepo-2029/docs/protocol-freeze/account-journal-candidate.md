# Linux 开发账户事务日志候选

版本 `0.1.0`，draft，F3 / F7 / M0.04，2026-10-14。
这是固定给定初态上的真实 Linux 同步追加与开发账户重放，不是可信账本、资金
授权、共识、生产提交或数据库引擎选型。节点生产入口不引用本模块，旧
`accountledger`、`accountplan`、`accountwire`、`durablelog` 保持原有边界。
本文件先固定完整契约；实际命令、平台与发现由本批证据另记，不预填通过。

## 1. 公开接口与固定范围

```go
OpenDevelopment(directory, name string, namespace [32]byte,
  given accountledger.DevelopmentState, limits durablelog.Limits) (*Store, error)
(*Store).Submit(raw []byte) (Receipt, error)
(*Store).Snapshot() (StateView, error)
(*Store).LookupRaw(raw []byte) (ReplayView, bool, error)
(*Store).Close() error
(Receipt).View() (SubmissionView, error)
```

Store 无公有构造数据，复制 Store 包装共享同一私有 mutex、state、closed 与
poison。没有外部 Store/Prepared/Log、改变规则/高度、资金签名、RPC 或提交
共识区块的入口。namespace 是非零 32 字节本地用途标识，不是可信网络证明。
scope/parameters 在整个文件生命周期固定；重新打开必须提供相同规范初态。
给定账户仍未经认证，全部遵守旧开发账户元数据与本地 65536 账户预算。

StateView 字段为 Scope、Parameters、Accounts（地址字节序排序的 detached
值）、FeeTotalLE、Revision、Namespace、BootstrapID、Meaning、Trust、
LocalDurable、SignatureVerified、Finalized、FundsAuthorized。初始 Revision=0。
Meaning 固定 `development_journal_state`，Trust 固定
`unverified_development_state`，LocalDurable=true；后三个资金/最终性标记
恒为 false。LocalDurable 只指本次实例已完成本地同步边界，不认证给定初态。

SubmissionView 与 ReplayView 都完整包含 Raw、RawID、Revision、SenderAfter、
RecipientAfter、FeeDebitLE、FeeTotalLE、Meaning、Trust、LocalDurable 及上述
三个 false 标记。账户均为 accountplan.Account 值，金额/ID 为固定数组，Raw
每次访问独立复制。SubmissionView.Meaning=`development_append_receipt`；
ReplayView.Meaning=`development_replay_view`。只有本实例实际 Append 成功后
返回的 opaque Receipt 可以产生 SubmissionView；零 Receipt 返回 RECEIPT。
重开/查询不能制造以前的 live receipt。Receipt 在关闭后保留本次 Append 事实，
不因此提供后续操作权限。

RawID 精确为 **SHA256(完整 unsigned raw)**，没有额外域字节，明确不是协议
transaction ID 或已签交易 ID。LookupRaw 只支持完整合法 unsigned raw，未命中
返回整个零 ReplayView、false、nil；命中必须完整逐字节相等，不能只相信哈希。
相同 RawID 而字节不同拒绝 RAW_ID_COLLISION。重复原 raw 的 Submit 返回
DUPLICATE_RAW，不再次扣款、前进序列或追加；可通过 LookupRaw 读取旧开发资料。

## 2. 精确 bootstrap 指纹与 append payload

所有数值是现有测试 carrier 的无符号小端整数，不冻结正式币制或账户位宽。
bootstrap 按以下顺序唯一编码，总长 **310 + 70*N** 字节：

1. ASCII8 `SFACTBT1`、u16LE 版本 1、namespace[32]。
2. NetworkID[32]、ChainIDLE[32]、GenesisHash[32]、RulesDigest[32]、Height u64LE。
3. MinimumBalanceLE[32]、MaxValidSpan u64LE、MaxTxUnits u64LE、TransferUnits
   u64LE、CloseUnits u64LE、UnitPriceLE[32]。
4. FeeTotalLE[32]、AccountCount u32LE。
5. 按 Address[20] 严格字节升序排列的每账户：Address[20]、Category u8、Presence
   u8、BalanceLE[32]、NextNonce u64LE、Generation u64LE。

先用旧 NewDevelopmentStore 完整检查并复制初态，再从它的排序快照编码。
账户排列不同但完整内容等价得到相同指纹；重复地址拒绝。显式 NeverOpened
元数据与未列入 Accounts 的地址并非相同 bootstrap。JournalID = SHA256(完整
bootstrap)。旧 durablelog.Header 精确使用给定网络三元组及该 JournalID。
namespace、规则、高度、每一参数、费用累计和所有账户字段都被绑定。
指纹不认证输入，不能抵抗初态及整个日志同时替换/回滚。

每次 Submit 的 durablelog payload 精确为 **22 + rawLength** 字节：

| 偏移 | 字段 |
| --- | --- |
| 0–7 | ASCII8 `SFACAPP1` |
| 8–9 | u16LE 版本 1 |
| 10–17 | u64LE Revision，首条 1，此后严格加一 |
| 18–21 | u32LE rawLength |
| 22–末尾 | 精确完整旧 accountwire unsigned raw |

payload 为 transfer 339 字节或 close 307 字节。没有 JSON、压缩、签名后缀、
截断接受、迁移或宽松回退。外层使用原 durablelog 同步 frame/序列/摘要契约，
且外层 sequence 必须等于 payload Revision。无领域版本遗漏或额外尾部。

## 3. 提交及重开原子边界

Submit 在同一私有 mutex 下检查可用状态、317 字节预算并复制/完整 decode raw，
再检查重复/碰撞和 wrapper revision 是否可前进。从当前 owned snapshot 创建
独立 shadow accountledger，完整 Prepare → Commit，覆盖计划、费用累计、
账户数与 nonce/代际边界。shadow 的本地 revision 从 0 到 1，仅供内部预计算；
对外 wrapper Revision 使用实际日志严格序列，不依赖重建 shadow 的局部编号。

accountjournal 本层所有 shadow 结果、下一 state、全部账户切片、查询索引、raw/frame 及返回 receipt
资料先分配/检查完成。日志载荷、条数、总文件字节预算在调用 Append 前检查，
预算失败不产生 I/O 且不 poison。调用真实 durablelog.Append；它完成完整写、
File.Sync 与入口 guard 后返回 nil error 才发布下一私有 state 指针并返回 opaque
Receipt。Append 后不调用可能失败的 live Commit，不解析新数据、不分配账户或
历史索引。失败零 Receipt、零发布；shadow 永不暴露。没有用户代码回调。
此预分配要求限定新 accountjournal 层；旧 durablelog 在同步后的既有 Record/
payload 分配仍存在，Go 进程级 OOM/运行时终止不在可返回错误的保证内。不得
据此宣称整个依赖栈或物理设备绝无同步后失败。

旧 durablelog.Append 自身在 File.Sync 后仍有内部 Record/records 分配；本层的
预分配要求不扩展为依赖全栈无后续分配、无 OOM 或任意运行时故障保证。底层未
返回成功时没有本层 receipt；进程故障后按完整重放处理未知结果，不能补造旧 ACK。

任何 Append guard/stat/write/sync 或未知错误使当前 wrapper poison；后续 Submit、
Snapshot 和 LookupRaw 均拒绝成功结果，Close 仍关闭资源。LOG_LIMIT 是已确认
写前拒绝，保留可用状态。复制 Store 无法绕过 closed/poison；Close 在调用底层前
标记 shared closed，无论关闭结果均不能继续读取或提交。

Open 先校验参数/namespace及 bootstrap，再按旧 durablelog.Open 要求打开真实
Linux 私有目录/文件，取得排他锁、严格读完整文件并同步。完整记录从给定初态
顺序重算：精确 payload、版本、长度、Revision、外层序列、重复 raw 和完整
Prepare/Commit 均检查。任一损坏、跳序、重复或不合法输入拒绝整个 Open，返回
nil Store，关闭句柄；不截断、修复、忽略坏尾、更改权限或发布前缀状态。合法
尾部重开只建立本次 replay view，不补造以前失败 Append 的成功 receipt。

## 4. 固定错误及预算语义

Error 只有 Code；Error()=`accountjournal: `+Code，不附带路径、原始字节、账户
内容或底层错误文本。没有异步成功兜底。

- NAMESPACE；BOOTSTRAP_<accountledger.Code> / BOOTSTRAP_INTERNAL。
- STORE（零/无效包装）、CLOSED、POISONED、RECEIPT（零 opaque receipt）。
- RAW_LIMIT、RAW_INVALID、DUPLICATE_RAW、RAW_ID_COLLISION、REVISION_EXHAUSTED。
- LEDGER_<accountledger.Code> / LEDGER_INTERNAL、SHADOW_INTERNAL。
- LOG_UNSUPPORTED、LOG_LIMIT、LOG_PATH、LOG_LOCKED、LOG_HEADER、LOG_CORRUPT、
  LOG_IO、LOG_CLOSED、LOG_POISONED、LOG_INTERNAL。
- REPLAY_FRAME、REPLAY_REVISION、REPLAY_DUPLICATE、REPLAY_RAW_ID_COLLISION、
  REPLAY_LEDGER_<accountledger.Code>、REPLAY_INTERNAL。

Open 的 precedence 为 namespace → bootstrap 检查 → durablelog 参数/路径/文件
检查 → 逐记录重放。Submit/Lookup 先查 wrapper 状态，再查 raw 预算/完整语法。
Submit 接着查重复、revision、完整 shadow、写前资源预算，最后同步 Append。
失败数据始终为整个零值；state 拒绝/资源不足不收费、不消费 nonce、不追加。
durablelog.Limits 保持原正值收紧约束；初态和历史索引另受旧账户上限与日志
MaxRecords/MaxLogBytes 约束。不声称这些本地预算是全网账户或验证者数量上限。

## 5. 需求、验证及尚未通过的门槛

需求对应：完整 bootstrap → codec.go 规范载体；固定初态重放与 shadow-before-IO
→ journal.go；receipt/replay 与复制/poison → 私有 core 和固定视图；完整非法输入、
费用/序列/生命周期及字节期待 → 独立书面契约 Python 资料与新 Linux 消费者。
仅检查新消费者，不将旧 codec/ledger/log 套件重复数量计成本次通过项。

本批实际验证仍待根执行：真实 Linux 文件提交/重开、等价排序/任一字段漂移、
字节资料、重复不收费/不增长、缺失/坏尾/跳序/未知版本、预算写前失败、guard
poison、复制 handle 共用关闭、独立 raw/state、并发及进程终止重开。
AI 静态审查、独立事实来源、实际命令、原生平台和专业批准分别记录。

known HALT、可信宿主、新鲜性/外部单调锚点、完整 F7 恢复、原子状态根/权益/
总供应、签名认证、共识最终性、真实资金和 Android/iOS 持久化仍未通过。
CRC/哈希自洽或 Close → Open 不清除已知不安全状态、不认证历史、不产生资金
授权。物理断电、全日志回滚/克隆、跨设备 fencing、恶意同 UID 和磁盘故障需
另验收。隔离 journal 不能冒充完整区块链或钱包。
