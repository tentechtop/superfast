# 节点基础设施启动与恢复交付

批次 `NODE-INFRA-BOOT-RECOVERY-20261015`，`ready_for_review`。日期 2026-10-15。
角色仅为节点基础设施；钱包、Android、全局状态及最终集成由钱包集成对话维护。
本批为阶段 1 的有限可运行前置，未完成整个阶段或里程碑，不提交、不改版本、不打 tag。

## 范围与接手核对

精确可写范围为 `native/node-runtime/`、本交付目录及 `.build/collaboration/node-infra/`，见
[status.json](status.json)。没有修改原账户/签名/Pebble 源码、钱包、ADB、根配置、
全局 current/SESSION_LOG/冻结 manifest。初始 `handoff:status/check` 均 exit0，659 源摘要
一致，当前为 M0.04；原始输出见 [baseline-handoff.raw](baseline-handoff.raw)。

核对实际函数和最新证据后的结论：

| 模块 | 已有行为与当前缺口 |
| --- | --- |
| native/node-storage | Pebble 1.1.5、完整批次校验、`Commit(pebble.Sync)`、Get 复制、未知写停用、独占目录，已有 Linux/Android shell 有限证据；尚无节点启动接线 |
| accountledger | owned Prepare/Commit、重新 Plan、一次内存 state 发布、费用/永久 nonce/代际；没有可信历史或数据库权威 |
| accountjournal | shadow 全部校验后真实单日志 Append、一次 publish、完整 unsigned 重放；仍为固定未认证初态，没有共识 |
| account-execution-candidate | 完整 envelope 验签 → 私有 ledger；资金授权/生产 suite 尚未成立 |
| account-signed-journal-candidate | 同一日志记录完整 envelope/候选 TxID，重开再次验签与重算；LocalDurable/CryptographicMatch 不是最终确认 |
| 原 superfast-node main | 只读 runtime API、chain=null、ready=503；没有存储生命周期 |

这里是定向源码核对，非上述模块完整审计。旧同版套件没有重跑，旧失败/未覆盖项保留。
参考 sol 的 Run/RunContext/runContext 资源所有权和 context 取消结构，本批直接依赖现有
Superfast KV 和 API，不复制另一份账户算法、旧 slot、深度最终性、配置、资产或密钥。
参考文件/已有模块及本批源码原字节哈希见 [source-manifest.json](source-manifest.json)。

保护核对见 protected-source-check-final.json：全局快照实际覆盖的 27 个依赖源码均匹配；
35 个依赖/参考文件当前原字节均与本批读取时哈希一致。第一次聚合误把快照故意排除的
5 个 README 算作不匹配，原观察保留在 protected-source-check.json，修正只影响分类。

## 实际实现

- `native/node-runtime/cmd/superfast-node-infra/main.go`：独立 Linux 运行入口；明确提供数据目录及网络三元组，SIGINT/SIGTERM 取消。
- `host.go`：先检查参数/绑定 loopback，再打开存储；同步启动标记之后才输出 startup ACK。直接复用现有 read-only API，排空 HTTP 后写 clean 标记；异常路径保留 unclean 并释放资源。关闭错误向上返回。
- `internal/boot/`：专属私有目录/Pebble 独占、完整网络绑定、随机公开 storage/run ID、u64 启动序号、211 字节严格校验记录；正常/非正常重启识别。缺失、损坏、未知版本、错网络和序号耗尽拒绝启动，不重置或发布前缀。
- `testdata/`：按书面契约单独生成完整 211 字节期望与独立小端锚点；不是从新 Go 输出反填。
- `README.md`：输入、状态、持久边界、格式、资源/权限/失败及尚未通过的门槛。

最小宿主接口 `infraruntime.Run(ctx, Config, output)`；boot 仅在此模块 internal 使用。
数据位于 `<data-dir>/infra-kv-v1`，不接账户余额或 signed journal，不建立两套资金权威。
`infra_started.storage` 是本地配置/进程事实；无公钥认证意义。启动序号不是区块高度。
完整规范与 CLI 参数见源码 README，无共享 RPC/schema 修改。

## 适用验证与运行证据

[validation.json](validation.json) 汇总实际 13 条命令、平台、覆盖和未运行项；
[latest-validation.json](latest-validation.json) 指向不可覆盖的本次 run 原始 stdout/stderr、
退出码及 ELF hash。验证入口为根目录 `node docs/progress/collaboration/node-infra/verify.cjs`。
脚本每次创建独立 run 和 WSL 临时目录，不覆盖旧证据；只运行新增消费者。

