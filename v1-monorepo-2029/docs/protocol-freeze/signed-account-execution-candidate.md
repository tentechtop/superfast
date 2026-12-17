# 完整签名到账户原子提交的衔接候选

版本0.1.0，draft，F2/F3/F8，M0.04，2026-10-13。复用[完整签名恢复](account-proof-candidate.md)、[账户预计算](account-plan-candidate.md)及[开发store](account-ledger-candidate.md)，填补验签和账户提交仍各自独立的接线缺口。实现位于独立`tests/protocol/account-execution-candidate`，不修改节点owner包、生产node依赖、运行入口或RPC，不装载真实秘密。

这是完整封装→真实密码学匹配→给定状态准备→同一完整封装再核对→内存原子发布→公开开发回执的组合。它不认证初始余额/历史/高度，不替代用户本笔授权、持久提交、HotStuff-2最终确认或真实节点交易回执；全部生产资金/原生/完整冻结与专业门槛保持。

## 主体和接口

`NewDevelopmentExecutor(accountledger.DevelopmentState) (*Executor,error)`创建私有core并独占新store，调用方不得传入已有store/Match/投影/verified或approved布尔值。零Executor无能力；复制Executor包装共享同一core/mutex，不复制锁或创建另一条余额路径。

- `PrepareEnvelope(envelope []byte, limits accountproof.Limits) (PreparedEnvelope,error)`先按旧accountproof完整预算/字节/标量/恢复/sender验证，然后只用其私有Match快照中的完整raw调用owned store.Prepare。成功句柄私有绑定core、完整envelope/raw、公开公钥/digest/候选ID及底层prepared；零/外部构造不能取得准备能力。
- `Inspect(handle) (PreparedSnapshot,error)`在core锁内核对归属/used及底层live，返回完整envelope与原始bytes、候选ID、公开身份、给定投影的独立副本。CryptographicMatch=true只证明完整字节对应sender，不给可信模拟或签名授权；Projection.SignatureVerified/Applied沿用其false语义。
- `CommitEnvelope(handle, exactEnvelope []byte) (DevelopmentReceipt,error)`在同一core锁下检查归属/used、输入长度及完整bytes相等，再交给底层store.Commit(handle,绑定raw)。不得仅比digest、签名、raw或txID，不接RPC旁带“已验证”字段。发生旧store拒绝时返回固定前缀错误及整个零回执，任何状态/费用/nonce/代际/句柄不变；完整封装错配不消费句柄，用户可用原字节继续检查。
- `Snapshot() (accountledger.StateSnapshot,bool)`只返回owned store的给定状态副本；无初始化权威或授权含义。
- `AdvanceDevelopmentContext(scope,params) error`仅转交旧store的显式开发控制，网络不变/高度不倒退；全store revision保守使已有准备过期，不是治理、共识或历史同步。

所有函数不得接受秘密或提供Sign/网络/磁盘/外部callback；输入调用期间不能并发改slice，此Go调用者数据竞争不由包装消除。仅本地开发预算：Prepare沿用正且<=398旧proof限制，Commit整体输入不得超过398，且完整相等；不建立不受控pending-handle缓存或事务历史库。

## 错误与发布边界

固定错误`EXECUTOR`、`HANDLE`、`ALREADY_USED`、`ENVELOPE_LIMIT`、`ENVELOPE_MISMATCH`、`INTERNAL`，以及旧proof的固定`PROOF_<code>`和旧store的固定`LEDGER_<code>`；不保留任何provider原文、地址、签名、输入或调用堆栈。初始化失败为nil，准备失败零句柄，inspect失败零快照，commit失败整个零回执。完整旧错误顺序保留，不改费用或账户规则。

Prepare验签并不承诺之后可提交；底层重算当前参数/高度/nonce/代际/M/余额/全部费用，revision变化、同nonce竞争、成功后重复及关闭代际重放分别拒绝。core锁序始终executor→owned store；不泄露store及底层句柄，不产生反向callback。提交之前分配本层公开输出缓冲，底层成功后仅填值并标记本层used；无发布之后的可失败IO、二次状态写入或资金重算。

DevelopmentReceipt包含独立envelope/raw、候选TxID、公钥/SigningDigest、本次给定Scope/Parameters、SenderAfter/RecipientAfter、FeeDebitLE/FeeTotalLE、Revision以及固定意义字段：`CryptographicMatch=true, LocalCommitted=true, Trust="unverified_development_state", Durable=false, Finalized=false, ProductionAccepted=false, FundsAuthorized=false`。Scope/Parameters来自本次live准备投影，与底层Commit的同revision重算绑定；不能在发布后再读可能变化的store快照补记上下文。它只记录本次owned内存发布，不伪造区块hash、共识高度证明或链上finalized_success。Snapshot与任何一次回执之间没有外部可变别名；原始store无验签的子回执不被改写为生产授权。

## 本批验收

独立Python只使用固定PUBLIC_TEST标量、旧数学/明确完整raw书面布局生成少量语义合法签名及完整费用/nonce/代际/余额事实；不以新Go输出作为预期，不读取用户钱包。先保存新向量，再正式Linux运行新组合消费者；旧codec/proof/plan/store套件同版不重跑。

覆盖真实匹配→转账与关闭→候选ID/状态回执完整关联、主体不匹配/签名畸变先于账本、错网络/规则/高度/nonce/代际/M/费用、错executor/零句柄、修改任一封装字节且不消费、准备后的上下文/状态变化、同句柄与同nonce并发只有一次发布、整个失败状态相等、旧nonce重新准备拒绝、输入/inspect/receipt副本隔离。并发race/耐久/可信proof/最终性/Android本笔签名另记not_run，不把volatile组合算作完整M0/M3或链/钱包业务。
