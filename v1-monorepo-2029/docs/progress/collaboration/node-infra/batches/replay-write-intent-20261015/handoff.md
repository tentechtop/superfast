# 检查点写前持久意图交付

`NODE-INFRA-REPLAY-WRITE-INTENT-20261015`，`ready_for_review`。先归档 INIT-IDENTITY 的28份runtime源码及2份专属交接原字节，与旧交付清单一致；旧两次失败/中间/最终版源码和证据均未改。节点角色与文件所有权保持，钱包/手机/全局仍由钱包集成者维护。

## 实现及精确行为

契约先于代码写在本批 `contract.md`。复用原 Pebble、durablelog、严格211字节boot/186字节point、固定根身份和全程lease，没有复制KV、改共享原语或增加资金/P2P/签名权限。

- `replay_write_codec.go`：626字节完整操作，含network/storage/run/boot、实际before/存在标记、完整after和摘要；独立Python资料消费验证。纯advance校验从原replay路径提取，保留原同域/单调/无变化语义。
- `replay_write_linux.go`：原durablelog在根内固定 `infra-replay-writes-v1.log`，header绑定完整network与storageID域哈希；完整重放并核对外层序列、run顺序及全部point链。生产只用原具体同步日志，私有interface仅供准确错误消费者。
- `replay.go`：同一mutex下实际DB读/CAS与业务边界校验之后，先Append完整意图并核对真实Receipt，再写checkpoint和guard。无变化不创建意图/DB写。意图未确认、错误Receipt、未写报错/已写报错/guard错误均无成功返回，副本停用、禁止重试和clean。
- `session.go`：重开先检查原HALT、固定身份与完整意图，再递增boot；最新意图属于当前run却未clean时拒绝，即使DB已是完整目标。Close先核对精确目标、成功关闭意图日志，再沿用同run clean同步作为保守聚合完成边界。全部意图永久保留，没有删除/清标记/修复开关。
- 非Linux仍拒绝。新增3个测试消费者与独立626字节资料、README说明；现有recovery/host源码及旧测试未改。Go依赖/根配置未变，独立共享模块原字节保持。

**本批有意收紧旧候选：checkpoint方法返回成功后，若该run在干净关闭前被杀死，重启也停在未决。** 正常clean且完整目标匹配才允许下一次开启；已进入后续无新意图的只读run，仍可未清洁重启。这是隔离开发基座的保守路径，不是完整生产恢复或活性批准。

首条意图可以完整记录旧候选已存在point作为基线，保护不追溯到旧版本；没有日志不代表曾有可信故障检测能力。不得据此把旧未知写或外部删除资料称作安全恢复。

## 实际证据

根执行 `node docs/progress/collaboration/node-infra/batches/replay-write-intent-20261015/verify.cjs`。
实际运行 `runs/2026-10-15T13-36-36-189Z`：15条命令全部exit0，源码/独立Python/执行者脚本raw清单、stdout/stderr、cwd/参数/退出码和4个Linux ELF哈希保留。Go1.24.6、CGO0/Linux amd64，WSL Ubuntu22.04/rootfs ext2/ext3。

| 新增或受影响验证 | 实际结果 |
| --- | --- |
| 626字节独立资料、真实owned before/after/run、noop不写、复制与16个竞争CAS、未决/坏记录/状态/身份/链、关闭错误、旧受影响replay/HALT/初始化切点 | boot 12主/59含子测试PASS；进程helper普通套件有意SKIP1个，随后实际调用 |
| 原完整开发日志、前缀/坏历史HALT、配置/锁/登记组合，按新core意图/clean流程 | recovery 6主/31含子测试PASS |
| 实际host恢复/只读/启动失败/停止组合 | host 4主/9含子测试PASS |
| 意图前、意图确认后、DB确认后、guard后、方法成功后、clean后共6个真实进程切点 | 实际7次SIGKILL、3个startup ACK、8次拒绝，全部按契约 |

