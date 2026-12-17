# Linux 同步追加日志候选

状态：`draft 0.1.0`。这是 F7 的独立磁盘前置候选，不是账本、数据库选型、共识签名器或完整恢复协议。实现只开放 Linux；Android、iOS、Windows 与其他平台返回 `ErrUnsupported`，没有原生平台验收。实际测试结果由本批进度证据记录，本文不预填通过。

依据是 [Recovery 契约 R01–R04、R10–R12](../../../../docs/protocol-freeze/recovery-contract.md)、[统一规范的存储边界](../../../../docs/protocol-v1.md#12-存储同步裁剪与信任)及 [sol 迁移清单](../../../../docs/sol-reuse-review.md)。只读参考 `F:/workSpace2029/sol/solana_golang/database/kv.go` 与 `database/pebble/engine.go` 的窄接口、读值复制和批次分层，没有复制源代码、增加 Pebble 依赖或导入旧链配置、密钥及网络。参考适配器的 `Sync=false` 和可禁用 WAL 不作为本候选的安全提交语义。

## API 与成功边界

```go
type Header struct {
    NetworkID, ChainIDLE, GenesisHash, JournalID [32]byte
}
type Limits struct {
    MaxPayloadBytes uint32
    MaxRecords, MaxLogBytes uint64
}
Open(directory, name string, expected Header, limits Limits) (*Log, error)
(*Log).Append(payload []byte) (Receipt, error)
(*Log).Records() ([]Record, error)
(*Log).Close() error
```

`directory` 必须是已存在、当前 UID 所有的 `0700` 绝对规范路径，所有路径组件都拒绝符号链接；调用方提供单个安全文件名。日志必须是当前 UID 所有的 `0600` 普通文件，硬链接数只能为一。代码不创建目录、不修改权限、不修复或截断已有文件。新建使用 `O_EXCL`，已存在时以 `O_NOFOLLOW` 重开；同一个文件描述符取得非阻塞排他 `flock`，直到关闭描述符才释放锁。文件操作以已固定的目录描述符为基准，打开和追加前后核对命名入口与已锁定 inode 一致。

每次 `Open` 都完整读取和校验整个文件，再执行 `File.Sync → directory.Sync`，成功后才返回 `Log`。新文件先写完整头；已存在的完整文件也可能来自以前未确认的创建或写入，不能省略本次目录同步。打开错误保留文件，不把零字节或半写头自动当作新文件重建。

`Append` 先验证预算、入口和预期文件大小，复制载荷并写完整 frame，然后 `File.Sync`，最后重新核对 inode，才返回私有构造的 `Receipt`。正短写继续至完整，零进度或任何 I/O／同步错误无成功 receipt，并将当前实例 poison。后续追加和读取均拒绝；`Close` 仍释放资源，关闭错误也不能让原实例继续使用。参数/预算拒绝发生在写前，不 poison 正常实例。所有操作以同一互斥边界串行处理；复制公有 `Log` handle 仍共享同一私有状态、互斥锁和关闭/poison 标记，不产生第二个写者边界。

`Receipt` 的 `Sequence() / Digest() / Payload()` 均返回值及错误；零值返回 `ErrInvalidReceipt`。内容、序号和哈希链绑定本次实际追加及头域。载荷访问返回复制，调用方不能构造带公有字段的成功 receipt。`Records()` 返回复制的 `Record`，只表示校验过的本地字节视图，不构造以前的 Append receipt、可信历史或签名许可。`Record` 的 `Sequence()`、`Digest()`、`Payload()` 为值访问器，载荷返回复制。

初值上限为载荷 `65536` 字节、`65536` 条记录、文件 `64 MiB`，只能正值收紧（文件至少能容纳 `138` 字节头）。这些是本地资源预算，不限制验证者人数、签名责任记录的协议保留期限或网络规则。Open 先检查文件大小；解析先检查 frame 长度及记录数再分配，内部长度必须精确一致。调用者不得并发修改其传入的 slice；完成复制后，后续修改不影响已追加内容。

## 精确二进制格式

所有整数采用 Borsh 的无符号小端整数，所有数组固定长度，载荷为 `u32 length + bytes`。没有 JSON、压缩、加密、隐式版本兼容或迁移路径。

文件头固定 `138` 字节：

| 偏移 | 内容 |
| --- | --- |
| 0–7 | ASCII `SFDLOG01` |
| 8–9 | `u16LE` 格式版本 `1` |
| 10–41 | `NetworkID[32]` |
| 42–73 | `ChainIDLE[32]`，完整 256 位小端链标识 |
| 74–105 | `GenesisHash[32]` |
| 106–137 | `JournalID[32]` |

每条记录的完整 frame 为 `90 + P` 字节：

| frame 偏移 | 内容 |
| --- | --- |
| 0–3 | `u32LE bodyLength = 86 + P`，包含最终 digest，不包含自身长度前缀 |
| 4–11 | ASCII `SFDREC01` |
| 12–13 | `u16LE` 格式版本 `1` |
| 14–21 | `u64LE sequence`，第一条为 `1`，之后严格加一 |
| 22–53 | 前一条 digest；第一条使用 `SHA256(完整 138 字节头)` |
| 54–57 | `u32LE payloadLength = P` |
| 58–(57+P) | 不解释的载荷字节，允许 `P = 0` |
| (58+P)–(89+P) | `SHA256(frame[4 : 58+P])`，覆盖 magic、版本、序号、前摘要、载荷长度与载荷，不包含外层 frame 长度或最终摘要 |

EOF 只能位于头末尾或完整记录边界。重开严格检查预期全部头字段、版本、序号、前摘要、载荷长度、摘要和精确 EOF。任何半条记录、损坏、额外尾字节、未知版本或预算超限拒绝整个 Open；不跳过坏尾、不选宽松子集、不删除或重写坏文件。哈希仅检测不一致，不是来自可信作者的认证。

## 尚未建立的安全前提

- 私有目录、父路径与同 UID 所有者必须可信，整个使用期间不被替换、重命名或恶意修改。`flock` 是建议锁，只约束该 inode 的合作写者；另一目录、另一文件、另一设备、克隆、违规直接写盘或全局同 key 独占不由它保障。inode/nlink 核对不能代替可信宿主和跨设备 fencing。
- `Sync` 错误后，整条记录可能已进入 page cache 或已落盘。失败 Append 没有成功确认，之后完整重开可读取它并建立本次同步边界，但不能补造原失败 receipt。poison 是当前实例状态，没有持久化为完整 `HALTED`；宿主已知不安全、历史缺口和错误事实不能通过 `Close → Open` 清除，更不能自动重新许可签名。
- 内部自洽的旧完整前缀，包括头和所有本地检测元数据同时回滚，无法靠哈希链识别；外部可信新鲜性/单调锚点仍未实现。孤立复制日志也不能证明签名历史或真实 key 归属。
- File/目录同步遵从当前系统与设备的同步契约，不证明所有硬件掉电保护。真实断电、磁盘满、设备异常、文件系统/网络挂载故障、跨设备克隆、恶意同 UID、Android/iOS 生命周期与签名器专业审查分别保留未完成。I/O 包装故障测试仅验证代码错误传播；Linux 进程终止测试仅验证对应实际进程场景。
- 载荷目前完全不解释；没有安全状态 schema、命题唯一性、入口/锁/EXIT 重核、钱包资金、可信父历史、账本原子提交、裁剪或迁移接口。完整 F1/F2/F4/F5/F7/F8 冻结与安全门槛仍适用，不能接到真实签名或账本业务作为许可依据。
