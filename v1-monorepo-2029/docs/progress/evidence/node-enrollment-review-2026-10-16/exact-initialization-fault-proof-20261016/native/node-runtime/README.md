# Linux 节点启动与恢复宿主

本模块补齐已有 Pebble 到实际进程生命周期的接线，属于阶段 1 的隔离前置。复用
`native/node-storage` 的 Pebble 1.1.5、同步 WAL/原子批次和独占打开，复用节点
`internal/runtime` 与 `internal/api` 的现有只读接口。生产 main、根依赖和账户模块
保持原状；此入口没有 P2P、区块、共识、钱包或资金提交能力。

运行入口 `cmd/superfast-node-infra`，接受 `-data-dir`、`-listen`、`-network-id`、
`-chain-id-le`、`-genesis-hash`。网络三元组须由调用者明确提供，每项为非零、
64 位小写 hex；chain-id-le 是已有协议使用的 32 字节小端容器。没有默认网络、
创世、账户或自动导入参考链配置。这只是本地目录绑定，不认证给定网络或创世。

数据根目录必须为绝对规范路径，父目录由调用者控制且已存在。宿主只创建最后
一级根目录和固定子目录 `infra-kv-v1`；可选开发恢复另有下节专属日志目录。目录要求由当前 UID 拥有、0700、普通目录，
拒绝 symlink、权限漂移和运行期间 inode 替换；不修复旧权限。创建后同步父目录。
信任父路径及当前 UID，不能防恶意同 UID、路径祖先替换或整库克隆/回滚。

启动顺序为参数检查 → 绑定 loopback 监听 → 根目录独占/固定身份意图 → 独占打开 Pebble →
完整校验身份与本地记录 → 同步写入 running/首次 KV 身份 → 首次完成记录同步 → 如启用则完整恢复开发日志并同步恢复检查点 → 启动只读 HTTP → 输出 `infra_started` JSON。启动
事件包含现有 instanceId、endpoint 及本地 storageId/runId/bootSequence/recovery。
ID 是随机公开标识，没有签名或 P2P 身份用途；bootSequence 不是区块高度。

固定网络不符、记录缺失/损坏/未知版本或序号耗尽均拒绝启动，不重建、不截断、
不发布部分元数据。首次初始化由下节独立意图与完成记录决定，不根据本次 Mkdir 成功与否
重置身份。未明/部分映像仍保留现场拒绝，禁止自动清库或自动重置。

收到 SIGINT/SIGTERM 后先 drain HTTP，关闭可选开发日志，再同步 clean 记录并关闭 DB。启动输出失败、
非预期服务终止或 drain 失败只关闭资源，保持 running；任何同步写失败视为未知，
不重试写入，不输出启动/退出成功。复制 Session 包装共用 mutex 和唯一关闭结果。
重启识别 `new`、`initialization_recovered`、`clean_restart` 或 `unclean_restart`，后者只表示未观察到干净
退出记录，并不声称修复损坏或通过完整 F7 恢复。记录 clean 表示 HTTP 已排空且
标记已同步；若后续 DB Close 失败进程仍报错，重启可能读到 clean，不能将其理解
为所有文件关闭/所有设备操作成功。

`GET /v1/runtime`、`/health/live`、`/health/ready` 全部调用现有 API；chain 仍 null、
ready 仍 503。启动事件的 `chainInitialized` 固定 false；没有新增共享 RPC schema、
交易方法或能力开关。现有 API 的 Host、loopback、只读及 HTTP 资源限制全部保留。

## 本地记录契约

KV key 为 UTF-8 `superfast/infra/boot/v1`。value 精确 211 字节：ASCII8 `SFINFRA1`、
u16LE 版本 1、networkId[32]、chainIdLE[32]、genesisHash[32]、storageId[32]、
runId[32]、u64LE bootSequence、u8 clean（仅 0/1）、SHA256(前 179 字节)。ID 非零，
bootSequence 大于零。无尾部、无未知版本兼容、无 JSON 或截断接受。此格式只用于
本地进程元数据，不作为 P2P/共识协议。校验和不提供认证或防回滚能力。

