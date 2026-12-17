# 本地安全事件编码候选

版本 0.1.0，draft，F7。依据根 `AGENTS.md` §7.1、既有 `contextwire` 与 Recovery R01–R11。本包只为本地安全日志提供完整、可重核、严格有界的事件字节，不接入运行节点、P2P 或签名器。

`Encode(UnverifiedEvent, Limits)` 返回新字节；`Decode([]byte, Limits)` 返回明确未验证且不引用输入的事件。任何解码错误都返回零事件，编码错误返回 nil 字节。调用方不得在调用过程中并发修改输入。`UnverifiedEvent` 为 tagged union，非当前 kind 的字段必须是零/空：Bind 仅使用 Binding，Intent 仅使用 Preimage，Halt 仅使用 Reason。

## 固定字节格式

整数使用既有 bounded Borsh 的 unsigned little-endian 编码，固定字节不附长度。本地事件的公共头为 ASCII `SFSAF001`（8）、u16LE version=1（2）、u8 kind（1），共 11 字节。未知域、版本、kind、reason、长度、用途及尾随内容全部拒绝，无 JSON 或兼容回退。

| kind | 头后 payload | 完整事件长度 |
| --- | --- | --- |
| Bind=1 | NetworkID32、ChainIDLE32、GenesisHash32、Height u64LE、RulesDigest32、SetDigest32、ParentHash32、ConsensusKeyID32 | 243 |
| Intent=2 | u32LE preimageLength、完整原始 preimage | PREPARE 266；COMMIT 298；EXIT 234 |
| Halt=3 | u8 reason | 12 |

Bind 的 7 个 context 字段与既有 `contextwire.Context` 顺序一致，完整保留 256-bit little-endian ChainID，包括高位。ConsensusKeyID 是调用方提供的 opaque 32-byte 标识；没有据此认证身份或推导账户地址。全零字段在语法层可以表达，不成为合法网络、历史或签名身份。

Intent 仅允许既有 `contextwire` 的完整 PREPARE（251）、COMMIT（283）、EXIT（219）字节，先调用对应 strict decoder 核对域、版本、用途和完整长度，再复制保存。preimage 包含其全部头、context、view/targetView、block 与原 PrepareID 等字段；不以 hash、JSON 或局部字段代替。COMMIT 的语法接纳不要求本机先记录 PREPARE，也不证明它关联的 QC1 已验证；不能把本地第一票作为新增共识前置。

Halt reason 固定为 IO=1、rollback=2、history-gap=3、fence-loss=4、operator-stop=5。它是本地停止原因载体，不包含自由文本；合法事件不证明该信号真实发生，也不自动形成可靠防回滚来源。

`Limits{MaxBytes}` 是本地组件预算，须为正且只能收紧 298-byte hard cap。Encode 检查 union 形状、输入大小与完整事件预算后分配；Decode 在字段分配前检查完整输入预算，并在解释嵌套内容前拒绝未知长度或不完整 envelope。298 不是链上区块、验证者人数或历史保留限制。

## 与恢复责任的关系

本包满足完整事件表示与严格重放解析的前置，不执行 R01 的耐久写入、R04 的身份独占或 R05 的命题唯一协调，也不判断 Safe1、锁、floor/EXIT、规则生效或 FinalProof。`UnverifiedEvent` 可由任何调用方构造；它不是 DurableAck，也不能授权签名、发送或资金操作。

未来/同批存储组件可将这些精确字节作为 durablelog 的 payload，但两者必须继续区分：文件 Receipt 仅声明具体写入的同步边界，事件解析仅声明语法。重新打开内部一致旧日志不证明历史新鲜，没有独立可信前缀或宿主安全前置时不能解除停签；真实签名历史、outbox、锁/退出、父历史和完整恢复重核仍需按 R05–R11 完成。

自测覆盖完整字段与高位 ChainID、完整三用途、固定 Halt、所有短前缀、未知标签与嵌套语法、尾随、预算、inactive union、零错误输出以及输入输出复制。独立 Python 固定向量与 Linux 实际运行、审查结果由批次证据另记；本 README 不预填 passed。完整冻结、生产恢复、专业审查与移动平台仍未完成。
