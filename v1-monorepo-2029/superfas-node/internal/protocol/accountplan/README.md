# 原生账户计划候选

`accountplan` 按 [固定候选规范](../../../../docs/protocol-freeze/account-plan-candidate.md)
在调用方给定的普通账户、参数与完整 unsigned raw 上计算转账或关闭投影。
所有状态与规则来源均未认证，`Snapshot` 的 bool 仅表示候选数据存在。
金额中间运算使用 Go `math/big`，各输出限制为现有测试 carrier LE256；nonce
与代际使用现有测试 carrier u64，不选择正式账本宽度或经济参数。

没有 Apply、Commit、签名、RPC、数据库或生产入口接入。self/zero 普通转账、
合约与系统账户、EVM、关联权益、失败收费和真实耐久资金提交不在本候选覆盖内。
零值与任何失败均无候选快照；输入不变，每次快照返回独立 raw 与值字段。

`plan_test.go` 消费独立 stdlib Python 产生的公开事实，并单独检查零值、错误
优先级、完整输入/输出、复制、守恒和并发只读消费者。实际命令及平台结果由
本批证据记录给出；源码存在不表示这些验证已经执行，也不表示协议冻结。