| 要求 | 实现/实际验证 | 结果 |
| --- | --- | --- |
| 完整本地格式、版本/长度/语义边界 | record.go + 独立 Python 资料；全部 211 个截断前缀、211 个单字节改动、重算 checksum 的非法语义与尾部拒绝 | boot 新消费者通过 |
| 同步启动、独占、绑定、正常/非正常恢复 | session.go、path_linux.go；真实 Pebble 文件、重开、第二 owner、三项网络分别漂移、损坏/缺失/耗尽拒绝并保留原记录 | boot 9 主测试/29 含子测试，0 失败 |
| unknown 写不返回能力、不重试、共享关闭 | 私有 faultStore 分别模拟未写报错/已写报错；关闭/Abort 重复调用只关闭一次并保持错误；路径权限漂移拒绝 clean | 同一新 boot 消费者通过；不是磁盘故障实测 |
| 原 API、进程身份、只读权限与启动失败释放 | host.go；真实 HTTP 的 runtime/live/ready、POST405、坏 Host400；cancel/错配置/占用端口无数据库副作用；输出失败后 unclean | host 3 主测试/8 含子测试，0 失败 |
| 真正 CLI 的启动 ACK 后强杀与恢复 | process_test.py；4 次成功启动，另 2 次独占/错网络进程拒绝；GET runtime 身份匹配、chain=null、ready503；SIGTERM/SIGKILL | 序号 1→2→3→4，new→clean_restart→unclean_restart→clean_restart，storageId 恒定，run/instance 均更新 |
| 代码/依赖/构建 | gofmt 空输出、Linux go vet、cached module verify、2 个 Linux test ELF + CLI 构建及 `go version -m` | 13 命令均 exit0；Go1.24.6/CGO0/Linux amd64、WSL ext2/ext3 |

Linux 实际目录 `/tmp/superfast-node-infra-20261015-EA9VHx`；全部测试及 CLI 已退出，
不留运行节点/后台 worker。目录保留公开测试数据库/ELF供核对，不涉及钱包或秘密。
Windows 未构建/打包；Android、ADB未操作。race 未运行：CGO0，WSL无Go/C编译器，未安装工具链。

第一次准备命令曾在模块 cwd 错用仓库相对路径，Copy-Item/Python 报不存在且未改文件；
之后用正确路径生成资料并执行正式验证。原失败没有作为通过计入。初步主机-target vet
不计 Linux 行为；正式定向 vet 和行为结果来自上述固定 Linux 配置。

行为验证后仅修正 session.go 的一处注释：明确同步后的目录 guard 仍可失败，不宣称
全栈同步后无分配。没有改执行语句、测试或契约；旧 ELF 对应的原源码哈希保存在
execution-source-manifest.json，当前注释版本哈希在 source-manifest.json，不重复同版行为。

## 自查、限制与下一步

已逐项自查：只读 API 原样复用；无旧协议导入；启动 ACK 晚于同步；错误关闭不写 clean；
失败不自动重建元数据；完整网络绑定；共享关闭/无可变返回别名；没有第二账户存储权威。
此为作者自查，独立工程审查 pending，专业审查 not_run，不据自查升格验收。

首次在 running 记录同步前终止可能留下无记录 KV 目录，下次按契约拒绝并保留现场；
本批没有修复/清库工具。clean 记录不保证后续 DB Close 成功；Close 报错仍导致进程失败。
物理掉电、磁盘满/故障、恶意同 UID/祖先路径替换、全库回滚/克隆、known HALT、签名
防双签/可信新鲜性及完整恢复尚未解决。正式创世、认证历史/状态根和完整 F1–F8/安全/
专业前置仍未闭合，不能接生产资金，不能进入真实共识、最终回执或质押发行验收。

建议下一批先由集成者审查并接入检查入口；节点侧按阶段 1 继续核对数据目录恢复与
未来权威状态提交契约。进入 P2P 批次前，先集中核对现有 contextstream/Borsh、已确认
认证/网络隔离/重放/资源规范及冻结前置；不因为本批启动成功直接接共识或资金。

## 精确共享文件请求（仅交集成者）

1. `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`：源码审查后增加命名的 Linux-only node-infra 检查，调用模块 go vet/test/build 及实际 CLI 恢复消费者；CI具备编译器时运行适用 race。不得恢复 Windows 交付。
2. `docs/progress/current.json`、`SESSION_LOG.md`、`source-snapshot.json`及生成的 `NEXT_TASK.md`/`MILESTONES.md`：登记有限启动候选、上述证据及未完成项，然后由集成者统一 sync/check。保持 M0.04和冻结/阶段门槛。
3. 暂无资金接口或协议 manifest 变更请求；本批不请求替换原生产 main。未来生产接线需先满足既有前置并另行审查。

收尾只读 check 实际 exit1，首个错误为“生成视图过期: docs/progress/NEXT_TASK.md”；
见 closing-handoff-check.stderr.raw。初始 check 为通过；收尾观察到 current.session.activeWorkPackage
已为 M0.04，而初始为 null，未推断修改来源或改写全局状态。检查在视图过期处停止，
没有获得完整 closing source-drift 清单；不能称全局交接已通过。本角色未执行 sync，
由集成者核对并同步，不用重写全局摘要掩盖差异。
