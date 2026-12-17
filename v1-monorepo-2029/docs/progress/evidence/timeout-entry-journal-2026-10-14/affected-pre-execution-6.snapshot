# F1/F7 真实 TC 到本地单调 view-floor 日志候选

版本 `0.1.0`，draft，M0.04，2026-10-14。独立模块
`tests/protocol/timeout-journal-candidate` 组合旧 contextbinding、certwire、
quorumbitmap、BLS PoP verifier 与 Linux durablelog，不改旧实现、生产入口或依赖。
它真实验证给定集合上的完整 TC 并同步保存，然后发布本地 view-floor；**不签票、
不构造本机 EXIT 意图、不清锁、不推进高度、不授权恢复签名或资金**。
给定历史成员/权重/Context 仍未经历史认证，不完成完整 F1/F7 门槛。

## 1. 最小接口与固定集合

```go
type Member struct {
  ID, KeyID quorumbitmap.ID
  Weight *big.Int
  PublicKey [48]byte
  PoP [96]byte
}
type Bootstrap struct {
  Namespace [32]byte
  Context contextwire.Context
  Members []Member
}
Open(directory,name string,bootstrap Bootstrap,limits durablelog.Limits)(*Journal,error)
DefaultLimits() durablelog.Limits
(*Journal).AdvanceWithTC(rawTC []byte)(Receipt,error)
(*Journal).Snapshot()(StateView,error)
(*Journal).ReplayRecords()([]ReplayView,error)
(*Journal).Close()error
(Receipt).View()(EntryView,error)
```

Namespace 非零，完整 Context 七字段沿用旧 codec（含完整 uint256 ChainIDLE）。
成员数 1..4096，Weight 正且至多 256 bits；复制 Weight 与全部输入。ID、KeyID
及 canonical PublicKey 各自全表唯一。KeyID 只是 supplied opaque 标识，不增加
注册关系或要求它等于别的派生 ID。Context/ID 为零仍只是语法；有效 PoP/曲线
规则沿用旧 verifier。全部 supplied 成员，包括 TC 未签名者，都验证标准 PoP，
按 ID 字节升序建立旧 Snapshot。完整 W 不从在线数、TC 中人数或位图缩减。

MaxMembers=4096 与 MaxRecords=256 是本地资源预算，不是协议验证者人数上限。
DefaultLimits 沿用旧 durablelog 默认，仅将 MaxRecords 收紧为 256；Open 所给
MaxRecords 须 1..256，payload/log bytes 只允许旧默认范围内正值收紧。
固定证书工具预算 MaxCertificateBytes=844、MaxBitmapWireBytes=516 覆盖全部
4096 成员；真实 TC 由完整 Snapshot 确定大小 332+ceil(N/8)，最大 844 字节。
844/516 是本模块从 4096 成员推导的 TC/bitmap 工作预算，22+844=866 是新
append payload 的最大长度；它们区别于旧 certwire 的 33528/16388 通用工具硬帽，
不是新的网络证书格式或协议人数限制。
不接受外部 verifier/store/verified bool、成员剪裁或重载集合/高度/规则的入口。
复制 Journal 共用一个 private core、mutex、closed/poison 状态。

## 2. 唯一 bootstrap 域与持久 frame

canonical bootstrap 为 **248+240\*N** 字节，顺序固定：ASCII8 `SFCTBOOT`、u16LE
格式 1、u16LE 固定套件 1、Namespace[32]、Context200、u32LE N、每排序 member240。
Context200 精确旧顺序：NetworkID32、ChainIDLE32、GenesisHash32、Height u64LE、
RulesDigest32、SetDigest32、ParentHash32。member240 为 ID32、KeyID32、WeightLE25632、
PublicKey48、PoP96。JournalID=SHA256(完整 canonical bootstrap)，不替代历史认证。
旧 durablelog.Header 使用完整给定网络三元组和这个 JournalID；排列等价不改变
域，任一 namespace/Context/member 字段变化不匹配旧文件。

每次追加 payload 为 **22+完整 TC length** 字节：ASCII8 `SFCTAPP1`、u16LE 1、
targetView u64LE、tcLength u32LE、完整旧 TC bytes。target 必须等于其中 EXIT 的
TargetView，并严格大于当前 floor；初始 floor=0。合法 target 可以跳到 MaxUint64，
没有 +1 回绕。重复/较低 target 无新追加、无新 receipt。没有签名、JSON、hash
或“本机已退出”布尔代替原 TC，未调用 safetylog.AppendIntent。

## 3. 真验证、同步及重放顺序

Open：namespace → 成员数量/Weight/三重去重 → 本地 limits → 全 PoP → 完整旧
Snapshot → canonical 域 → 真实 durablelog.Open → 全记录重放。文件以旧私有目录/
权限/inode/flock/Sync 契约打开；不建目录、不改权限、不修复/截断或选择好前缀。

Advance 在 shared mutex 下先检查可用状态、预算并复制 rawTC，再严格旧 DecodeTC；
从原 TC 中取完整 EXIT219 bytes，用旧 contextbinding.BindExit 比较完整七域并
取得旧 EXIT ID；旧 Tally 检查完整 bitmap/去重/全 W 严格 `3Y>2W`；使用全部已
验证 PoP 的 canonical keys，按位图精确选择，用原标准 verifier 对**原 EXIT219
共同字节**做 FastAggregateVerify。没有预哈希、新消息域或 STATUS 聚合替身。
完整密码学匹配之后才检查 target>current floor。

