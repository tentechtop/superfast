# 单密钥、单上下文同步意图日志候选

状态 `draft 0.1.0`。本包复用 `safetyrecord` 的规范记录和 `durablelog` 的实际同步文件追加，实现一个固定共识 keyID、固定完整七字段 Context 的本地观察日志。它不实现完整恢复状态机、共识、签名、签名器独占、可信历史或钱包资金权限；不接节点运行入口。Linux 是当前底层文件组件唯一开放的平台，Android/iOS 宿主、挂起恢复、专业审查与完整 F1–F8 冻结继续待完成，Windows 交付取消决定保持。

依据：[Recovery R01–R12](../../../../docs/protocol-freeze/recovery-contract.md)、[同步文件候选](../../../../docs/protocol-freeze/durable-log-candidate.md)及根 AGENTS §7.1。测试命令与实际平台结果由工作批次证据另记，本文不预填通过。

## API 与本地观察

```go
type PrefixConstraint struct {
    Sequence uint64
    Digest [32]byte
}

Open(directory, name string, keyID [32]byte,
    context contextwire.Context, limits durablelog.Limits,
    prefix *PrefixConstraint) (*Store, error)
(*Store).AppendIntent(rawPreimage []byte) (durablelog.Receipt, error)
(*Store).Halt(reason safetyrecord.HaltReason) (durablelog.Receipt, error)
(*Store).UnverifiedState() (UnverifiedState, error)
(*Store).ReplayRecords() ([]durablelog.Record, error)
(*Store).Close() error
```

`directory` 与文件须满足原 durablelog 的可信稳定私有目录、无 symlink、单链接、owner/type/mode 与同 inode 排他锁要求；本包不创建目录、不调整权限、修复、裁剪、迁移或轮转文件。复制 `Store` 仍共享私有状态指针、同一 mutex、文件锁、closed 和 poison，不产生另一个串行边界。`UnverifiedState` 返回复制的 keyID、Context、命题原始字节、exitedBelow、显式 HALT、最后记录 sequence/digest；这些字段只描述当前本地记录，不输出 `CanSign`、`votingEnabled` 或其他权限。零句柄、关闭或 poison 后的使用返回错误。

所有事件通过 safetyrecord 唯一编码入口保存，无 JSON 回退。本包不另定线格式；文件 Header 与 frame 继续由 durablelog 编码。底层 Header 的 networkID、完整 chainIDLE、genesisHash 取自 Context，journalID 精确为：

```text
SHA256(raw ASCII "SFSAFETYJOURNAL01" || canonical safetyrecord Bind bytes)
```

Bind 是 `243` 字节，包含记录域、版本、kind、完整 Context 与 keyID；命名空间是本地候选格式域。SHA256 绑定这些精确字节，不证明 keyID 的真实注册、历史生效、权属、质押或新鲜性。Context 包含 networkID、完整 256 位 chainIDLE、genesisHash、height、rulesDigest、setDigest、parentHash，任何字段不同都属于另一命名空间。

Open 先完整校验底层 Header/hash 链/精确 EOF，再重放全部记录语义。第一条必须逐字节等于预期 Bind；第二条 Bind、未知记录、坏事件、重复命题、冲突、违反退出边界或 HALT 后事件均拒绝整个 Open，保留原文件，不跳过或挑出较宽松子集。没有记录且没有 prefix 时，仅同步追加第一条 Bind 后才返回 Store；Bind 的重放也不构造以前或新的 Append receipt。

## 命题、退出边界与同步顺序

AppendIntent 只接受已有 contextwire 的完整规范 PREPARE、COMMIT 或 EXIT 原始 preimage，全部 Context 字段必须等于绑定值。PREPARE 与 COMMIT 按 `(purpose, view)` 分别唯一；同原始字节返回 `ErrAlreadyRecorded` 和零 receipt，不追加。相同 slot 不同规范字节返回 `ErrConflict`，不追加、不替换、不自动 HALT。不同阶段可以记录不同块；COMMIT 不要求本机已经记录 PREPARE。这些是记录器的范围，不是 Safe1、第二票前置或锁校验。

EXIT 保存完整规范字节，并令 `exitedBelow = max(previous, targetView)`。每个 target 的相同 EXIT 拒绝重复追加；较低新 target 可以记录，但不降低边界。新的 PREPARE/COMMIT view 严格低于 exitedBelow 时返回 `ErrExited`，等于边界可以记。已存在的相同命题在退出后仍只返回 `ErrAlreadyRecorded`，没有新写入或新 receipt。零 target 与 `u64` 最大 target 按现有语法载体保留，不能推定它们是合法共识出口或入口。

