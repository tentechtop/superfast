# 检查点持久写前意图候选

`NODE-INFRA-REPLAY-WRITE-INTENT-20261015`，仅补已初始化 owned 根的 CommitReplayPoint。依据 R02/R03/R10/R11；不添加资金/P2P/签名权限。旧 INIT-IDENTITY 精确版本、失败/中间/最终证据保持，先归档原字节。

## 完整上下文与序列

复用原 durablelog 同步 Append/严格重放/私有文件/文件目录同步/排他原语，在根内固定 `infra-replay-writes-v1.log` 保存**全部意图**，不删除/截断/重写/清标记。header 绑定完整 network，JournalID=SHA256(ASCII `SFREPLAY-WRITES-1` + storageID[32])。根 lease 持有至日志和DB都关闭后。

每条 payload 精确626字节：ASCII8 `SFRWOP01`、u16LE v1、原211字节完整 boot记录（必须clean=false）、u8原point存在（0/1）、原point186字节（不存在时全零）、目标point186字节、SHA256(前594字节)。原codec/边界复用；外层序列/链由原durablelog提供，内层记录完整前后状态及该run，不能只凭调用方bool或快照。

实际CAS在同一core mutex下先读DB、核对调用方before/exists，再验证同域/单调/完整目标。无变化请求不创建意图或写DB。变化请求与上条意图目标必须衔接；首条允许明确记录当前旧候选point作为基线，不追溯保证旧版本未知写。

## 顺序和保守完成

1. 完整owned校验→Append完整意图→核对该实例真实Receipt序列/完整payload→目录guard；在这些确认前不调用checkpoint DB写。
2. 原Pebble Sync写目标→guard重核→方法返回成功。失败立即置unknown，所有副本停用、不得重试原handle或写clean；意图原样保留。
3. **本批不靠看到完整目标自动消解未决意图。** 任意意图确认后的SIGKILL，即使方法已返回成功或DB恰好是完整目标，只要该run未干净关闭，重开拒绝且不写boot/clean/恢复点。
4. 正常Close先核对实际point精确等于最后目标，关闭意图日志成功，再沿用原同run的clean boot同步。重开完整重放所有意图，检查固定network/storage、boot/run顺序及前后point链；最后意图属于当前boot时，必须同run且clean=true、实际point精确匹配，才允许继续；属于更早boot时依赖本入口之前已通过相同关卡才递增boot的连续性不变量，并仍核对实际最后point。无删除/清除意图操作。

选择既有clean-close作为保守聚合完成边界，以避免checkpoint写报错却完整落盘时被“目标已存在”自动当成功。这会收紧旧“首次登记/延长checkpoint后ACK→SIGKILL直接恢复”的候选行为；无新checkpoint意图的后续只读run仍可按原规则未清洁恢复。不是完整生产恢复协议。

## 错误、拒绝与保证范围

已有HALT先于意图处理，不能绕过。初始化未完成而已有操作日志拒绝；日志坏/部分/错身份/未知格式、前后断链、未来boot、同boot错run、checkpoint与最后目标不符、最新run未clean，均严格拒绝，无成功ACK/自动修复。Root与文件所有权、单链接/NOFOLLOW及整个本地目录可信假设沿用原语。

本批能保证**成功确认的持久意图之后**checkpoint实际写未写报错/已写报错、写后guard失败、进程中断在原本地映像中保留未决。意图自身创建/部分写/同步错误、介质完全无法保存记录、首init/boot/clean-close/HALT自身IO、全目录/元数据完整回滚或外部篡改仍不由本批闭合。clean写自身报错但完整落盘的旧缺口明确保留，不将其称作全部已知IO永久停止。无生产可信新鲜性/跨设备fencing/具名专业批准。

验证聚焦精确成功链/clean重开、意图前失败无DB写、意图后DB未写/已写报错、guard故障、复制/竞争、坏记录/身份/链/状态及实际Linux切点；真实进程SIGKILL不等于物理掉电。仅运行新增与受影响消费者，完整旧crypto/ledger/journal套件不重复。
