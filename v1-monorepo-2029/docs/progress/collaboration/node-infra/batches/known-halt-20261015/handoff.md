# 节点已知历史故障持久停止交付

`NODE-INFRA-KNOWN-HALT-20261015`，`ready_for_review`。节点角色保持；钱包、手机及全局集成归“继续实现钱包资金闭环”。上一批全部 runtime 源码及专属 status/handoff 的 25 份原字节先存 `source-before/`；与上一批实际交付清单比对一致。旧批次原验证、失败和运行证据未改。

本批核对了首次初始化中断、未知写重开和已知故障三项。实际旧 host 测试明确允许：发现坏日志、修回原文件、再次启动。本批只补 **成功确认的已知账户历史 HALT**，不把其他缺口一并标通过。

## 源码和最小接口

修改 7 个现有文件、新增 3 个文件，精确旧/新 raw SHA256 在 `changes.json`：

- `internal/boot/halt.go` 新增 `Session.HaltKnownHistory()` 与 ErrHalted；同一 Pebble 的 `superfast/infra/known-history-halt/v1` 值复用原 211 字节 boot 编码，保留故障观察时 network/storage/run/boot。没有重写 KV、同步机制或签名模块。
- `session.go` 在任何 boot 写之前读 HALT；键存在即拒绝，包括损坏/空值；共享 Session 先停用再持久写，Close 不写 clean。`replay.go` 同样阻止停用后的读写。成功重复 Halt 不重写；无清除或重登记入口。
- `internal/recovery/recovery.go` 先验证给定 bootstrap ID 与实际 checkpoint 一致，再对已登记历史的缺失、不安全路径、前缀回退/改写、明确 header/record/签名重放错误保存 HALT。配置错误、重复登记、锁竞争及未分类 I/O/内部/资源错误继续拒绝，但不误报已证明历史回退。
- `halt_linux_test.go` 两个新消费者；原 `session_linux_test.go` 仅修正私有 fake 的按键 Get 语义；原 `recovery_linux_test.go` 及 `recovery_host_linux_test.go` 将旧“修回就重启”断言改为持久拒绝，并核对原 checkpoint 字节不变。README 记录范围和限制。

HALT 只有 Sync 与 guard 均成功返回 nil 才被确认。未写报错、已写报错、guard 失败均不发布成功，不重试、不写 clean；当前 handle 停止。已写报错若留下完整 marker，下次仍拒绝；未留下 marker 的失败没有持久保证，不能声称“全部未知写已解决”。

## 实际验证与版本

在仓库根运行 `node docs/progress/collaboration/node-infra/batches/known-halt-20261015/verify.cjs`。
独立运行 `runs/2026-10-15T12-51-22-649Z` 保存 14 条命令、cwd/参数、真实退出码、原始 stdout/stderr、执行前源码哈希及 ELF 哈希；全部 exit0。Go1.24.6、GOOS=linux/amd64、CGO0，WSL Ubuntu22.04 Linux6.18.33.2，实际 rootfs ext2/ext3。

| 新增或受影响边界 | 实际结果 |
| --- | --- |
| boot 单向 HALT、复制/并发停止、重复调用、坏值/读失败、未知写未写/已写报错；原 boot/owned CAS 受影响路径 | 10 主测试、18 含子测试 PASS；单独进程 helper 在普通套件有 1 个有意 SKIP，随后由实际进程消费者调用 |
| 正常完整恢复/延长、6 类坏历史永久停止、配置/锁不误 HALT、错误分类与登记边界 | 6 主测试、31 含子测试 PASS |
| host 恢复在 ACK 前、坏日志后即使修回或省略配置仍 HALTED，无 startup ACK | 1 主测试、1 含子测试 PASS |
| 实际 CLI 正常 ACK 后 SIGKILL、完整未清洁恢复；回退检测后修回文件/省略配置/反复打开均拒绝 | 2 startup ACK、4 次真实拒绝，原 storage ID 及 revision2 完整状态保持 |
| 单独真实 Pebble HALT 方法同步 ACK 后 SIGKILL，再由产品 CLI 打开同目录 | 外部观察 `halt_durable_ack` 后实际 SIGKILL；第5次 CLI 拒绝，无 startup ACK |

合计 17 主测试、50 含子测试 PASS；这是新增与受影响范围，不把全部旧组件重算为新完成。Go/vet、gofmt、3 个 test ELF 与 CLI Linux 定向构建通过；原编码/crypto/ledger/journal 全套、无变化依赖检查及无变化纯 host 测试没有重复。新组合直接消费上一批独立 PUBLIC_TEST signed-journal 资料，未创建/读取真实密钥。

执行后运行源码与执行前清单逐字节一致。原 35 个存储/账户/签名/参考项目文件哈希不变，见 `protected-source-check.json`；go.mod/go.sum、原资金协议包、钱包、手机/ADB、根配置/CI和全局文件均未写。
Linux 公开测试数据库和 ELF 保留于 `/tmp/superfast-known-halt-20261015-0A9lUh`，全部子进程退出，无后台节点。没有提交、版本变更或 tag，没有恢复 Windows 构建/打包。

## 审查与未完成范围

作者自查确认：HALT 判定早于重开写；同一 owned mutex 阻止旧副本继续；保存原 checkpoint；配置先匹配避免误归因；写失败无成功确认；没有清除入口；第一次未登记的输入错误不被称为已观察历史丢失。作者自查不是独立工程审查或专业批准；两者仍 pending/not_run。

以下仍未完成，阶段1和完整 F7 不通过，当前不推进 P2P：

- 首次创建 KV 后、首 boot 记录之前中断仍保留现场并拒绝，不自动初始化/清库。
- HALT 自己未落盘、boot/checkpoint 未知写、损坏 checkpoint 及其他未分类 I/O/内部错误的跨重启记忆仍有缺口；本批单向 marker 不解决“在故障介质上记住故障”的整体契约。
- 整个 Pebble 与日志一起回滚或克隆会丢掉本地 marker；删除/替换整个 KV 目录也没有独立的已初始化身份锚来检测，仍受旧首次初始化边界限制。无独立可信新鲜性或跨设备 fencing，也没有共识锁/签名责任的完整恢复。
- race 未运行（现有 WSL 无 Go/C 工具链）；磁盘满、真实设备故障、物理掉电、Android/iOS 节点宿主、独立/具名专业审查均 not_run。进程 SIGKILL 不冒充掉电。
- 未认证开发初态、固定高度/规则、chain=null/ready503、无生产资金/最终回执的边界不变；完整 F1–F8、安全和阶段依赖仍未闭合。

## 交接和共享请求

仅请钱包集成者处理：

1. `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`：先审查旧批次原字节，再对本批精确版本接 Linux HALT/历史拒绝/host/实际进程检查，不能沿用旧修回日志即自动启动的预期；具备编译器的 Linux CI 才运行 race。
2. `docs/progress/current.json`、`SESSION_LOG.md`、`source-snapshot.json` 与生成视图：登记本批有限候选、证据和上述缺口，保持阶段/完整冻结/专业前置，不提升里程碑。
3. 后续优先设计首次初始化的耐久意图/完成边界及未知写故障持久记忆，复用现有原语；任何新恢复接受分支先有严格完整性和责任保留依据，不以修复命令清除 HALT。前置闭合后再处理认证 P2P 与真实同步。

本批接手 handoff:check 因 NEXT_TASK 视图过期 exit1；收尾只读结果在 `closing-handoff-check.*`，未执行全局 sync。全局变动由集成者核对，不认领整仓 dirty。
