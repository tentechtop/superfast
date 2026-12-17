# 节点账户事务候选协作交付审查

2026-10-13，F3-ACCOUNT-LEDGER-INTEGRATION-20261013，M0.04。节点对话“维护协作计划任务”在专属目录交付 accountledger，协调对话“继续执行 NEXT_TASK”核对当前源码、实际结果并登记有限范围候选。本批未接生产节点启动、RPC或钱包资金。

## 实际能力

新store从未认证的开发账户初始化，Prepare仅由自己的当前状态调用既有Plan，opaque句柄只属于原core；Store复制共享锁。Commit检查owner/used/revision/上下文/完整raw和投影，重新Plan，验证累计费用、revision和资源溢出，再在同一锁下发布完整账户map与费用/nonce/generation，并消费一次句柄。任何拒绝不留下部分扣款或消费。关闭保留墓碑、永久序列与代际；重开不复位，旧代际raw拒绝。

[交付](../collaboration/node-ledger/handoff.md)；[规范](../../protocol-freeze/account-ledger-candidate.md)定义当前API和范围。本地预算65536账户不是网络上限；LocalCommitted仅是内存发布，Durable/SignatureVerified为false，来源始终unverified_development_state。self/zero、EVM、关联权益及正式失败结算未实现。

## 验证与审查

生产者[validation](../collaboration/node-ledger/validation.json)记录10条命令：8个新包/Go/Python/Linux/环境命令exit0，handoff status0、check1按实际新源码差异记录且未sync。Go1.24.6 Windows13主测试/46含子测试PASS，Linux amd64实际46PASS；Python13场景43状态事实，复用旧独立Plan并未读取新Go。最初gofmt路径错误及后续真实格式化说明保留在生产者handoff。

协调者[证据复核](account-ledger-integration-2026-10-13/evidence-review.json)核对13来源绑定、20原始流、固定事实及ELF5212768B/SHA2562e8afff5ff076f24339865228bc23031dd78833d2bf2f5dfcb52182b3acf600f；只额外执行Go build-info读取，不执行测试二进制或重跑Go/Python。零FAIL/SKIP、事实/源码/二进制对应当前交付。

[独立源码审查](account-ledger-integration-2026-10-13/source-review.json)检查句柄归属、跨store锁、原子发布、失败不变与值复制；AI工程不是具名专业批准。24同句柄提交及复制Store竞争的goroutine均等待返回，最多一次成功。并发Snapshot测试缺少取样计数/启动屏障，不能保证原运行至少取样一次或和提交实际重叠；本批不宣称该项覆盖已证明。race缺CGO/C环境为not_run，未安装工具链。

## 登记与接续

7新F3draft→candidate0.31/235；旧228artifact元数据和LF来源保留，全部41pending/fullfreeze/专业/生产前置不因局部分项改变。软件版本不变，M0.04 in_progress，没有里程碑完成commit/tag。完整持久提交/恢复、可信历史与账户证明、设备内逐笔签名、真实链/资金和原生产品集成仍未完成。

节点对话保持自己交付记录所有权，协调者仅在全局状态登记candidate审查结果，不替它重写status或声明生产集成。后续集中完整账户/模拟上下文、共同序列封装与提交恢复；并发快照取样限度保留待加强，不以重复旧测试替代核心开发。实际静态/格式/冻结拒绝和handoff见[final-closing](account-ledger-integration-2026-10-13/final-closing.json)。
