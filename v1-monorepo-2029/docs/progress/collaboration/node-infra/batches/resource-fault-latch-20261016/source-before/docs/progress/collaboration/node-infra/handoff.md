# NODE-INFRA-TERMINAL-FAULT-LATCH-20261016

状态：ready_for_review，2026-10-16；MANAGER-NODE-005 的有限本地恢复补强，非里程碑/生产批准。旧39份runtime及两份顶层交接完整归档在source-before，未覆盖旧anchor交付。本批新增6、修改6份runtime文件，当前45份；原受保护35份源码/参考文件不变。

只写 `native/node-runtime/internal/boot/`、README、节点专属交付/.build。未动钱包/手机/ADB、共享协议/存储/资金/签名模块、全局交接/CI/manifest/版本/提交；Windows构建打包继续取消。

## 实际实现

新增 `fault_latch.go`、`fault_latch_linux.go`、非Linuxstub、Linux单测/进程helper及独立向量；修改session、halt和三个受影响旧消费者。公开API签名与账务/协议规则未改；新增导出错误用于拒绝原因。

固定 `infra-terminal-fault-v1` 是481字节不可覆盖本地责任记录，绑定原根身份、失败boot尝试、root dev/ino及操作类型。boot持久Apply错误/写后已观测错误、clean Apply错误、HALT错误，先停用共享handle，再尽可能在原guard仍安全时保存，最后释放资源。原错误与marker错误合并；重复Close/Abort保留错误与文件，不重试写入、不删除/reset。

锁存复用原身份、lease、guard、严格已有文件读取和目录Sync；O_EXCL/NOFOLLOW/0600、当前UID、单链接普通文件。Write后仍尽可能fileSync、目录Sync、Close，核对guard/原inode/完整字节才ACK保存。任何阶段报错均返回，部分/完整/不存在映像据实保留。没有复制Pebble或durablelog。

启动保留原HALT优先，再在新boot/checkpoint/clean逻辑写前拒绝任何存在或不可判断的锁存路径：空、部分、损坏、错误绑定、目录/链接/FIFO也不能当不存在。配置拼错、锁竞争及未开始的CAS拒绝不污染健康根。原未决意图/锚规则不放宽；正常R03崩溃与已观测错误后保存责任区分。

## 验证证据

入口 `node docs/progress/collaboration/node-infra/batches/terminal-fault-latch-20261016/verify.cjs`。运行 `runs/2026-10-16T00-36-33-259Z/`，15条正式命令均退出0，命令、stdout/stderr、执行源码/脚本和Linux二进制raw hash完整保存。45份交付源码与执行版本相同，没有改完再套旧通过。

- 新增/受影响boot 18顶层/72含子测试，recovery 6/31，host 4/9，共28顶层/112含子测试。两个进程helper在普通运行跳过，另由实际脚本调用；未重跑刚过anchor全套及旧crypto/ledger/journal。
- 独立Python构造481字节的boot/clean/HALT三向量、10个格式/语义拒绝，验证只读核对固定资料。
- 实际Pebble对boot/clean/HALT各测试未写报错、真实Sync后报错。`clean-written-error` 的进程事件明确 `diskClean:true`、锁存481字节，随后两次CLI重开拒绝，无新启动ACK。
- 实际Linux进程记录23次SIGKILL、40次CLI拒绝、3次startup ACK：6种状态写错误、6个marker阶段切点、9个marker IO错误映像、1个错误后marker前切点及1个正常R03对照。子进程中状态返回错误由私有wrapper注入，底层完整成功分支确实调用原Pebble Sync；这不是物理设备EIO实验。
- marker IO分别注入Open、零/部分Write、短写无error、完整Write后error、fileSync前/后error、目录Sync后error、Close后error。错误合并、不成功ACK；只要文件存下（即使0/17字节）两次重开都拒绝。无marker的Open失败与marker前SIGKILL会恢复，明确记录为未覆盖，不能当锁存成功。
- 16并发共享副本只尝试一次HALT失败/锁存；并发及重复Close/Abort不清责任。配置/锁/CAS无副作用不锁存；不安全root不写marker。原HALT/未决intent与关闭guard消费者及初始化观测错误语义已受影响验证。

现场 `/tmp/superfast-terminal-fault-latch-20261016-jc64Hl` 保留（WSL Ubuntu-22.04，文件系统/环境raw），未留后台进程。GOOS=linux/amd64、CGO0、离线readonly构建，无共享工具链安装。

## 未覆盖与审查

只保证已观测错误且guard安全、marker实际保留下来的责任。介质无法保存、错误后marker前被杀、guard无法证明原根安全、恶意删除/整组回滚/克隆、外部freshness均未解决。正常R03对照确实可以接续，不把无error的普通崩溃一律当故障。

首次根/身份写、完成文件使原pending guard不再能证明安全的现场、意图/启用锚自身错误、底层资源Close错误没有全面接入；既有锚+log同时删除/同inode一致回滚等缺口保持。成功checkpoint后同run未clean仍拒绝，不新增迁移/清除开关。

race（WSL缺Go/C工具链）、真实掉电/磁盘满/设备EIO及全syscall故障覆盖、Android/iOS节点、独立工程和具名专业审查、新CI批准均not_run。实施者自审单独标明，不冒充独立批准。完整冻结、安全及阶段前置未闭合，不进入P2P、共识或资金。

## 精确集成请求与下一步

1. 钱包集成者审阅本批45份runtime hash和旧39份原件，才更新根 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`，接入fault独立向量、定向boot消费者与真实Linux故障进程入口。旧初始化“已返回boot错误也可R03接续”的测试必须按归档版本解释；新代码在marker存在时拒绝。正常SIGKILL无观测错误的R03保持。
2. 全局 `current.json`、SESSION_LOG、NEXT_TASK/MILESTONES/source-snapshot与manifest由钱包单写。本批只读handoff检查，真实输出与退出码见closing-handoff-check；不自行sync或认领他人dirty。
3. 后续先审查有限故障锁存与尚未接入的初始化/意图/锚/资源Close恢复边界，再经完整冻结/安全/专业及阶段门槛推进P2P。未完成里程碑，不提交、不保存完成版本或annotated tag。

本批机器入口：validation/source-manifest/changes/protected-source-check.json。管理者直接读取，不需回信。
