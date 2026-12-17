# 节点恢复交付的版本化集成审阅 · 2026-10-15

本对话只读审阅节点角色交付，没有修改 `native/node-runtime/`。先将旧 signed-state-recovery 清单的25份原字节保存到 `exact-delivery/` 并逐份匹配，再核对后继 known-HALT 清单的26份当前源。旧版本允许坏日志恢复后重新启动；后继明确改为成功确认已知HALT后永久拒绝。不能用旧CLI消费者批准后继版本。

续核时节点已启动 INIT-IDENTITY 批次，当前 `halt_linux_test.go` 出现新漂移，校验按预期拒绝。后改用节点新批次 `source-before/` 中与known-HALT清单完全匹配的26份归档，另存 `exact-known-halt/`。本报告批准范围只到这两份精确旧交付；不批准正在改动的初始化批次。新Linux入口已接线，实际对新checkout执行的CI/race仍须后续运行，不能拿本报告代替新代码验收。

有限源码审阅：开发配置的严格完整载体/网络/namespace/初态绑定；完整已签日志重放先于HTTP Serve和startup ACK；本地checkpoint的完整编码/owned CAS/原前缀哈希；未知写停止、关闭顺序与无Submit/RPC资金入口。对后继另核对HALT在任何重开写前判定、共享mutex与副本停止、无清除入口、Close不写clean、bootstrap先匹配、明确历史错误与配置/锁/未分类I/O区分。关键新增及受影响测试、真实CLI/Pebble ACK/SIGKILL消费者和原始执行记录均有对应来源。源码审阅不是具名专业批准。

两批各自实际命令/ELF/原始输出来自节点交付，协调者核对但不重复已过业务套件。旧批13主/51含子测试及4 ACK/4拒绝；后继17主/50含子测试、2 ACK/5拒绝和真实HALT同步ACK后SIGKILL。普通Go测试中的helper有意跳过，后续真实进程消费者确实调用，不伪称普通套件未跳过。真实掉电、磁盘故障、race、App宿主和完整恢复仍未验收。

已接线：`package.json` 的 `test:node:infra`、root check的Linux分支及foundation的race环境。新 `scripts/check-node-infra.mjs` 对当前模块做格式/依赖完整性/vet/Go测试、构建CLI及boot helper，再运行后继的实际进程消费者。Windows明确拒绝执行；plan模式不创建工作区或跑测试。当前只验证脚本语法、普通/race命令计划及YAML结构，不将新wrapper或远程CI/race标为运行通过；没有重复两个已过Linux批次。

接线保留旧fixture与新HALT预期，不会恢复旧“修回即启动”分支。后续节点初始化批次仍由节点角色拥有；集成者将其新变化与本批已审hash分开核对，source snapshot不是审核或业务批准。完整F1–F8、安全和阶段1依赖不提升。

未关闭：首次初始化中断、未知写/HALT未落盘、损坏checkpoint与其他未分类故障、整个目录回滚/克隆、新鲜性/fencing、对抗同UID外部路径替换的完整威胁边界、物理故障、专业审查与真实链。日志Snapshot后按路径另开FD求指纹依赖当前私有/稳定目录使用契约，不能据其本地hash声称抵抗恶意同UID改写或全局防回滚。后续错误码新增时应重新审查 `REPLAY_` 分类，不能自动视为已证明历史故障。

实际版本与来源核对见目录 `review.json`。没有软件版本提升或完成里程碑/tag；不推进未满足前置的P2P/共识或资金。

CI适配续记：INIT-IDENTITY新增了空根先完成身份再登记日志的契约，旧known-HALT Python消费者会先创建日志目录，因而不适用于新模块。根CI入口现根据明确的身份模块存在与否选择这两个固定公开消费者之一，当前plan选择INIT-IDENTITY；完整Go回归仍执行。新消费者的公开临时目录/进程/切点源已读取核对，不代表正在开发的初始化实现通过了集成审查或CI。此根入口另存修改前源码和明确0.1.1修订，candidate0.57.1记录关联，不覆盖原0.57观察点。
