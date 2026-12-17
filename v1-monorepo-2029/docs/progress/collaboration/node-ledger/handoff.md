# 节点账户事务候选交付

批次 `F3-ACCOUNT-LEDGER-CANDIDATE-20261013`，版本 `0.1.0` draft，归属M0.04。
负责人：对话 `01a13353-fb8e-7d60-a28a-7c5aaa4a421c`（维护协作计划任务）。
状态：代码和有限范围验证完成，`ready_for_review`；协调者审查/登记未完成。

## 实际源码与接口

- `superfas-node/internal/protocol/accountledger/store.go`：显式开发初态、独立state、opaque准备句柄、完整raw校验、重新Plan、一次内存发布及开发上下文切换。
- 同目录 `store_test.go`、`vectors_test.go`、README：独立接口/并发/失败/别名验证与固定状态资料消费。
- `tests/vectors/transactions/account-ledger-v0.1.json`、`account_ledger_reference.py`：13状态场景/43条事实。Python复用旧独立Plan参考，只新增store/handle/revision/累计费用状态转换，没有读新Go或重新验证旧codec/crypto。
- `docs/protocol-freeze/account-ledger-candidate.md`：最小API、事务、资源预算、错误/失败与未覆盖边界。

初始化：`NewDevelopmentStore(DevelopmentState)`；准备：`Prepare(raw)`；核对：`Inspect(handle)`；提交：`Commit(handle, exactRaw)`；独立状态：`Snapshot()`；开发变更：`AdvanceDevelopmentContext(scope, parameters)`。

Prepared只归属创建它的私有core，不接受外部投影/快照或可信bool。Store包装复制共享core/mutex。任何提交或开发上下文变化递增整store revision，保守使其他旧准备过期；失败不消费句柄，成功一次消费。完整raw与原准备/hash/Plan投影保持匹配，提交重新Plan。发送/接收账户、费用累计、nonce/generation、revision全部检查完后一次替换state指针。

关闭保留墓碑和递增代际/永久序列；重新收款保留它们；旧代际raw拒绝。费用累计不决定销毁/奖励/受益分配。此包明确表示未认证开发状态与本地内存提交，回执`LocalCommitted=true`、`Durable=false`、`SignatureVerified=false`；没有签名或资金权限。

本地候选预算65536账户，超限拒绝。这不是网络账户上限；完整生产资源参数仍须集中冻结。对self/zero、非普通账户/EVM/关联权益沿用Plan拒绝。

## 命令与实际结果

完整参数、环境、时间、actual exit、stdout/stderr原始哈希在 [validation.json](validation.json)，精确源码/只读依赖在 [source-manifest.json](source-manifest.json)。执行脚本 [verify.cjs](verify.cjs) 从仓库根运行，各输出不得覆盖已有记录。

| 验证                                    | 实际结果                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 新包gofmt、Go 1.24.6源码测试、vet       | exit0；13主测试、46含子测试PASS、0失败                                                         |
| Python固定状态资料重放                  | exit0；13场景、43事实、三个固定数值锚点，未读取新Go                                            |
| 隔离Linux amd64测试ELF编译、WSL实际运行 | 两命令exit0；46 PASS、0失败；仅新包消费者                                                      |
| race前置环境                            | 实际检查：主机CGO=0且无gcc，WSL无Go/C编译器；race为not_run，普通并发测试真实执行，未安装工具链 |
| 全局handoff:status/check只读观察        | status exit0；check exit1提示源码变化，记录真实路径，未sync覆盖协调者摘要                      |

覆盖成功转账/关闭/重开和旧代际拒绝、两相同nonce竞争、24个同句柄并发提交只一次成功、错store/零句柄、完整raw替换、规则/高度/参数变化、余额/nonce/代际/费用/revision/资源溢出、失败完整状态不变、输入/返回独立副本、复制Store共享同步，以及100次交替提交期间并发Snapshot宽整数守恒。

最初两次交互式测试命令把gofmt的路径相对node工作目录写错，gofmt报路径不存在，Go测试本身通过。随后从根目录实际gofmt全部新Go，再由正式脚本核对gofmt空输出及当前哈希并重新运行新包。未把组合命令的最后exit0当格式化通过。该问题没有修改旧模块或向量。

自查：核对一次发布前无外部callback/IO、失败不消费、不遗漏费用/序列、错store拒绝时不读取他人core下的mutable used、immutable map共享和资源超限。自查不作为独立/专业审查；需协调者按同源源码/证据复核后登记。

## 保留未完成与协调者动作

本批仅是隔离内存事务候选，没有持久化/fsync/崩溃恢复、可信历史/余额、创世/共识链、生产交易签名/失败收费、EVM或钱包资金接入。不得标M1/M3完成。下一阶段先闭合完整提交/恢复契约，再按M1.02依赖实施耐久存储和进程故障验证。

没有共享接口变更请求，accountplan/accountwire及节点go.mod没有修改。请协调者：读取此包与source-manifest，复核46测试/43独立事实和关闭重开/原子边界；有新发现时运行受影响检查；然后单一更新manifest/current/日志/生成交接。软件版本、提交/tag和生产资金入口仍由协调者按完整里程碑验收管理。

本对话早期误接的钱包诊断及全局编辑已完整保存于 [role-correction.md](role-correction.md)，协调者正在接回钱包核对。完成分工核对后，只修改本批授权节点路径，不再操作共享模拟器或全局维护文件。