`internal/boot` 在真实同步成功后才返回 Session。打开出错会关闭底层；调用者可以
重新打开核对未知结果，不从错误推断未写入。底层 Pebble 及 Go 运行时分配/OOM、
物理掉电、磁盘异常、完整未知写故障记忆、防双签和可信新鲜性仍未解决。已确认的本地 HALT 见后节。

## 首次初始化身份与恢复

`NODE-INFRA-INIT-IDENTITY-20261015` 要求首次根路径不存在。已有根缺少新身份资料时拒绝，
包括空根和旧 KV/日志，不静默迁移。根实际目录 fd 用 flock 排他持有至 DB 关闭后；不增加
共享锁服务，不把本地目录锁当跨设备 fencing。旧批次原字节/原运行证据保留供精确审阅。

先生成固定 network/storage/首 run ID，写不可改写的 `infra-identity-v1`；与第一条 boot
一起用原 Pebble Sync 原子保存 `superfast/infra/identity/v1`；最后写不可改写的
`infra-initialized-v1`。两份 0600 当前 UID 单链接普通文件均复用原精确 211 字节编码，
boot=1、clean=false，内容完全相同。O_EXCL/NOFOLLOW 创建，文件 Sync 和根目录 Sync 后才
使用；重开完整的未确认映像也须重新同步再使用。无截断修复、删除 marker 或重建 ID。

意图完整、完成缺失时，只有 KV 不存在/确实为空目录，或 KV 中首次 boot 与身份均完整、
精确匹配意图且无 replay checkpoint，才可以同一 storage/首 run ID 接续至完成；返回
`initialization_recovered`、boot=1。引擎已产生文件却无完整首次记录、坏/部分完成文件及
未知映像继续拒绝。完成已存在时要求同一 KV 身份及正常 boot；丢 KV/只剩空目录在打开
Pebble 前拒绝，任何 HALT key 仍先于初始化写检查。正常已完成重开继续原 boot 递增规则。

根创建后尚无意图、意图/完成只有部分文件等切点仍拒绝；没有自动恢复所有中断的承诺。
整个根/全部身份一起删除、回滚、克隆、恶意同 UID 或祖先路径不受这些本地文件保护。
外部删掉完成而 KV 恰好等于首次未关闭记录且无 checkpoint，与合法完成前中断无法区分；
允许接续依赖正常崩溃不丢已同步文件、无外部篡改的假设。完成之后但首次开发日志登记未
确认的中断仍受旧登记边界限制。完整契约及各真实进程切点见本批专属 contract/validation。

## 显式开发账户状态恢复

新增可选参数 `-development-bootstrap <file>`，从完整已签开发账户日志恢复真实文件中的
账户、累计费用、永久 nonce/generation。首次必须显式加 `-initialize-development-recovery`，
且仅限 bootSequence=1、尚无恢复检查点。可以登记已存在的合法日志，也可以创建空日志；
不会覆盖或修复任何日志。普通重开必须已有检查点和日志同在。已经登记恢复的目录不能
通过省略参数静默关闭恢复。参数不启用资金 RPC、签名、P2P 或生产链。

初态文件使用 `internal/recovery.File` 的完整 JSON：字段顺序为 Format、Namespace、Given；
Format 精确 `superfast.infra.development-recovery.v1`，Namespace 为完整非零 [32]byte，
Given 使用现有 `accountledger.DevelopmentState`（Scope、Parameters、Accounts、FeeTotalLE）。
由节点集成工具对该 Go 值 `json.Marshal`/`MarshalIndent` 生成，所有字段和固定数组完整；
拒绝重复/未知/缺失键、键乱序、短数组、尾部及非规范数字。允许缩进和空白。最大 4 MiB 是
本地分配预算，不改变网络账户上限。不得放入秘密；给定资金/规则仍未认证，不能接钱包产品。

固定日志位置为 `<data-dir>/development-account-journal-v1/accounts.log`。直接调用旧
accountsignedjournal.OpenDevelopment/Snapshot，完整逐条再次验签、计算候选 TxID、重算
账务并保留费用/永久序列；不另写余额库，不复制签名或 Plan 算法。该日志始终是开发恢复的
唯一完整输入，Pebble 只保存已观察前缀的身份和状态指纹。状态指纹调用旧
accountjournal.DevelopmentBootstrapID，含当前全部 Scope/Parameters/账户/累计费用；它不是
认证状态根。新恢复 Session 仅有 Snapshot/Close，没有 Submit、原始 store 或 verifier 注入。

