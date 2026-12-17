# 同步文件日志候选

版本 0.1.0，draft，2026-10-12，M0.04 / F7。依据根 AGENTS §7.1、[统一规则 §12](../protocol-v1.md#12-存储同步裁剪与信任)、[Recovery R01–R04/R10–R11](recovery-contract.md)。本批提供真实 Linux 文件 I/O 的有界 append-only 日志前置；不选择生产 KV 引擎，不实现账本事务、共识签名器、完整恢复状态机或钱包交易。

## 要求与故障模型

成功返回须对应本次明确的完整内容与同步边界。写入开始、普通 WriteAt 返回、消息队列接受或内存赋值不能产生 Receipt。文件和目录打开、读取、写入、Sync、权限或锁失败，均返回错误；写入/同步中失败后当前实例停用，不继续尝试其他内容。没有自动截断、坏尾跳过、宽松重开或 JSON 回退。

实际验收目标是 Linux 进程退出/SIGKILL 后重新打开同一文件、文件锁竞争、严格字节恢复、局部 I/O 故障注入与资源边界。物理断电、内核/宿主断电、磁盘控制器谎报同步、NFS/远程存储、虚拟化存储保证和全部移动平台分别未验收。测试 rootfs 的系统调用成功与进程恢复事实不能证明所有硬件的断电耐久。

运行前置为调用方控制的稳定、可信本地目录，已有目录及祖先路径的创建和新鲜性须由宿主保障。目录绝对路径、0700、当前 uid、无符号链接祖先；日志只能是单个文件名，文件为当前 uid 的普通 0600 单链接对象。检测并拒绝符号链接、硬链接、错误权限或类型；调用方同 uid 或特权进程仍可能绕开 advisory lock、改名/删除/克隆，因此它们不在此局部文件组件的安全能力内。

[Linux fsync 原始说明](https://raw.githubusercontent.com/mkerrisk/man-pages/master/man2/fsync.2)说明文件同步不自动保证目录项同步，需要目录 fd 的同步。[flock 原始说明](https://raw.githubusercontent.com/mkerrisk/man-pages/master/man2/flock.2)说明锁属于 open file description，并属于 advisory lock。原始来源是历史 man-pages 内容，只用于核对这些 API 边界；实际来源字节和摘要保存到本批证据，不作为当前所有内核或文件系统的验收。[Go1.24.6 File.Sync 实现](https://raw.githubusercontent.com/golang/go/go1.24.6/src/os/file_posix.go)固定对应本机编译工具链，不据最新版文档推断已运行的版本。

## API 与边界

`superfas-node/internal/protocol/durablelog` 提供 `Open(directory,name,expectedHeader,limits)`、`Append(payload)`、`Records()` 和 `Close()`。本机 Linux 宿主使用同一个文件 fd 获取非阻塞排他 flock，并在句柄整个生命周期保留。创建使用 O_EXCL，已存在路径不覆盖；O_NOFOLLOW/CLOEXEC 及文件类型/权限/owner/link 检查各自执行。Linux build tag 显式排除 Android 目标，Android 与其他目标入口明确 Unsupported，不执行内存替代。Android/iOS 对应宿主与生命周期仍未验收。

Header 为固定值载体，字段为 networkID、完整 chainIDLE、genesisHash、journalID，各 32 字节。journalID 是调用方提供的日志命名空间，不能自行推定是合法共识 key、账户地址或历史身份。未来绑定实际共识 keyID、签名日志、钱包任务/outbox 与其他用途必须采用各自冻结的命名空间与 schema。

任何 Open 都先核对完整 Header、全部已有记录及资源上限，再完成文件 Sync 和目录 Sync 后才返回 Log。新建先写入完整 Header，不删除失败留下的文件；已有零字节/截断文件直接拒绝。重开完整但此前未确认的字节只能建立本次文件同步边界，**不能解除宿主此前已知的 HALTED、回滚或历史缺口**。

Append 复制输入，确定下一 sequence、previous digest 与完整记录，检查长度、记录数与全文件预算；完整 WriteAt 后 File.Sync 成功，才更新已确认索引并返回私有 Receipt。WriteAt 的部分结果、零进展、错误或 Sync 错误均无成功 Receipt，并 poison 当前 Log。unknown completion 不能解释成没有落盘；失败后文件可能包含部分记录或完整未确认记录，恢复分别严格处理。

Log 的读、追加和关闭以同一互斥边界串行，复制公有句柄也共享私有状态、互斥锁、closed 和 poison。返回的 payload、Record 列表与 Receipt 内容为复制或私有不可伪造状态；零 Receipt 无效。Records 是重放资料，不能转化成“本次 Append 成功”，不能赋予投票/资金签名权限。对错误必须由调用方处理，不提供默认成功状态。

## 规范二进制

本地文件布局采用精确 Borsh 字段：固定字节不加长度，整数 unsigned little-endian，payload 为 u32LE 长度加精确 bytes。不是 P2P 消息或已选定的账本数据库磁盘格式。

| 对象         | 字段顺序                                                                                                    | 字节数   |
| ------------ | ----------------------------------------------------------------------------------------------------------- | -------- |
| Header       | ASCII `SFDLOG01`、u16LE version=1、networkID32、chainIDLE32、genesisHash32、journalID32                     | 138      |
| Record body  | ASCII `SFDREC01`、u16LE version=1、u64LE sequence、previousDigest32、u32LE payloadLength、payload、digest32 | `86 + P` |
| Record frame | u32LE bodyLength、完整 Record body                                                                          | `90 + P` |

sequence 从 1 开始，精确加 1，不能回绕。第一 previousDigest 为 `SHA256(完整138字节Header)`，以后为前一完整记录的 digest。记录 digest 为 `SHA256(当前body从magic至payload末尾)`，不含外部 u32 frame 前缀，也不含自身 digest；不是 JSON、hex 或 native struct hash。Header 及每个记录的 domain/version/所有字段因而绑定到连续链。

读取在分配前检查文件总长及 bodyLength 上限，随后检查精确字段/版本/sequence/previousDigest/payloadLength/hash 和 EOF；截断/尾随/错链拒绝，不能删除内容来通过。未知 magic/version 无兼容回退。空 payload 为合法 Borsh bytes；它不产生额外权限。字段全零在本地语法载体可表达，不成为合法网络或身份。

默认本地预算：单 payload 65536 字节、记录 65536 个、全文件 64 MiB；正值且仅可收紧。它们不是链上区块限制、验证者人数上限或无限历史保留策略。预算不足时停止/报错，不自动裁剪旧安全记录。裁剪、压缩、轮转及迁移须有 F4/F7 的责任与恢复规则，本批不提供。

文件系统 Sync 可能阻塞，当前 API 不把取消/超时包装成“写未发生”，也没有证明最坏 I/O 时延或 1 秒出块能力。宿主停止、取消和未知完成处理须进入完整恢复协议。调用方不得在调用期间并发修改传入 payload；复制完成后库内部只使用已经构造的记录字节。

## 不能据此推出的能力

完整有效前缀被外部回滚，或文件被复制到另一目录/设备，单靠 checksum 和 inode flock 无法判断哪份最新。实例内 poison 不等于持久保存的故障事实；新 Open 对完整字节的检查不能证明此前没有 Sync 失败、已签票或丢失记录。宿主仍须保存并核验故障/HALTED、新鲜性、可信历史与同 key 全局独占前置。缺失时不得启用签名器。

Receipt 只说明此实例对精确字节完成了声明的同步调用，不证明 payload 是合法命题、Safe1、锁/EXIT、真实 BLS 签名、账本状态或 FinalProof。完整 Recovery 还须把唯一命题、锁、退出边界、signJournal/outbox、commitIntent、appliedHead 和规则/集合转换纳入同一恢复协议，签名前重核当前上下文与前置；不能给它们分别写几个日志就宣称跨文件原子性。

钱包已有一次性 volatile 确认 handle 不持久恢复为新授权。未来任务/outbox 存储要区分已签字节、未知广播结果、查询与新准备；重启不得自动授权新签名。当前组件未接 UI、系统密钥或 RPC，也未选定移动任务存储。

## 验收记录

新路径须有独立 Python 固定字节/hash、真实 Linux 文件与子进程恢复/排他锁、截断和腐败拒绝、输入输出复制、预算/串行以及明确分开的 I/O 故障注入；实现与 raw/source/ELF 关联由独立工程审查核对。本批证据另记实际命令、源绑定与未完成项。旧 113 artifact 和既有通过结果保持，不重复无变化测试。

完整 F1–F8、生产 KV/提交协议、可信起点/长程信任、Anti-rollback/宿主 fencing、具名专业审查、Android/iOS/race/真实断电与资金链闭环均继续未完成。Windows 取消决定保持，不能因 Linux 分项通过恢复其打包或工具链安装。
