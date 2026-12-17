# 节点开发账户的持久提交与恢复

本批 `F3-DURABLE-ACCOUNT-COMMIT-20261014` 实现节点账户的实际文件日志：完整校验与预计算成功后先耐久追加，再一次发布内存状态；重新打开时从完整日志恢复账户余额、费用、永久序列和代际。它解决原隔离账户 store 只有内存提交的问题。该模块仍使用给定开发状态和未签名原字节，尚未接节点运行入口、可信链状态、签名或共识；普通转账、验证者、质押、委托、退押和领取奖励未交付。

## 实现与契约

新增 [accountjournal](../../../superfas-node/internal/protocol/accountjournal/README.md) 复用原 `accountledger` 和 `durablelog`。旧账户负责人文件、原 codec/Plan、底层日志、`go.mod`、实际 `main.go` 和 API 共十三项保护源原始哈希均保持；没有改动它们或执行旧套件。

固定非零 namespace、完整 scope/parameters 和全部 bootstrap 状态采用规范字节绑定，账户排序后的 bootstrap 长度为 `310 + 70*N`，JournalID 是其完整 SHA256。输入账户顺序不影响身份；余额、序列、代际、费用或任何其他绑定字段变化都不允许打开原日志。每条帧为完整 raw 与 revision，长度 `22 + raw`；外层日志序列必须与帧 revision 一致。

提交在私有共享互斥锁内，从当前快照建立 shadow store，完成全部账务/容量校验及新层的状态、历史、回执和帧分配，再调用真实 `Append`；只有成功返回后才发布新的私有状态指针。没有先改活跃账本再写日志，也没有写成功后再调用可能失败的旧 store Commit。同一完整 raw 不会再次扣款或写日志；这里的 raw SHA256 只是未签名资料 ID，不是协议签名 TxID。未知写入结果会令实例停止；只有底层准确返回的 `ErrLimits` 属于已知写入前拒绝。

打开时严格核对全部帧、序列、原字节和账务重放，坏尾部、重复 raw、不同 bootstrap 或失败账务均拒绝，不截断修复，不发布一个成功前缀。opaque live Receipt 表示本实例一次真实本地追加结果；重开只提供独立 ReplayView，不重建 live Receipt。全部视图标明 `unverified_development_state`，签名、最终确认和资金授权均为 false。

## 本批实际验证

独立资料作者实际运行一次 Python 生成/检查：八份完整 raw/帧/文件与状态事实、二十一个完整 bootstrap 变体、十四份重放拒绝资料和五个字面数值锚点。实际命令、输入及固定快照见 [reference-command.json](account-journal-2026-10-14/reference-command.json) 与 [reference-generation.json](account-journal-2026-10-14/reference-generation.json)。复用旧独立模型函数，不运行旧模型套件，也不读取新 Go 结果来生成预期值。

静态审查在第一次 Go 执行前发现 wrapped `ErrLimits` 混合 IO 错误可能绕过停止判定；实现改为精确错误比较。独立审查者补充一个私有 scripted mixed-error 负向，不把它算作真实磁盘故障。独立消费者同时补 EOF 与 scope/parameters 精确字段集合；预期字节、模型和数值未改，没有虚构此前实际测试失败。原始源码/消费者及修订快照保留。

首次 root helper 七项准备命令通过：新资料格式、Go 格式、环境、依赖元数据观察、vet、仅新包 Linux ELF 构建和构建信息。随后 WSL 使用错误名称 `Ubuntu`，实际 exit `4294967295 / WSL_E_DISTRO_NOT_FOUND`；UTF-16LE 原始流与两份报告保留，此时消费者没有执行。见 [native-first.json](account-journal-2026-10-14/native-first.json)。这是本次宿主参数错误，不是账户代码或套件失败。

发现实际发行版为 `Ubuntu-22.04` 后，继续复用同一 ELF，八项接续命令实际 exit 0，没有重编、重跑 Python 或先前通过的检查。环境为 Linux WSL2、UID 0、文件系统 magic `0xef53` 家族；这不能唯一证明 ext4，也不是 Android APP UID。接续 stderr 中实际 WSL 提示原样保留，不称为空。ELF 原始 SHA256：`2fbc3f679057bbe517e5536e428468e8b8a5de799c6561cf621b4e7112701909`，5534697 字节。见 [linux-validation.json](account-journal-2026-10-14/linux-validation.json)。

实际新消费者 53 PASS、0 FAIL、0 SKIP。九个顶层含一个空 child helper；八个行为顶层为七个真实文件行为及一个私有 scripted 负向。真实文件覆盖完整字节/全部视图字段、bootstrap 绑定、严格重放拒绝、预校验与资源拒绝、竞争序列/共享句柄、文件权限 guard，以及 child PID 40 在 Submit 返回后父进程收到 ACK，再 SIGKILL，确认退出后重开完整文件与状态。强杀恢复是进程级结果，不是物理掉电或全部 IO 崩溃切点证明。

九份新源码、十三项保护源、三项工具和执行 ELF 的前后及当前原始哈希一致。1410 个 provider 文件来自 `go list` 选择元数据观察，其中包括旧包和标准库测试资料；不声称全部是此次实际编译输入，也不表示运行旧测试。二进制身份只采用 raw SHA256；历史通用 helper 中的二进制 `sha256LF` 字段不作为身份依据。

独立审查仅读源码、固定输入和实际保存流：[source-review.json](account-journal-2026-10-14/source-review.json)、[fixture 补充](account-journal-2026-10-14/review-fixture-addendum.json)、[engineering-review.json](account-journal-2026-10-14/engineering-review.json)。范围内无未解决发现，`professionalApproval=false`；审查者未重跑任何模型、构建、测试或设备操作。契约说明在资料固定前出现两位作者重叠编辑，原始三个版本保留，实际 Python 与执行绑定最终 `c01ca586…` 版本；不改写历史输入。

## 当前范围与交接

另两批严格共享任务日志/C 日志的待交付独立证据审查现已完成，见 [journal-integration-review](journal-integration-review-2026-10-14/review.md)。只增加当前审查记录，不覆盖原 `not_run` 和原失败报告：旧 C 全套仍是 126 项、120 通过、6 失败；三次新 hardlink probe 均未构造出目标，三个 guard 仍为 not_run。JNI、APP UID/noBackup 和产品原生接线继续未完成。

新增九个 draft artifact，候选 `0.44.0 / 331`，旧 322 个对象与 LF 哈希完全保留。完整协议冻结仍未通过；软件版本 `0.0.1`、M0.04 in_progress，无完成里程碑、发行 tag、远程推送或资金权限。本批独立工程审查不等于具名专业批准。

完整供给/状态承诺、可信 bootstrap/历史、签名与签名提交 ID、跨规则/高度原子提交、P2P、HotStuff-2 最终确认、反回滚与 fencing、race/真实 IO 故障/掉电、Android/iOS 仍未完成。新层预分配也不证明底层 Append 全栈无分配/OOM；旧底层 Sync 后仍有原有分配。用户暂缓安全锁及取消 Windows 交付保持，未操作 APP 前台、API 配置或安全锁。

接续沿 [钱包转账任务](../../wallet-transfer-integration.md) 闭合真实节点链与同一转账路径的必要前置，复用本批日志、既有账户/签名/钱包模块；按集中冻结和 M1 → M2 → M3 → M4 依赖推进，不把本地开发回执当共识出块或最终回执。收尾实际 metadata/freeze/handoff 命令与 helper 归档保存在本批 `closing.json` 和 `helper-archive.json`；不重复同版行为验证。