同一 Pebble 内新增 key `superfast/infra/development-replay/v1`，value 精确 186 字节：ASCII8
`SFRPLY01`、u16LE v1、JournalID[32]、BaseBootstrapID[32]、LocalStateID[32]、u64LE Revision、
u64LE FileBytes、FileHash[32]、SHA256(前154字节)。域及三个 ID/文件摘要非零，文件长
138..64MiB。完整重放后从稳定的真实日志读取/散列原前缀及全文件，再以 owned mutex/CAS
同步记住检查点。已有域不得改变，revision/文件长不得回退；等 revision 必须所有字段
相同；更高 revision 必须严格延长文件且旧前缀 SHA256 相同。无快照、bool 或新序号可绕过
完整原日志验签和前缀检查。校验和与文件摘要都不是历史认证。

启动 ACK 只在完整恢复及检查点同步后发出，附 `developmentRecovery` 的 revision、账户
数量、本地状态/文件指纹及恢复方式。所有生产接受/最终性/资金标记恒为 false，Trust 为
unverified_development_state；原 runtime API 与 ready503 保持。日志仍由恢复 Session 独占
持有直到停机；读出的完整状态为副本，关闭错误向上传递，禁止写 clean 掩盖恢复失败。

坏尾、坏签名、缺失、较短回退、等长或更长有效分叉均拒绝，不重建、不截断、不发布前缀。
检查点未知写使本次 boot Session 停用，Snapshot/Load 都不返回成功且停机不写 clean。
恢复只支持旧固定初态/规则/高度的开发候选；不把多文件操作宣称为一个原子事务。
没有新未决写前意图时，日志同步成功而检查点未跟上可在下次完整重放验证旧前缀并追平。检查点存在而日志丢失时
拒绝；首次登记在检查点同步前中断而没有留下检查点时，后续登记仍拒绝并保留现场供核对。
完整日志和 Pebble 一起回滚/克隆、外部新鲜性、未知写故障的持久记忆、物理掉电和磁盘故障仍待解决。

新验收见协作目录 `batches/signed-state-recovery-20261015/`：新 checkpoint、完整公开旧日志
事实的新恢复消费者、受影响 host 回归和真实 CLI ACK→SIGKILL→完整恢复。旧 crypto/ledger/
signed-journal 同版套件不重跑；本模块的显式开发依赖不改原节点依赖或生产签名套件选择。

## 检查点写前持久意图

`NODE-INFRA-REPLAY-WRITE-INTENT-20261015` 复用原 durablelog，在根内固定
`infra-replay-writes-v1.log` 保存完整操作意图。header 绑定网络与 storage ID；每条626字节
payload绑定该run的完整boot记录、实际before/存在标记、完整after及摘要，外层连续序列和
链由旧日志提供。调用方的before/bool先与同mutex下实际DB比较，无变化请求不写。

严格顺序为意图Append同步及真实Receipt核对→guard→原Pebble Sync检查点→guard→方法返回。
意图确认后任何检查点未知写/guard失败立即停用所有副本、不得重试或写clean；完整日志保留。
**即使方法已成功返回，若该run没有干净关闭，重开也拒绝，不能仅凭DB目标完整自动继续。**
正常Close核对精确目标并成功关闭意图日志后，才沿用同run的clean boot同步作为聚合完成边界。
重开先完整重核所有意图的network/storage、boot/run顺序、前后链和实际最后目标，再校验
同boot必须同run且clean；这些检查早于递增boot。已通过这一关并进入后续无新意图的只读run，
仍可未清洁重启。意图不删除/截断/清标记，HALT优先且不可绕过。

