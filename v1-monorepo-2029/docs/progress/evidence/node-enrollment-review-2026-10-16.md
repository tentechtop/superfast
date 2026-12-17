# 节点登记与初始化故障交付续审

2026-10-16，有限跨作者工程核对，非专业或F7完成批准。enrollment-resume57份与initialization-fault-proof60份按原manifest精确归档，原生产者15／14条命令及19主94含子／18主90含子、27／26次SIGKILL、44／38拒绝和各7次ACK从raw核对，未重跑原套件。

已读完整意图／image绑定、同配置与完整历史重放、owned句柄和point有效性／CAS、缺bootstrap拒绝，以及初始化专用故障validator、原创建FD/inode保留、marker先于lease释放且不晋升普通guard。早期缺完整image、首point未clean、部分／不安全／被替换映像仍拒绝；marker无法保存、记录前被杀、物理故障与整体回滚等缺口仍保留。

根CI改用matching enrollment进程消费者，加初始化故障／普通无error R03对照和pending-enrollment无bootstrap拒绝gate，各消费者使用独立临时子目录。语法、Python AST和race plan通过；本批未执行实际wrapper、remote CI或race，不能扩大原生产者证据。

在节点60份验证结束后，协调者只改共享journal.go，新增纯只读DevelopmentIdentity，直接复用原canonical helper和private signedJournalID。新Linux消费者1主／2子通过固定两场景、顺序规范化、namespace绑定、输入不改和错误双零；新package vet／gofmt通过，旧signed／crypto／ledger套件未跑。原Open／域／suite／账务字节不变。节点薄适配尚待owner消费，本批不写其boot/recovery。

旧35份保护清单保持原件：当前34份相同，唯一journal.go变化显式关联协调者精确前后快照，未刷新原生产者“通过”摘要。细节见[review](node-enrollment-review-2026-10-16/review.json)、[共享交付](node-enrollment-review-2026-10-16/shared-helper-handoff.json)、[保护摘要关联](node-enrollment-review-2026-10-16/protected-source-association.json)。首次gofmt命令工作目录错误、保护路径分类错误均已纠正，不冒称业务失败或掩盖原记录。

候选0.62.1／508draft，本段3明确修订与2新增、503其他对象保持。软件0.0.1，完整冻结、真实资金、独立专业及移动节点仍未完成，无提交或完成tag。