合计22主/99含子测试PASS、0失败。实际cut：意图前没有checkpoint写，允许原未清洁启动；意图确认后的4类现场即使目标完整也反复拒绝；clean后完整原公开signed日志revision2恢复，随后仅noop/只读run被杀仍按原状态接续。实际product CLI重新执行原验签/账务重放，资金/最终性标记保持false；不把helper直接记checkpoint称为可信余额或链上交易。

私有DB包装分别注入未写报错、实际Sync后报错；guard在意图后/DB后真实改私有临时目录权限再核对，均无成功ACK、无clean、重开不进boot写。意图Append失败、空/错Receipt均不调用DB；日志Close报错也不写clean。更多负路径在原输出可查，不把注入当真实介质故障。

独立 `operation_reference.py` 不读取Go回填结果，按书面结构生成2条完整626字节操作与11类非法资料；复用旧211/186格式，未重跑旧codec/crypto/ledger/journal全套。同版已通过项仅因新组合/受影响路径运行；无新运行失败。执行后源码与执行前清单一致。

精确修改/新增哈希见 `changes.json`；旧28份runtime已归档，原35份存储/账户/签名/参考文件哈希保持，见 `protected-source-check.json`。公开Linux现场保留 `/tmp/superfast-replay-write-intent-20261015-UzRYgN`；全部自建子进程已退出，无后台节点。

## 保证范围及未完成项

本批只覆盖**持久意图成功确认之后**实际checkpoint写失败、写后guard失败或进程中断的未决保留。意图自身部分写/同步失败、介质完全无法保存记录、首init/boot/clean-close/HALT自身IO，仍不能承诺全部已知故障跨重启保留。尤其clean写自己报错但完整落盘的旧缺口没有由本批解决，不能泛称“未知IO完成”。

操作日志缺失且没有独立“曾启用”锚，与未使用本批前的旧根无法由本地内容区分；恶意同UID/外部删除、整组本地资料回滚或克隆、外部可信新鲜性/跨设备fencing均未解决。正常崩溃不丢已Sync资料仍是本地保证前提。坏/部分已存在日志严格拒绝，不自动截断或重写。

剩余初始化/首次开发登记恢复、旧格式迁移、完整签名责任和账本恢复、具名专业审查仍未闭合。race、真实磁盘满/设备故障/物理掉电、Android/iOS节点宿主、完整独立工程/专业及新CI审批为not_run/pending。作者自查核对了持久顺序/完整绑定/停止与关闭/重开边界，不冒充独立或专业审查。

不启用P2P/生产扣款/真实出块或最终性，M1→M2→M3和完整冻结/安全前置保持。未改钱包、ADB/手机、全局文件/manifest、共享资金包、根配置、软件版本，未提交/tag，Windows构建/打包仍取消。

## 精确集成请求与下一依赖

请钱包集成者审阅本批精确版本后，仅由其接 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml` 的Linux增量与真实切点检查。旧批脚本和证据须配对其原归档源码；旧“checkpoint ACK后SIGKILL直接恢复”预期已不适用于本批，不能用旧通过替代新行为。

全局 `current.json`、`SESSION_LOG.md`、`source-snapshot.json`和生成视图由集成者登记本有限候选/限制并统一sync，本角色只保存只读handoff:check结果。没有共享API或资金模块修改请求。

下一依赖仍是意图自身/clean等剩余未知IO的明确持久故障边界、日志启用/丢失的可验证锚与剩余初始化/登记恢复，以及介质故障、独立/专业审查；前置满足后再做认证P2P/同步。不通过减少门槛、清标记或宽松重登记进入下一阶段。

本批最终只读handoff:check实际exit1，原因是全局NEXT_TASK生成视图过期；原输出保留于closing-handoff-check.*。本角色没有sync或手改全局视图，也不将此全局观察项记为通过；本批执行源码哈希及新业务消费者的通过范围独立记录。
