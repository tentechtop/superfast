# 026 独立有限源码审阅

结论：接受该五行生产改动，未发现明确新增问题。仅源码判断与既有执行记录关联，不构成新动态验证、专业安全批准或完整节点验收。

## 生产行为

- `recovery.go:201–215` 增加边界注释及现有父 `Snapshot` 检查。子会话先核自身关闭状态，再检查父；父返回错误时原样返回该错误及零 `StateView`/`Status`，没有包装为成功、缓存父状态、设置 child.closed 或另造授权 token。
- 父 `boot/session.go:243–260` 同一 mutex 中按 closed → unknown → halted 返回 `ErrClosed/ErrUnknown/ErrHalted`。Close/Abort 的 `finish`、HaltKnownHistory、ReportDevelopmentFailure/stopPersistence 均在该父状态锁下发布相应终态。报告错误的原 cause 由原 API 返回/保存；子 Snapshot 传播父 Snapshot 的状态错误，不声称返回原底层 IO cause。
- `recovery.go:221–237` 的 Close 未改，仍关闭真实 journal，复制 Session 共用 core 和 closeErr。父拒绝不会提前关闭子，从而不会跳过子拥有的日志释放。若日志 Close 真实失败而父已关闭，原 Report 会 join 关闭错误与 cause，不能向已释放父持久保存责任；本补丁没有新增此保证。

## 锁与重叠范围

子 Snapshot 取 child.mu → 短暂 parent.mu；父 Snapshot 返回时 parent.mu 已释放，才进入 journal.Snapshot 的 journal.mu。子 Close 原路径是 child.mu → journal.Close，journal 锁返回后才可能 Report 父错误。正常父 Snapshot/finish/Halt/Report 不回调子，host 正常退出先关闭子再关闭/Abort 父，未见本改动新增的反向锁环。

父终止完成后新发起的子 Snapshot 必然在父检查处见到终态。与父终止重叠的读取可以先通过健康检查，再在父终止返回之后结束 journal 读取；允许在线性化于该检查处的重叠成功。不能将此补丁称为排空/打断在途 IO、自动关闭全部子资源、跨设备 fencing 或资金权限。

## 新消费者与既有 raw

新 Linux 消费者直接使用既有公开 recovery-v1 fixture、真实 boot/enrollment/Pebble/signed-journal；2场景×4父终止，终止返回后才开始每例12次拒绝样本。完整 live 状态、四个 aliases、零结果/父错误、日志锁保留与显式子关闭后的资源释放均有对应断言。

固定逻辑文件与 checkpoint/identity 原始 key 分开比较，未断言 Pebble WAL/SST/MANIFEST、时间戳或整个物理数据库目录不变。Report 的公开 synthetic cause 仅验证终态传播，不是注入真实 IO 故障。测试先结束只读区间，再用 Abort 清理、做 clean/unclean/HALT/latch 重启探测；正常 running 写不混入只读不变断言。

作者一次旧源运行有96项预期拒绝断言失败；一次修后定向 Linux CGO-race 记录有14个PASS条目、8新parent叶子例、96/96拒绝、2受影响child叶子例、零race报告。此批仅核准确源/raw/ELF身份及其声明边界，没有重跑 Go、二进制、C、JS或设备，也没有将该次调度扩大为所有并发交错证明。

`Trust=unverified_development_state`、production/finality/funds=false、无 Submit 保持。旧 F001/015 执行拦截、认证、专业审查和完整冻结均未关闭。
