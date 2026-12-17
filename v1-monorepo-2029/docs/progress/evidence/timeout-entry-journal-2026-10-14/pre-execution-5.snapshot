# TC 验证与本地 view-floor 日志

新独立模块把完整给定历史集合的 PoP、TC 原 EXIT 字节 BLS 聚合验证、严格
全 W quorum 与真实同步追加组合。完整契约见
[说明](../../../docs/protocol-freeze/timeout-entry-journal-candidate.md)。

全部 supplied 成员及 canonical keys 唯一，完整七字段 context、namespace、
权重/PK/PoP 都纳入 bootstrap 域。Strict target 增长后只保存收到的 TC 与 floor，
不把它写成自己的 EXIT 签名意图。Append ACK 精确关联通过才一次发布，失败/
未知 I/O poison；完整 Open 重验每条 crypto 和 target，不截断坏尾。

源码/测试依赖沿用旧 certificate-interop 锁定版本，无新安装或原 node go.mod
变更。TIMEOUT_JOURNAL_VECTORS 为新独立资料路径；根唯一执行新 Linux 文件、
SIGKILL 重开、拒绝/预算/复制/并发及完整事实比较，旧套件不重跑。作者只格式化。

LocalDurable/CryptographicMatch 只指本次同步和给定集合上的密码学事实；历史
集合未认证、SigningAuthorized/Finalized/FundsAuthorized 始终 false。完整恢复/
HALT/反回滚、耐久签票、锁、网络、生产出块、资金、跨平台与专业门槛仍未完成。
