# Account wire 他人产物交叉静态审查

审查者：`/root/account_wire_owner`。状态：`passed`，未解决发现 `[]`。
固定源及 LF SHA256 见同目录 `cross-review.json`。本次仅审查 root 编写的
`wire_test.go`、独立 Python 参考及 fixture、书面契约和 CI 增量；不把本人编写的
`wire.go` / `README.md` 记为交叉审查对象。

严格 typed fixture loader 消费完整 contract 的 17 项，拒绝未知字段和尾随 JSON，
固定 4 份完整声明、63 个 Decode 分支、24 个 Encode 分支及 12 个正向分支。
三个家庭在拼接名称前检查实际 case ID 非空且家庭内唯一。四个顶层测试覆盖
完整字节/全部字段与固定错误先后、所有合法对象 proper prefixes、输入/输出所有权
和输入/输出预算各自方向。未把 Encode/Decode 自己互相往返作为唯一独立事实。

Python 按书面字段顺序以 `struct` / 固定字节独立实现，没有读取 Go 源或输出。
`verify()` 每次普通重放也核对六个固定字节锚；87 个事实为 12 正向、75 拒绝。
零金额/零地址、最大整数和反向声明高度只作为语法载体。关闭的隐藏非零 Amount
拒绝，没有给 Close 添加实际可释放余额、nonce 推进、费用或签名接受规则。

两项前置静态发现已修复：最初 Go loader 没有声明 fixture 顶层 `contract`，以及
参考脚本最初只在生成模式运行锚却在普通模式输出相同锚数量。root/参考作者修复
为完整 typed contract / 实际 ID / 固定数量，以及每次调用 `verify_anchors()`。
初稿与生成时原始快照保留；没有将这些 pre-Go 修复写为 Go 测试失败，也没有删除
或再生成原 87 个事实。

CI 新增本批 Python 重放及上传；现有 node `go test ./...` 自动包含新 package。
该工作流保持 Linux 范围，没有恢复 Windows，也没有把未运行远程 CI 记为通过。
参考算法显式依赖 Python 标准库；实际进程启动还装载 `_distutils_hack`，环境来源
须按真实 runtimeFiles 绑定，不能泛称所有装载文件都是标准库。

本审查没有执行 Go、Python、网络、原生资金签名或账本验证；运行结果由 root
独立保存。它是工程交叉静态审查，不代替完整冻结、具名资金/密钥专业审查、
真实 Android/iOS 安全签名、账户生命周期和关闭原子性。