写操作都在同一 mutex 内：完整验证并复制 preview → 统一编码 → 底层完整 Write/Sync 与实际 receipt → 检查 receipt 的 sequence 和 payload 绑定 → 更新本地观察。preview、写开始或普通 Write 返回不更新状态。任何底层 Append 返回错误均使当前 Store poison；即使底层在错误返回前完整保存了事件，也不返回 receipt、不应用 preview、不重试另一个内容。已知在写前被底层预算拒绝时，本适配器仍保守停用当前 Store；预算不是许可静默清理旧安全记录。编码、上下文、重复、冲突和退出拒绝发生在 Append 之前，实例继续可观察。

底层 receipt 由私有状态构造；本包不提供从重放 Record、bool 或外部字段制造成功 receipt 的入口。同步成功 receipt 的 sequence/payload 不对应本次请求时，也 poison 并返回零 receipt。ReplayRecords 只是已打开日志的复制资料，不能授权新签名或补造此前未知完成请求的确认。调用期间不得并发修改传入 slice 或 prefix；完成复制后的内容不受后续修改影响。

## 显式 HALT 与宿主事实

Halt 是本地调用方明确提出的操作，原因只接受 safetyrecord 的 I/O、rollback、history-gap、fence-loss、operator-stop 五个非秘密枚举；库不判断原因事实是否真实。只有该事件同步保存成功才将当前观察设为 Halted。之后的新 Intent 一律拒绝；相同原因重复 Halt 返回 `ErrAlreadyRecorded` 和零 receipt，其他原因不能覆盖原原因。重开完整 HALT 仍保留 terminal 状态，不提供 Reset。任何 on-disk HALT 后事件都是非法映像，Open 拒绝。

不可信网络或 API 参数引起的错误不会自动写 HALT，避免把输入拒绝变成停用事实。Halt 追加失败仍可能有完整 HALT 落盘，当前实例 poison，不宣称 HALT 已获原请求确认；完整重开可观察这条记录，不能补造原 receipt。

已知 I/O 未知完成、回滚、克隆、历史缺口或 fencing 丢失等宿主事实不能靠 Close/Open 清除。若它们未完整写入本文件，单靠本日志无法在重启后识别，宿主必须保留并核验它们；未建立可靠宿主前置时不能启用签名器。成功 Open 或 Halted=false 绝不证明这些前置成立。

## 调用方 prefix 的准确限制

可选 PrefixConstraint 是未经本包认证的调用方观察，只声明“此 sequence 的 digest 应包含在当前已有日志中”。Sequence 必须至少为 1；不存在的 constrained 文件在只读 Lstat 预检查时拒绝，不创建 Header。存在文件完整重放后核对 record sequence 与 digest，缺失或不一致返回 `ErrPrefix`；此时不追加 Bind、不修改日志内容。旧的已包含 prefix 也可以通过，约束不要求它是最后一条。

Lstat 不提供对抗路径替换的原子 fencing，它沿用底层“可信、整个操作期间不被移除或替换的路径”前提。恶意同 UID、跨目录/设备同 key、完整日志和本地元数据一起回滚不受此检查保护。没有外部可信新鲜性时，nil prefix 或同时回滚的旧 prefix 都可以接受自洽旧日志；这必须保留为明确安全前提缺失，不能记为完整防回滚通过。constraint 的身份、来源、保存独立性和时效均未认证。

## 未完成的完整恢复与签名前置

当前包只覆盖唯一原始命题的本地记录、退出下界、显式 terminal marker、串行同步与可观察 prefix 矛盾拒绝。它没有入口、floor、Safe1、持久安全锁、QC 验证、FinalProof、真实签名历史、outbox、sign-time 重核、账本根/appliedHead、原子经济效果、旧集合历史或规则转换；也不处理签名产生后 outbox 前崩溃的责任。文件锁只约束同 inode 的合作写者，不是全局 key 独占。

完整 Recovery R05 的第二票锁与原 QC1、R06 的真实签前重核、R07–R09 的签名/outbox/入口，以及 R10–R16 的可信历史、账本/发布/转换恢复仍须在集中冻结和适用原生/安全审查完成后实现。多个独立文件的同步不能冒充完整安全映像或跨文件原子提交。本候选不能接入共识新票、出块或钱包资金执行作为许可依据。
