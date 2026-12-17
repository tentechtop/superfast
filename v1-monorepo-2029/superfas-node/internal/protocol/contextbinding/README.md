# 完整共识上下文绑定

`contextbinding` 复用既有 strict contextwire decoder 与 contextid ID/COMMIT 关联，
把 PREPARE、COMMIT/对应 PREPARE、EXIT 绑定到调用方给定的完整七字段 context。
详细顺序、字段与边界见 [契约](../../../../docs/protocol-freeze/consensus-context-binding.md)。

包括完整 256 位 ChainIDLE，任何域不同均拒绝，不用部分网络信息相等替代。
绑定和每次 Snapshot 都独立复制 bytes；零对象及任何失败无部分结果。
公开投影只含完整语法值、旧 proposition ID、Meaning 与
`Trust=unverified_given_context`，没有认证、票权、签名或证书许可。

新消费者从 `CONTEXT_BINDING_VECTORS` 指定路径读取独立固定资料；根执行
新 vet/交叉编译/实际 Linux 测试，作者仅格式化，不重跑旧 codec/ID 套件。
真实 expected 来源、历史有效集合、TC/QC 验签、Safe1、耐久签票、生产节点、
原生平台、完整共识安全/活性及专业批准仍待完成。
