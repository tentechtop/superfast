# 完整签名交易与账户耐久提交的组合

本批 `F3-SIGNED-DURABLE-COMPOSITION-20261014 / M0.04` 将完整已签交易、候选 TxID、余额、费用、永久 nonce 和代际绑定到同一真实文件日志。复用原签名恢复、账户执行和底层日志，在 Linux 实际验证提交、幂等查询、关闭/重开及强杀恢复。它补齐上一批未签名日志与此前仅内存验签执行之间的必要衔接；**节点运行入口、共识最终确认、钱包设备签名和质押业务仍未接通**。

## 要求与实现

新独立 Go 模块 [account-signed-journal-candidate](../../../tests/protocol/account-signed-journal-candidate/README.md) 不修改旧生产依赖、入口、账户负责人文件或旧候选。它调用旧完整 `accountproof` 和私有 `DevelopmentExecutor`，不接受调用者的 store、Match、verifier、准备结果或“已验证”布尔值，不提供签名或秘密输入接口。

每次提交先验证完整 envelope，以旧真实密码学 Match 的候选 TxID 查重并核对全部字节；在当前给定状态的私有 executor 内完成 Prepare、Inspect、Commit 和完整结果关联，再预建新状态、索引、帧及 opaque 回执。只有单一真实 `durablelog.Append` 成功返回后才发布新的状态指针。相同完整 envelope 重复提交不会再次扣费/消费序列/写日志；查询返回不同类型的 ReplayView。未知写入结果使复制句柄共同停止，准确的写前资源拒绝仍可继续使用。真实 IO 故障切点尚未验证，不能从路径 guard 拒绝推定全部 IO 安全。

根只新增纯 `accountjournal.DevelopmentBootstrapID`，复用已有完整 bootstrap 规范，不重新抄写账户编码。signed JournalID 在原完整 bootstrap ID 上加入独立格式和固定签名套件域，44 字节载体取 SHA256；资料生成前接受独立审查的套件绑定建议。signed payload 保存完整 envelope 和候选 TxID，长度为 `54 + envelope`，transfer 452 字节、close 420 字节。重开严格核对整个文件、全部序列、完整验签、stored ID 与账务重放；坏尾部或失败记录拒绝整个打开，不暴露有效前缀、不修复截断。完整契约见 [signed-account-journal-candidate.md](../../protocol-freeze/signed-account-journal-candidate.md)。

本地回执/查询只有有限 `LocalDurable=true` 和 `CryptographicMatch=true` 事实；初始余额/规则来自给定开发状态，Trust 仍为 `unverified_development_state`，`Finalized`、`ProductionAccepted`、`FundsAuthorized` 恒 false。初态 StateView 没有密码学匹配标志，不把账户余额当已认证资金。没有副日志或第二余额提交文件。

## 实际命令与修订记录

独立资料作者复用原固定公开 signed JSON 的完整签名和账户期待，仅新增 framing/hash/index 事实。原 Python 实际生成/核对一次，exit 0：两个历史、七个 signed 状态资料（五个步骤和两个同 nonce 替代）、五个 bootstrap、十二个重放拒绝和四个字面锚点。没有重新运行旧曲线签名/Keccak proof 算法或旧套件，也没有读取新 Go 输出来构造期待；新 SHA256 framing 确实执行，原过宽 `cryptoAlgorithmsExecuted=false` 在 [scope clarification](signed-account-journal-2026-10-14/reference-scope-clarification.json) 中明确限定。

首套 Go 执行前，资料作者发现一个“同状态不同输入顺序” bootstrap 的期待 StateView 仍使用反序账户。契约要求输出排序；仅修正这两条账户的展示顺序及新 Python `state_view` 排序，其他 parsed 事实不变。原生成源码、语料、报告和双流保留，[affected-normalization](signed-account-journal-2026-10-14/reference-affected-normalization.json) 保存精确差异。原生成报告只覆盖原版本；新源码仅执行一次受影响 `state_view` 单例，exit 0，见 [sorted-view command](signed-account-journal-2026-10-14/reference-sorted-view-command.json)。没有重新生成数学资料，也没有虚构之前 Go 套件失败。随后格式化不改变固定数学事实。当前 Python/语料和执行前快照均绑定实际修订版本。

