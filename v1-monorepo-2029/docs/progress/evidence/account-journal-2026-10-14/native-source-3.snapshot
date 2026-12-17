# Linux 开发账户事务日志

`accountjournal` 把完整 unsigned 原始账户输入同步记录到既有 `durablelog`，
在相同、未认证的给定初态上严格重放，并提供开发账户状态与独立复制的查询。
完整规范与精确字节布局见 [契约](../../../../docs/protocol-freeze/account-journal-candidate.md)。

真实文件 Append 之前使用独立 shadow `accountledger` 完成全部账户/费用检查和
新层的 state/index/receipt 分配；同步返回成功后只发布一个私有状态指针。
失败不发布，I/O 未知、guard 或同步错误会 poison 当前实例，Snapshot/Lookup
不能返回成功。重复原 raw 不追加或重复扣款。复制包装共享同一关闭与 mutex。

只有实际 Linux 同步追加产生 live opaque Receipt；读取与重开只提供 replay
资料。RawID 是 SHA256(unsigned raw)，不是协议 transaction ID。所有认证、
最终性与资金授权标记恒为 false。没有修改规则/高度、外部句柄、RPC、生产
入口或签名接口。初态指纹与日志摘要不认证输入，也不防全日志回滚。

实际验证由本批根证据记录，本文不预填通过。known HALT、可信历史/外部
单调锚点、完整 F7 恢复、真实资金、专业审查与 Android/iOS 原生持久化仍待
完成。旧 durablelog 的内部同步后分配和 Go OOM 属于已记录的运行时边界，
新层预分配不能被解释为整个设备绝无同步后失败。