因此旧批“首次登记/延长检查点后ACK→SIGKILL直接恢复”在本批收紧为保留未决并拒绝；旧
运行脚本必须与旧归档源码对应。未包含新未决意图的日志尾追平仍适用旧完整前缀规则。
保护仅从成功确认的意图开始：意图自身未写/部分写/同步失败、故障介质完全无法保存、
boot/clean-close/HALT自身IO与整体回滚/克隆均未整体解决。下节启用锚补强原日志缺失/换文件的识别。clean写报错但完整落盘
原有未知结果缺口；下文终止故障锁存仅补强guard仍安全且marker能保存的boot/clean/HALT已观测错误，不据此宣称所有故障或生产恢复通过。详见专属contract。

## 意图日志持久启用锚

`NODE-INFRA-REPLAY-ENABLED-ANCHOR-20261015` 延用原日志、KV、根lease及guard。
第一次实际checkpoint变化前，先读取owned DB实际baseline、同步创建原空日志header，
再以O_EXCL/NOFOLLOW创建并同步固定 `infra-replay-enabled-v1`（0600、单链接）。
完整610字节锚保存原211字节根身份、root/log的dev+ino、138字节完整预期header、
实际baseline存在标记与186字节point及SHA256；确认后才允许首条意图Append。
无变化请求、普通未启用启动不创建锚。无锚但已有日志（空header也包括）拒绝认领。

重开先核对锚、原根和原日志身份/header。只有完整锚与原空日志且实际DB等于baseline
时，才重新同步后接续；无锚header、部分锚、日志缺失/换文件或错误baseline保留拒绝。
首条意图before必须等于启用baseline，再沿用完整意图链、实际最后目标和clean规则。
boot递增、Append、checkpoint写前后、日志关闭后的clean写前均重核绑定；未知错误
停用共享handle，不补建缺失日志，不覆盖或删除锚，HALT仍优先。

这是本地识别锚，不是外部freshness或每次Append高水位证明。锚和日志一起删除、整组
回滚/克隆、同inode改写成内部一致旧前缀且DB匹配、恶意同UID/不可信祖先及inode复用
不在保证内。重开时同字节锚副本可以通过，运行中替换锚则因持有inode不同拒绝。
复制到新root/log inode会拒绝；同inode原根改名不改变绑定。备份迁移没有自动认领路径。
首次完整但未ACK的锚仅按上述完整映像重新Sync接纳；没有所有中断都能恢复的承诺。
批次独立向量、注入与Linux真实进程证据见节点专属交付；未完成专业批准或阶段验收。

## 已知历史故障的单向 HALT

`NODE-INFRA-KNOWN-HALT-20261015` 在同一 owned Pebble 增加
`superfast/infra/known-history-halt/v1`。值复用观察故障时完整 211 字节 boot 记录，保存
network/storage/run/boot 上下文；键决定永久 HALT 语义。重开首先查询该键，任何值的存在
（包括损坏/空值）都拒绝启动，且不递增 boot、不写 clean、不进入恢复或输出启动 ACK。
无清除、重登记、远程证书或管理开关；替换回一份完整有效日志也不能清除已知责任。

`boot.Session.HaltKnownHistory()` 先停止该 Session 的所有副本，再用原 Pebble Sync 持久
写入 HALT。只有完整同步及目录 guard 成功才返回 nil；重复成功调用不另写。Snapshot、
LoadReplayPoint 和 CommitReplayPoint 随后均拒绝，Close/Abort 只关闭，不写 clean。
任何未知结果只报告 ErrUnknown、停止本次 handle，不把尝试或内存标志当耐久成功。

恢复模块仅在已有 checkpoint、给定 bootstrap ID 精确匹配后，将已检测的日志缺失/
不安全路径、前缀缩短或改写、明确坏 header/record/签名重放持久 HALT。配置漂移、重复登记、
锁竞争、资源限制、未分类内部/I/O 故障仍失败，但不伪称已证实历史回退。先前 checkpoint
保持原字节。第一次尚未登记的拒绝不会被当成已观察历史的丢失。

这只保证 **成功确认的本地 HALT** 在同盘正常恢复中保留。HALT 自己未写成、原 boot/
意图确认前、boot/clean-close/HALT自身等未覆盖的未知写不能保证重开记住失败；首次初始化中不满足
完整接续条件的现场仍拒绝。没有全局 fencing、可信新鲜性、跨设备反克隆或验证者安全启用能力，也不能检测
Pebble 与日志一起完整回滚。测试/进程证据见本批独立交付目录，旧交付原字节已另存。