根实际 [validation-first.json](signed-account-journal-2026-10-14/validation-first.json) 的十五项命令均 exit 0：新 Go/资料格式、YAML 新步结构、环境、选定依赖元数据、vet、仅新包 Linux 构建/ELF 信息，以及正确 `Ubuntu-22.04` 下私有目录、拷贝、原始 hash、内核/UID/文件系统和一次新消费者。`GOPROXY=off`、锁定依赖 readonly，未安装工具或依赖，未运行旧套件。

实际消费者 **29 PASS、0 FAIL、0 SKIP**，七个顶层含一个空子进程入口，六项实际行为。完整字节/全部状态及十九字段查询/回执关联、bootstrap/域及十二种重放拒绝、三种可用资源拒绝、竞争同 nonce/复制句柄、真实文件 mode guard 与 child PID 41 的“返回 signed durable ACK → SIGKILL → 完整文件和永久序列重开”均有实际原始流。obsolete envelope 拒绝同时涉及 nonce 与 generation；不宣称纯 generation 单独反例。没有 private scripted IO fault 运行，也没有物理掉电、race 或全部写入/同步故障切点。

执行 ELF 为 6868996 字节，raw SHA256 `c8815c542bfda58e37af39e4ddd3b9628dd338108c8f23a2485965347f5e6a9a`。环境实际 UID 0、WSL2 内核、`0xef53` 家族，不扩大成手机 APP UID 或特定 ext4 证明；WSL stderr 提示保留。十二份新/受影响源码、工具与 provider 元数据观察前后相同，原 331 项 artifact 的原始源码及对象/LF 哈希保持。949 个 provider 是元数据选定文件的观察，排除非新目标的 TestGoFiles，不声称全部实际编译读取或执行旧测试。

新 Linux CI 步已写入 Foundation，环境固定新 corpus 路径，执行新模块 vet/test；根只实际解析 YAML 和校验该步。远程 CI 未运行，原门禁与 Windows 取消保持。三个现有代理分别实现、独立资料和独立只读审查；原审查代理恢复受线程限制，本批使用已有 `freeze_account_decision_scope`，没有新 spawn。[source-review](signed-account-journal-2026-10-14/source-review.json) 是首轮静态绑定，最终修订和消费者/实际流关联以 [engineering-review](signed-account-journal-2026-10-14/engineering-review.json) 为准；具名专业批准仍未完成。

独立工程审查范围内无未解决发现。审查者的只读关联 helper 首遍错误假设 root-start 每项包含 bytes，而实际仅包含 hash；原脚本和首失败记录保留，修正元数据读取后关联通过，原始 hash 比较未放宽。它不是行为套件失败，也没有修改实现、资料或原始流，详见审查报告的 writer binding。

## 未完成与接续

本批是 M0.04 的已签耐久执行必要前置，软件版本仍 `0.0.1`，没有完成里程碑/tag、远程推送或正式发行。固定给定 scope/参数不是随区块推进的权威账本；可信创世/历史/状态根、原生设备创建导入和逐笔签入、生产签名套件、统一区块提交、P2P/HotStuff-2、验证者与质押/委托/退押/奖励仍未完成。新层预分配不消除旧日志同步后分配/OOM，整文件回滚、克隆、反回滚锚和 fencing 亦未验证。

用户暂缓安全锁、取消 Windows 交付及共用目录所有权继续适用。本批未操作模拟器前台、API 配置、安全锁或其他开发者文件。按 [同一转账路径](../../wallet-transfer-integration.md) 复用当前完整签名/持久组合，集中闭合可信启动、区块状态与最终性规则，再按 M1→M2→M3→M4 接实际运行链、钱包与质押业务；不以本地 ACK 代替共识出块或最终回执。登记与收尾的实际命令、来源摘要和 helper 归档见本批 `registration.json`、`closing.json`、`helper-archive.json`。
