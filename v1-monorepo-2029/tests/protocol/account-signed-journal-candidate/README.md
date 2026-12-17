# 完整签名开发账户日志

独立 `accountsignedjournal` 模块复用已有完整 envelope 验签与账户执行候选，
将完整已签输入及候选 TxID 同步保存到单一 `durablelog`。完整定义见
[契约](../../../docs/protocol-freeze/signed-account-journal-candidate.md)。

提交前由独立 owned development executor 完成 Prepare、Inspect、Commit，
所有新层状态、查询索引与 receipt 资料分配完成后才写日志；Append 成功后
仅一次发布 private state。完整重开逐条再验签并重算账务，不修复或跳过坏尾。
重复相同完整 envelope 不再次扣款，查询只返回 replay view，不补造原 live receipt。

LocalDurable 与 CryptographicMatch 分别只记录本地同步和完整字节主体匹配。
初态/历史仍未认证，Finalized、ProductionAccepted、FundsAuthorized 恒为 false。
没有签名、外部 store/verifier 注入、改 scope/参数或生产 RPC 接入。

依赖版本及 go.sum 沿用已锁的 execution/proof 候选，没有安装依赖或修改原
节点 go.mod。实际 Linux 新消费者、故障及审查由根证据记录；作者只格式化，
未运行新旧功能套件。完整冻结、专业、设备逐笔签名、可信状态、共识最终性、
known HALT/外部新鲜性/反回滚与其他平台持久化仍待完成。