新 state、record slice、raw/frame、receipt 内容全部在 Append 前分配。检查原
log payload/record/file budgets，写前不足不改变状态。真实 Append 成功后必须
核对其 opaque receipt 的 Sequence=old+1、Payload=精确 frame，并成功取得 Digest；
任何 receipt 异常/mismatch poison，零新 receipt、零 view-floor 发布，即使完整
文件可能已写入。全部关联通过才填入已预分配 data 的 Digest 并一次发布指针。
旧 receipt.Payload() 的复制分配与 durablelog 同步后内部 Record 分配仍存在；
不得把新层预分配解释为全栈零后分配/OOM/任意进程故障保证。

Append 只有准确等于 ErrLimits 才是已知写前资源拒绝；其余 I/O/guard/混合/未知
错误 poison，当前 Snapshot/ReplayRecords/Advance 均拒绝。Close 仍可释放，先
标记 shared closed。过去 live receipt 只保留过去 ACK 事实，不许可新操作。

Open 每记录先检查完整外层序列和 payload 域/版本/长度；再完整重验内部 TC 的
decode/context/binding/tally/聚合签名，成功后才比较 frame target 与真实 EXIT
TargetView（一致性失败 REPLAY_TARGET），最后检查 target 严格大于前 floor
（失败 REPLAY_NO_ADVANCE）。任何内部 TC 验证错误先于上述 target 比较。从 floor0
顺序构建 private state；任一失败返回 nil Journal 且整 Open 拒绝，不发布前缀。
完整文件重开重新验证密码学，但只返回 replay view，不制造原 Append ACK。

## 4. 公开观察字段、固定失败

StateView 精确字段：Context、Namespace[32]、JournalID[32]、MemberCount u64、
TotalWeight decimal string、ViewFloor u64、Sequence u64、RecordDigest[32]、LatestTC、
Meaning=`development_timeout_state`、Trust=`unverified_given_history`、LocalDurable=true、
CryptographicMatch=(Sequence>0)、HistoryAuthenticated/SigningAuthorized/Finalized/FundsAuthorized
恒 false。初始 floor/sequence/digest 为零，LatestTC 为空；初始 false 仅表示无 latest
TC，不否认全部 bootstrap PoP 已验证。Digest 是最近完整 record digest，不是初始头摘要。

EntryView/独立类型 ReplayView 精确字段：Context、Namespace、JournalID、TargetView、
Sequence、RecordDigest、TC、ExitBytes、ExitID[32]、TotalWeight/SelectedWeight strings、
SignerCount u64、Meaning、Trust、LocalDurable/CryptographicMatch=true，四项历史/授权/
最终性/资金 false。live Meaning=`development_timeout_append_receipt`，replay Meaning=
`development_timeout_replay_view`。只有 opaque live Receipt 可输出 EntryView；零
receipt 返回零和 RECEIPT。每次访问的全部 slices 独立复制，其余为值/不可变字串。
ReplayRecords 的完整有界记录只描述本次重放/本地存储，没有正向安全权限。

Error 只有 Code；Error()=`timeoutjournal: `+Code，不含路径、签名、provider 文本。
固定分类及对应 precedence 如上：NAMESPACE、MEMBERS、WEIGHT、DUPLICATE_ID、
DUPLICATE_KEY_ID、DUPLICATE_PUBLIC_KEY、LOCAL_LIMIT、POP_<旧 verify.Code>、
SET_<旧 bitmap.Code>、BOOTSTRAP_INTERNAL；JOURNAL、CLOSED、POISONED、RECEIPT；
TC_<旧 certwire.Code>、TC_EXIT_<旧 contextwire.Code>、BITMAP_<旧 bitmap/Borsh.Code>、
DECODE_INTERNAL、BIND_<旧 binding.Code>、BIND_INTERNAL、QUORUM、BLS_<旧 verify.Code>、
NO_ADVANCE；LOG_UNSUPPORTED/LIMIT/PATH/LOCKED/HEADER/CORRUPT/IO/CLOSED/POISONED/INTERNAL；
APPEND_RECEIPT。重放 payload 形状错误 REPLAY_FRAME，序号错误 REPLAY_SEQUENCE，
frame target 与 EXIT target 不同 REPLAY_TARGET，其余验证/target 错误加 REPLAY_ 前缀。
失败为整个零输出，不改变 floor/sequence/历史或输出本机意图。

## 5. 需求、验证及仍未闭合

新 Linux 消费者从 TIMEOUT_JOURNAL_VECTORS 独立固定资料完整核对 bootstrap/文件/
视图/拒绝：原 PoP/全 W/TC+EXIT 原字节真实验签、strict target、坏尾/错域/错签名、
拒绝无写、预算、复制及普通并发。子进程实际 durable ACK→SIGKILL→Open 对比完整
floor/sequence/digest/latest TC。作者只格式化；根唯一运行新 vet/build/Linux tests。
旧 BLS/cert/bitmap/日志套件同版通过项不重复，不用 mock 代替新真实文件场景。

公开测试标量/曲线资料不涉及真实秘密。LocalDurable/CryptographicMatch 是有限
事实，不认证历史集合/stake/context；完整 F1 安全/活性、trusted History、锁/
本机 EXIT 责任、known HALT、新鲜性/反回滚/克隆/fencing、物理断电/磁盘异常、
原生 timer/签票/网络/生产出块、钱包资金、其他平台和专业审查均未完成。
