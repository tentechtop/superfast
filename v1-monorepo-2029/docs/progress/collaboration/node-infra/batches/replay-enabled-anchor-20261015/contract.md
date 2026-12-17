# 意图日志持久启用锚契约

`NODE-INFRA-REPLAY-ENABLED-ANCHOR-20261015`。接续004/恢复005同一目标；中断现场没有新增锚代码，旧35份源码逐字节相同，先归档。只写专属范围，不改共享原语、全局、钱包或设备。

## 本地绑定格式

固定不可改写文件 `infra-replay-enabled-v1`，0600、当前UID、单链接普通文件。精确610字节：ASCII8 `SFRENA01`、u16LE v1、原完整211字节初始根身份（boot1/clean=false）、root dev/ino各u64LE、log dev/ino各u64LE、原138字节完整预期durablelog header、u8启用基线存在、186字节完整基线point（不存在时全零）、SHA256(前578字节)。

根身份固定network/storage/首run，header固定日志格式及原JournalID域；inode绑定同一实际根和原始日志文件。dev允许0、ino必须非零。基线只从同一owned mutex中的实际DB读取，调用方bool/快照不成为锚。复用原boot/point codec、Pebble和durablelog，不复制存储引擎。

## 启用状态与顺序

| 可观察状态 | 接受或拒绝 |
| --- | --- |
| 无锚、无日志，已初始化根 | 未启用；普通启动不创建文件。首次实际checkpoint变化时才可启用 |
| 无锚、已有日志（空header也包括） | 拒绝；不自动补锚/认领旧日志，不提供迁移开关 |
| 锚部分/坏/错根身份/错header/元数据不安全 | 拒绝；不修复/覆盖/删除 |
| 锚完整、日志缺失或dev/ino/header不匹配 | 在任何新boot/checkpoint/clean写之前拒绝；不得自动新建日志 |
| 锚及原日志完整，只有空header | 实际point必须与锚基线完全一致；重开重新同步完整锚和旧日志后可继续；没有先前意图责任 |
| 锚及原日志完整，非空 | 首条意图before/exists必须等于锚基线，后续完整链/目标、同run未clean停用及HALT规则沿用前批 |

首次启用严格顺序：owned实际基线→原durablelog创建并同步空header→核对header/原文件身份、确无记录→O_EXCL/NOFOLLOW创建锚→完整写/文件Sync/根Sync/关闭/guard核对→**启用确认**→首次意图Append及Receipt确认→checkpoint Sync→guard。在锚确认前不Append意图、不调用checkpoint DB写。无变化请求仍不强制启用。

切点在header后/锚打开后留下不完整或无锚日志则保留拒绝；完整锚写后但原调用尚未确认的映像，仅在完整/身份/header/实际基线一致并重新Sync后按R03接纳。不存在“没ACK就删了再建”。启用自身IO失败本handle停用，无假成功；故障介质完全无法保存标记仍无通用持久失败保证。

## 运行与恢复关卡

root lease和core mutex覆盖启用/操作。startup在递增boot前重核；每次Append前、确认意图后checkpoint写前/后、验证关闭和clean写前均核对锚原字节/inode和原日志身份/header。锚与日志都存在才调用原durablelog.Open，已有锚缺日志不得创建。日志读取仍完整重放，没有“只核header就发布”。HALT优先，未决意图不能被锚重新初始化消除。

无锚旧候选（包括前批非空日志）明确拒绝，需要未来有责任保留依据的迁移。不能用旧批脚本与旧目录无条件验证本版。

## 保证与边界

保证锚确认后、锚仍存的本地正常恢复中，日志缺失/换文件/错header或基线不匹配不会降级为未启用。不是外部可信新鲜性或恶意篡改防护：整组本地资料回滚/克隆、锚和日志一起删除、同inode改写成内部一致旧前缀且DB也吻合、恶意同UID/祖先替换、文件系统inode复用/备份迁移都不能泛称已解决。复制到不同root/log inode会拒绝，同inode原根改名保持绑定；不静默迁移。锚本身没有递归外部锚，重开时同字节副本可通过；运行中替换锚则因本handle持有的inode不同而拒绝。

前批“成功checkpoint ACK后SIGKILL仍拒绝，必须同run干净关闭”的保守边界继续。锚/意图自身、boot/clean/HALT IO、真实掉电/磁盘故障、完整初始化/登记/迁移、独立/专业及阶段前置仍未闭合。只运行新增及受影响消费者，原同版crypto/ledger/journal全套不重复。