## 已观测持久写错误的终止锁存

`NODE-INFRA-TERMINAL-FAULT-LATCH-20261016` 对boot Apply错误、boot同步后的已观测初始化错误、clean Apply错误、HALT错误先停用共享handle，再尽可能保存固定 `infra-terminal-fault-v1`，最后释放资源。正常配置/锁竞争/CAS等无副作用拒绝不污染健康根。

完整481字节包括原211字节根身份、失败尝试211字节boot记录、root dev/ino、操作类型及SHA256，无错误字符串或秘密。复用原guard和lease，O_EXCL/NOFOLLOW/0600创建，完整Write后fileSync、目录Sync、Close及guard/原inode/原字节核对；每一错误与原错误合并，不ACK、不覆盖、不删除。Write失败仍尽可能Sync/Close，实际部分/完整/不存在映像保留。

启动先保留HALT优先，再检查该固定路径：任何存在（空/部分/损坏/错域/链接/目录也包括）或不可判断均拒绝，早于新boot/checkpoint/clean逻辑写。已观测clean写错误即使磁盘clean=true，只要锁存保存也不能复活；正常崩溃没有已观测错误、无marker仍走原R03映像规则。

marker介质无法保存、错误后marker前被杀、guard无法证明根安全、删除/整组回滚/克隆及外部freshness不在保证内。根不安全时绝不向可能替换的根写marker。早期身份/完成文件的无法证明安全现场、启用锚/意图自身及底层资源Close错误未全面接入；原checkpoint成功后非clean拒绝不放宽。新增消费者、实际故障后SIGKILL/重开与marker故障注入分别保存，不等于真实掉电或所有syscall故障已测。

## 意图、启用与资源Close故障接续

`NODE-INFRA-RESOURCE-FAULT-LATCH-20261016` 将已开始创建原日志/锚、Append与checkpoint变更后的未知错误，以及intent.Close/DB.Close错误接入同一锁存。写入前的before-intent/before-enable、配置/锁/CAS拒绝不锁存。完整锚已写/Sync却报错也保留故障责任，不能当普通无error崩溃自动接续。

481字节布局不变：原v1 kind1..3保留，新v2 kind4intent/5enable/6intentClose/7dbClose；每版本仅接受对应类型。启动仍任意present marker拒绝，格式升级不提供迁移或清除。单个core只尝试一次marker，后续清理错误合并返回，不覆盖/重试责任。

正常finish先关intent，成功clean后再关DB；DB.Close即使底层已关闭却返回error，也在释放原根lease前停用、尝试锁存。startup构造失败、已加载意图的失败清理和DB关闭共享同一责任对象，清理后才释放lease。正常R03无已观测错误、无marker仍沿用旧完整映像规则；成功checkpoint未clean的拒绝不放宽。

新增私有tracked工作状态、anchor IO与intent包装hook仅用于定向注入，没有公共替换存储接口。复用原引擎与guard；介质无法存marker、来不及记录被杀、原根不安全、早期身份/完成文件、原语内部未暴露的清理/全syscall及外部freshness仍未全面解决。新增真实进程与错误注入分开记录，非真实掉电/物理EIO批准。

## 已绑定的首次开发登记接续

`NODE-INFRA-ENROLLMENT-RESUME-20261016` 保留首次显式Boot1前置，先写不可覆盖422字节 `infra-enrollment-intent-v1`（原根身份/dev/ino、namespace/完整bootstrap ID、预期journal ID和完整映像大小/hash、原文件身份），才允许首次目录/journal创建。复用原signedjournal完整签名重放后，保存496字节 `infra-enrollment-image-v1`，绑定原目录和日志inode及完整意图；首个同步ReplayPoint是逻辑完成边界。

仅同一原根/配置、完整意图与完整映像、实际同一完整日志可跨boot接续到首个point，不需要再次传initialize标志。缺日志、部分/改写/更换映像或没有完整映像凭据均拒绝，不自动重建、清库或认领旧根。仅意图/目录/header的早期窗口仍拒绝；完整但未ACK映像可严格重新Sync接纳。point成功后该run仍必须clean，既有未决intent/HALT/fault/anchor优先。

