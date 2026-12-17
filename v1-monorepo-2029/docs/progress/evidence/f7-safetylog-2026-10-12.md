# 完整拟签记录与持久停用代码

批次 F7-SAFETYLOG-20261012，M0.04 / F7，2026-10-12。新增节点 `safetyrecord` 与 `safetylog`，复用上一批实际同步文件边界，保存完整拟签消息、拒绝同阶段同轮次重复或冲突，并在明确停用后让重开继续拒绝写入。固定单 key 与完整 Context；没有接入投票、实际签名或资金执行。Windows 交付取消决定继续适用。

## 要求与实现

| 要求                             | 新代码行为                                                                                                    | 本批证据                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 安全记录不能只有不明 payload     | 严格 Bind / Intent / Halt 编码，完整七字段 Context、keyID 和原始 PREPARE / COMMIT / EXIT，错误返回零值        | 独立 Python 固定 bytes、全部截断、未知枚举/长度/union、复制与预算检查               |
| 记录必须绑定同一上下文和身份     | JournalID 按完整规范 Bind 域分离，首记录精确绑定；完整重放验证语义，拒绝多 Bind、错误上下文或停用后的记录     | 实际文件、七字段及 key 逐项变更、整幅映像拒绝且文件保持                             |
| 同一签名阶段和轮次只能存一个命题 | 相同字节返回 AlreadyRecorded 和零 Receipt；不同字节返回 Conflict；COMMIT 不新增“本机必须先 PREPARE”的协议条件 | 两阶段独立、重复/冲突、重开保持；不把接受的语法记录当作可签许可                     |
| EXIT 边界不可后退                | 保存完整 EXIT，最大 target 作为本地 exitedBelow；低于边界的 PREPARE / COMMIT 拒绝                             | 单调边界及独立 transcript，在 Linux 文件实际重放                                    |
| 明确停用不能因正常重启消失       | Halt 完成同步后成为 terminal，无 Reset；同样 Halt 不再追加，后续 Intent/不同 Halt 拒绝                        | Bind、Intent、Halt 三个独立子进程 ACK 后 SIGKILL；重开持久 Halt 拒写                |
| 未知写结果不能继续使用旧状态     | 底层错误或错关联 Receipt poison 当前共享 Store；仅正确同步回执后应用内存                                      | 两次完成写后返回错误的 wrapper 注入、错回执、预算失败；注入与真实进程 kill 分开计数 |
| 前缀核对不能伪装成防回滚         | 观察 sequence/digest 只核对既有记录；失败不初始化 Bind，缺文件不创建 Header                                   | 五个固定前缀案例、缺失与不匹配拒绝；nil/陈旧匹配约束接受合法旧前缀明确列为检测盲点  |

精确格式、API 和权限边界见 [safety-log-candidate.md](../../protocol-freeze/safety-log-candidate.md) 与两个新包 README。全零标识只作为语法资料；没有密钥生成、签名或真实网络身份。COMMIT 语法接受不验证 QC1 / Safe1 / 锁，EXIT 记录也不是已进入轮次的证明。

## 实际运行与独立对照

[final-native.json](f7-safetylog-2026-10-12/final-native.json) 保存 10 个实际命令，全部 exit=0，20 份原始 stdout/stderr 与摘要；运行时间为 UTC 05:43:22–05:43:46。Go1.24.6 Windows 宿主明确 GOOS=linux / GOARCH=amd64 / CGO=0，offline / local / readonly，隔离 cache/tmp；gofmt、仅两个新包的 vet、两个独立 ELF 构建及 WSL Ubuntu-22.04 实际执行。没有构建 Windows 产品，也未重复运行旧 durablelog、编码、密码学、模型或钱包确认测试。

codec 为 7 个顶层 / 7 PASS；store 与独立 external-package integration 合计 18 顶层 / 138 PASS。总数 **25 顶层 / 145 PASS，其中一个是父进程无操作的子进程 helper，实际功能顶层为 24 个**，无 FAIL / SKIP。三个真实子进程分别在 Bind、Intent、Halt 确认写入后被 SIGKILL，完整固定文件字节/序列/摘要与重开状态核对通过；它们不是所有 ACK 前切点或断电测试。

实际 journal 位于 Linux `/tmp`，Statfs 为 `0xef53`，测试拒绝 DrvFS/9p；仓库 `/mnt/f` 仅提供固定资料和 ELF。16 个 source/dependency/doc 绑定在正式运行前后保持。旧 node go.mod、旧 durablelog 与全部 122 已注册 artifact 保留。

[final-python.json](f7-safetylog-2026-10-12/final-python.json) 是实际 bundled CPython 3.12 标准库独立重放：11 个固定记录、36 个 codec 案例、26 个语义 transcript、5 个 prefix 案例、1610 个严格短前缀，5-record 完整 durable frame / SHA256；不调用 Go 构造期望。Python source、语料及实际标准库 provider 路径/摘要保留。

初始独立生成在首次 Go 执行之前实际 exit=0，原报告 [generated-python.json](f7-safetylog-2026-10-12/generated-python.json)、[generation-command.json](f7-safetylog-2026-10-12/generation-command.json)、原始 stdout/stderr 及两份完整生成源快照均保留。最终重放使用另一输出名，不覆盖生成证据。

独立工程审查见 [engineering-review.md](f7-safetylog-2026-10-12/engineering-review.md) 及相邻 JSON；审查者未编写 Go 实现，独立构造 Python 资料，核对代码、原始命令、source/provider/ELF 与实际子进程关联，不重新运行已通过分项。此项不替代具名专业审查。

## 发现、修复和未完成项

正式运行前静态审查发现：带非空 PrefixConstraint 的缺文件 Open 曾先创建 Header 后才拒绝缺失记录。实现改为只读 Lstat preflight，sequence=0 也先拒绝；约束失败不进行初始化。这依赖 durablelog 已明确的稳定私有路径前提，**不是防止恶意同 uid 更换路径的原子全局 fencing**。修复发生在正式执行之前，没有捏造失败测试或删除负向案例。

本批成功持久化显式 Halt，不保证磁盘已失败时还能保存所有故障事实；poison 只限本实例。没有 prefix 或只给陈旧匹配 prefix 时，完整合法旧前缀仍可被接受，丢失 Halt 不能自动补回。成功 Open、Halted=false、Receipt 或重复命题均不赋予签名权限，也不能解除宿主已知的不安全状态。

完整 lock/highQC1/viewFloor/STATUS/leader outbox/finalProof/commitIntent/appliedHead/跨高度恢复、可信新鲜性锚、同 key 全局 fencing、真实注册/历史、账本/账户与完整 F1–F8 仍未完成。物理断电、真实 disk-full、race、Android/iOS 持久化与安全密钥、专业审查和钱包真实签名/转账未运行。没有测试吞吐、出块或链最终确认。

Ubuntu CI 新增独立 oracle 重放和证据上传，新包由既有 node vet/test 入口覆盖；远程 CI 仅配置。新增十项 draft，候选 0.16.0 / 132 artifact，旧 122 的版本、状态和 LF SHA 保持；完整冻结仍 ready=false / 41 pending。状态、会话日志、适用静态检查、freeze:ready 拒绝与 handoff:sync/check 的实际收尾记录保存为 final-closing.json。M0.04 仍 in_progress、系统和钱包仍 not_release_ready。
