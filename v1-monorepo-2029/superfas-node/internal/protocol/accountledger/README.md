# 隔离账户事务候选

`NewDevelopmentStore` 从显式未认证的开发账户、参数和高度初始化；`Prepare`
在自己状态上调用既有 `accountplan.Plan`；`Commit(handle, exactRaw)` 校验owner、
永久序列、版本/规则上下文、完整raw、使用状态和累计费用，再一次发布内存状态。
失败不消费句柄、不收费、不留下部分更新。`Inspect`/`Snapshot`均返回独立副本。

Store包装复制共享私有core与mutex；准备句柄复制共享一次消费状态。关闭墓碑和
重开的nonce/代际均由Plan保留。整store revision提供保守过期规则，任何其他提交或
开发上下文更新都使旧准备失效。`AdvanceDevelopmentContext`仅是开发测试控制，
固定网络、不可回拨高度，不产生生产治理或历史真实性。

本地开发账户预算65536仅约束这个内存候选，不选择协议账户上限。调用者不得并发
修改同一传入raw切片；返回对象与已存状态完全隔离。费用累计不选择奖励/销毁分配，
失败不收费只描述隔离候选，不冻结正式失败结算。

没有数据库、耐久性/恢复、认证链、签名、RPC、EVM或真实钱包接入；self/zero、
合约、关联权益等按既有Plan拒绝，不放宽。当前不是M1/M3完成。

规范与实际命令见 `docs/protocol-freeze/account-ledger-candidate.md` 和
`docs/progress/collaboration/node-ledger/handoff.md`。