opaque owned句柄在同core下排斥重复/并发登记、外部point提交和资源关闭，重读实际CAS，沿用原point合法性检查。配置误差先拒绝而不HALT；已匹配先前完整责任后的缺失/改写保留HALT。登记IO/Close错误复用同一锁存（本地fault v3 kind8）；marker规则不放宽。没有bootstrap不能绕过pending登记启动宿主。

这只补强已有完整登记责任的接续。Boot到意图前、缺完整映像窗口、原语内部IO/不安全根、marker无法保存/记录前被杀、全组回滚克隆/外部freshness仍未解决。旧已有point目录按原prefix重放，不自动补登记文件或提升保证。保持unverified_development_state、chain/finality/funds=false；没有P2P或生产资金批准。

## 初始化完整映像已报告错误的阶段证明

`NODE-INFRA-INITIALIZATION-FAULT-PROOF-20261016` 补强完整identity已写但KV尚无、以及完整completion已写但g仍pending的已观测错误。保留创建FD inode，即使Write/Sync/Close返回error也不丢失；复用既有481字节faultBoot锁存，在原root lease释放前尽可能保存责任。

专用初始化证明仅供terminal writer校验：原root/lease同inode、锁已取得、完整first身份与原FD inode/0600/UID/单链接精确一致，KV确实缺失或原安全目录inode，completion确实缺失或完整同first/原FD inode。写前后重查同一阶段；不创建KV来存marker、不晋升pending、不放宽普通g.check或R03条件。completion只有部分、元数据/根或文件被换、无法证明原inode时拒绝保存，保留ErrFaultSave与原错误。

普通无error SIGKILL的完整映像仍按原规则R03；已报告错误且marker存下后两次重开拒绝，无startup ACK。root尚无完整first、部分映像本已严格拒绝，不扩新恢复。未知介质无法保存/记录前被杀、原根不安全及全部内部IO/外部freshness仍未解决。正常HALT/fault/intent/anchor/enrollment与首point未clean拒绝保持，没有新日志格式、清除或迁移入口。

## 模块核对与复用依据

| 现有模块 | 已核对的源码事实 | 本批处理 |
| --- | --- | --- |
| native/node-storage | Apply 完整预算检查后 `batch.Commit(pebble.Sync)`；未知写停用；Get 返回副本 | 直接依赖，不复制 KV 或引擎 |
| accountledger | 自有 Prepare/Commit、重新 Plan、一次 state 指针发布、保留永久序列/代际 | 保留，未接生产服务 |
| accountjournal | shadow-before-IO → durablelog.Append → 一次发布；重开完整重算 unsigned | 保留单日志权威，不另建账户余额库 |
| account-execution-candidate | 完整 envelope 验签、opaque owned handle 与 ledger 提交 | 保留密码学与账务规则 |
| account-signed-journal-candidate | 完整 envelope/候选 TxID 单日志、重放重新验签及开发账务 | 保留，不把它改成最终回执 |

参考项目只读取 `cmd/posnode/main.go`、`internal/posnode/main.go` 中 Run/RunContext/
runContext 的 context 取消与资源所有权模式；新宿主按该模式实现，复用已有
Superfast API。没有逐字复制参考业务代码，不导入 slot、深度最终性、部署配置、
密钥、创世或旧账户。参考及已有依赖原字节哈希在协作目录 source-manifest.json。

## 适用验证与门槛

从本模块执行 Linux 定向构建/静态检查和新消费者测试，具体命令见协作目录
validation.json。`testdata/boot_reference.py` 按上述书面契约生成固定字节资料，Go
消费者验证独立字节、非法格式/语义、重启、绑定、路径/锁和未知写行为。另以实际
CLI 子进程验证启动事件、HTTP、SIGTERM、启动 ACK 后 SIGKILL 再启动。

完整冻结/安全/专业未通过，不能将本入口替换生产 main 或开放资金。Linux 执行
结果与其他平台分别记录；Windows 构建和打包取消，手机/ADB不在本角色范围内。
本模块检查尚未接根检查与 CI，精确请求见本批 handoff；未接入不能算完整验收。
