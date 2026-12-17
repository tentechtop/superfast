# 安全记录与持久停用候选

版本 0.1.0，draft，2026-10-12，M0.04 / F7。依据 [F1 本地状态与权限](consensus-state-machine.md#4-本地状态与权限)、[Recovery R01–R11](recovery-contract.md)、[同步日志候选](durable-log-candidate.md)及根 AGENTS §7.1。本批把日志的部分 opaque payload 定义为严格记录，并在真实文件上保存拟签字节和显式本地停用；没有签名器、投票许可、完整恢复状态机或账本。

## 记录字节

`safetyrecord` 使用固定 header：ASCII `SFSAF001`、u16LE formatVersion=1、u8 kind。固定字段与整数/bytes 均复用既有 Borsh 原语。完整 Context 按既有 contextwire 顺序为 networkID32、chainIDLE32、genesisHash32、height u64LE、rulesDigest32、setDigest32、parentHash32，共 200 字节；chainID 包含最高位，不推断默认网络或转换成浮点。

| kind     | 载荷                                                    | 总长            |
| -------- | ------------------------------------------------------- | --------------- |
| Bind=1   | Context200、opaque consensusKeyID32                     | 243             |
| Intent=2 | u32LE length、既有完整 PREPARE251 / COMMIT283 / EXIT219 | 266 / 298 / 234 |
| Halt=3   | u8 reason                                               | 12              |

reason 的候选固定编号为 IO=1、Rollback=2、HistoryGap=3、FenceLoss=4、OperatorStop=5；无自由文本，不保存秘密或模型解释。记录不额外产生签名、命题 hash 或链上事件。Intent 使用原始完整命题，不能用摘要、JSON、hex 或另一个阶段代替。

HardMaxBytes=298，配置正值且仅可收紧；先检查预算/长度/版本/用途，再读取或分配。Intent 的内部长度只能是三个明确值，随后由既有 strict contextwire decoder 独立检查用途/版本/域/精确宽度。未知 kind/reason、截断、尾随和非活动 union 字段拒绝；错误返回零 UnverifiedEvent，输入与输出复制。语法允许全零标识，不代表合法网络、成员或实际共识命题。

## 单 key 与固定高度上下文的文件适配

`safetylog` 固定一个调用方给出的 keyID 与七字段 Context。它们未认证；此组件不能从 key 名称、文件或 RPC 确定真实链/成员。文件 JournalID 仅为本地候选 namespace：

`SHA256(raw ASCII SFSAFETYJOURNAL01 || canonical243ByteBind)`

无 NUL、分隔符、隐式长度或 prehash。底层 Header 的网络三元组取 Context；第一 payload 必须恰好是对应 Bind。重复 Bind、错误 Context/key、未知记录、语义坏尾和 Halt 后的额外事件都拒绝整个 Open，不修复、删除或跳过记录。全文件字节检查与同步由旧 durablelog 完成，旧实现与注册摘要保持。

nil prefix 的新空日志可同步初始化 Bind；带 prefix 的 Open 只用于已有记录，不允许通过先写 Bind 或创建新 Header 来掩盖约束失败。完整记录和语义及 prefix 均先核对，然后才返回 Store。Copy Store 共享同一私有状态/互斥边界和底层 fd，不产生另一个写者。

拟签 PREPARE / COMMIT 按各自 purpose + view 独立唯一。相同字节再次请求返回 AlreadyRecorded，**没有新 Receipt，也不授权重新签名**；同 slot 不同字节返回 Conflict，文件/状态不变。不要求 COMMIT 之前本机已经记录 PREPARE：它可以引用其他合格签名者形成的 QC1，完整 QC1/锁条件仍由未完成的共识验证负责。不同阶段各自记录也不证明它们可合法拼成最终证明。

EXIT 保存完整原始命题，记录的 exitedBelow 取最大 target。PREPARE/COMMIT view 低于该边界时拒绝；同边界的语法记录仍不获得 Safe1、入口或投票资格。语法目标为零和较低目标的记录也不等于已进入某个共识轮次。此处只保留明确的单调记录信息，不新增 TC、锁、换轮或高度转换规则。

每次修改先构造并验证拟写内容，实际 Append 同步成功且 Receipt 关联本次内容后才应用内存状态。参数/重复/冲突/退出拒绝不写新记录，也不把不可信输入自动转换为停用。底层 Append 失败、未知完成或错关联 Receipt 则 poison 当前 Store；读写不能继续，原错误须由宿主处理。

## 持久 Halt 和观察前缀

Halt 是明确的本地调用方操作，原因仅为枚举。同一日志中第一次 Halt 同步成功后成为 terminal；后续 Intent 被拒绝，重开仍看到 Halt，并且没有 Reset/删除接口。这只保存一次**成功同步的显式停用**，不能保证在磁盘已失败时再将所有故障事实写入同一磁盘。

可选 PrefixConstraint 为调用方给出的 `sequence>=1, digest32`，Open 核对对应已存记录是否存在且摘要一致。它可以拒绝丢失/改变了该观察前缀的映像，不能认证约束的来源、时间或是否最新；不要求它等于 latest，不对节点票权或资金产生权限。

没有 prefix，或提供陈旧但匹配的 prefix 时，完整旧前缀回滚仍可能通过；独立 clone 文件也无法由当前单 inode 锁识别。丢失 Halt 的完整回滚不能被自动“补回”，不能因库重开成功解除宿主此前已知 HALTED/新鲜性疑点。可信单调锚、持久故障状态、同 key 全局 fencing 与密钥迁移仍是启用签名器前置。

## 尚未完成的完整安全职责

UnverifiedState 只呈现所读 key/Context、记录序列、Intent、退出边界与显式 Halt。Halted=false 不代表可以签名；Receipt 只对应精确同步写入，不是 SignPermission、ValidQC 或真实用户确认。实际签名、重签与 outbox 必须重新检查完整历史、入口、Safe1、已认证 QC1、锁/EXIT、独占与当前状态。

本批没有 lockQC1/highQC1/viewFloor、STATUS、leader proposal/outbox、finalProof、commitIntent、appliedHead 或跨高度 transition schema，没有验证区块/资金执行，也没有实现完整 Recovery/F1 组合。单高度固定绑定不是跨高度迁移方案；不能换 Context 文件就宣称已完成安全交接。

钱包既有 volatile 逐笔确认也不会由日志重开重新生成。未来用户确认、设备签名、已签字节保存、未知广播查询与后续新写交易须按 F8/F3 的完整 schema 和原生门槛联调；管理权限不产生任何资金签名权限。当前运行入口保持只读，未接节点投票或钱包执行器。

## 验收与保留门槛

独立标准库 Python 固定 bytes/语义 transcript/完整 durable frame 与前缀约束，不调用 Go 产生期望；新 Go codec/store 分项及 Linux rootfs 子进程 Intent/Halt ACK 后 SIGKILL、重开和重复/冲突/terminal拒绝实际执行。错误/损坏不修复，已过同源旧组件不重复运行。原始命令、source/provider/ELF 与工程审查保存到本批证据。

完整回滚防护、外部 prefix 来源、全局 key fencing、I/O 失败时持久错误事实、完整 Safe1/恢复/提交、专业审查、race、物理断电、Android/iOS 与真实资金业务均保持未完成。Windows 构建、打包及工具链安装取消决定继续适用，旧 122 artifact 不被本批局部通过自动提升或改写。
