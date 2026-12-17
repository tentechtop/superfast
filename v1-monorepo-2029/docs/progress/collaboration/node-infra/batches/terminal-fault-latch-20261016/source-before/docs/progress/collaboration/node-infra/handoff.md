# NODE-INFRA-REPLAY-ENABLED-ANCHOR-20261015

状态：ready_for_review（2026-10-16），非里程碑/生产恢复批准。RESUME-007接续原批次，已有begin/contract与37份归档保留。旧35份runtime逐字节匹配。不写钱包、设备、共享协议/存储/资金模块、全局交接/manifest/根配置/版本/提交。

实际源码：`native/node-runtime/internal/boot/` 新增 `replay_anchor_codec.go`、`replay_anchor_linux.go`、`replay_anchor_linux_test.go` 及独立610字节向量；修改意图loader、session、非Linuxstub和旧测试调用。README补充边界。公开API/协议未改，复用Pebble、durablelog及原根身份lease/guard。

## 已实现

首次实际checkpoint变化前，在同一core mutex下读DB实际baseline，原durablelog同步空header，再O_EXCL/NOFOLLOW写入并同步 `infra-replay-enabled-v1`（0600、当前UID、单链接普通文件）。锚确认后才Append意图和写checkpoint。普通启动及无变化请求不隐式启用。

完整610字节锚固定原211字节根身份/network/storage/首run、root/log的dev+ino、完整138字节header、实际baseline标记/186字节point和摘要。启动、Append、checkpoint写前后、日志Close后的clean写前重核。首条意图before必须匹配baseline，其后沿用完整链、实际最终目标及保守clean要求。错误停用共享handle；HALT优先，未决意图不被重新启用绕过。

无锚旧日志（空header也包括）拒绝认领。部分锚拒绝；完整未ACK锚仅在原空日志与实际baseline一致时重新Sync接续。锚存在时日志缺失/换文件/错header不得降级未启用，不补建、截断、删锚或自动迁移。

## 实际验证

执行入口：`node docs/progress/collaboration/node-infra/batches/replay-enabled-anchor-20261015/verify.cjs`。15条正式命令全退出0，原stdout/stderr、执行源码与二进制hash保存在 `runs/2026-10-16T00-24-45-541Z/`。

- boot新增及受影响消费者17顶层/119含子测试、recovery 6/31、host 4/9，共27顶层/159含子测试。常规进程helper跳过，另由真实脚本调用；旧crypto/ledger/journal全套不重跑。
- 独立Python `anchor_reference.py` 构造610字节向量、11个非法变体；验证时只读核对，显式 `--write` 仅用于首次生成。
- 9个实际SIGKILL切点：启用前、原header后、锚打开、完整写后、锚同步后、意图ACK、DB ACK、方法成功ACK、clean关闭。各自明确恢复/拒绝，不用注入替代进程结果。
- 6个启用后真实负映像：日志缺失、同字节换inode、新空header、同inode错header、合法编码错baseline、错root inode；每个两次CLI拒绝，缺失日志未补建。
- 实际16次SIGKILL、5次startup ACK、22次拒绝；公开签名journal完整重放revision2，clean后的只读run再SIGKILL可接续。始终chainInitialized=false、fundsAuthorized=false。
- 注入单独覆盖5个启用边界失败无Append/无checkpoint写及共享停用、12个运行阶段×损坏组合、boot/关闭后重查、首条baseline链及HALT优先。原16并发CAS/复制handle、未知DB写消费者受影响重验通过。

WSL Ubuntu-22.04现场 `/tmp/superfast-replay-enabled-anchor-20261015-ka8v8Q` 保留，环境/文件系统raw已存，未留后台进程。仅Linux/amd64、CGO0、离线readonly依赖构建；没有恢复Windows构建/打包。

正式验证后仅补README与专属说明；代码/测试/向量未变，文档差异单独记hash，不重复同版测试。早期一次gofmt相对路径工作目录错误未执行，随后纠正并正式format通过；一次交接patch因同路径多操作被工具拒绝，未改文件，改用Update后完成。无业务失败被当通过。

## 边界与未验

本地锚不提供外部freshness或每次Append高水位。整组回滚/克隆、锚与log一起删除、同inode改写为内部一致旧前缀且DB匹配、恶意同UID/祖先替换、inode复用不在保证内。重开时同字节锚副本可通过，运行中换锚inode则拒绝。复制到不同root/log inode拒绝；同inode原根改名保持绑定，没有自动备份迁移。

前批缺口保持：意图自身/boot/clean/HALT未知IO，clean写报错却完整落盘，故障介质无法保存标记，初始化/登记/迁移不完整。成功checkpoint ACK后SIGKILL仍严格拒绝。阶段错误注入不声称真实磁盘满/掉电或每个底层syscall已测。

race（WSL无Go/C工具链）、真实设备故障/掉电、Android/iOS节点、独立工程审查、具名专业审查和新CI批准均not_run。完整F1–F8、安全与阶段前置仍未闭合；不能据此开启生产P2P、HotStuff或真实资金回执。

## 精确集成请求

1. 集成者审查本批39份runtime hash和旧35份归档，再更新 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`，纳入独立anchor向量、受影响boot测试及真实Linux激活/写入切点。旧无锚意图目录拒绝；不能补锚/删log绕过或用旧代码结果证明本版。
2. 全局 `current.json`、`SESSION_LOG.md`、source-snapshot/NEXT_TASK/MILESTONES和冻结manifest仍由钱包集成者独写；记录有限保证、不自动迁移及未验项。本批只读closing handoff检查退出1，实际提示源码/HEAD变化：`native/wallet-custody/recovery/mbedtls_minimal.h`、`recovery_provider.c`、`recovery_provider.h` 和 `tests/native/recovery-provider/recovery_provider_test_seam.h`。这些属于钱包并行工作，不认领、不覆盖，不自行sync全局。
3. 下一步优先闭合clean-close/boot/HALT未知写和初始化/登记恢复契约，再经适用审查/阶段门槛推进P2P连接与同步。没有完成里程碑，不创建版本、提交或annotated tag。

机器交付入口：`validation.json`、`source-manifest.json`、`changes.json`、`protected-source-check.json`。管理者直接读取，无需跨对话回信。
