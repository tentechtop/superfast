# 完整报价声明字节候选

版本0.1.0，draft，F6 / M0.04，2026-10-12。本批集中定义未认证报价声明的完整字节和 reportID，作为后续签名与接受规则的前置，不接链运行、钱包资金、风险引擎或任何签名器。生产报价签名 suite 尚未选择；既有节点声明 Ed25519 用途和共识 BLS 用途不能直接授权报价。

## 完整声明

唯一布局为 `SFQUOTE1` 八字节域、Borsh u16 formatVersion=1、u8 reportPurpose=1，随后包含完整 networkID / chainIDLE / genesisHash、rulesDigest、marketID / marketEpoch、round / reportNonce、stakeSnapshotHeight / stakeSnapshotDigest、validatorID、reporterKeyID / reporterKeyVersion、sourceID / sourceEpoch / sourceInstrumentID、priceUnitID / priceDecimals / priceLE、observationScopeID / observationCommitment、sourcePublishTime Option<u64>、declaredCollectedAtUnixMillis、declaredValidFromHeight / declaredValidThroughHeight。

精确顺序、字段宽度、533 / 541 字节总长及完整错误顺序集中列于 [quotewire README](../../superfas-node/internal/protocol/quotewire/README.md)。sourcePublishTime 的 Option tag 位于偏移508；None不携带值，Some携带u64 Unix毫秒，Some0与None分别编码。宿主None却含非零value拒绝，避免产生未编码的隐藏声明。只接受此版本与用途，不静默回退到 JSON 或其他布局。

所有32字节标识和承诺为不透明字段，chainIDLE / priceLE 是32字节无符号 little-endian 整数载体。旧 quotemedian.Uint256 是 big-endian 工具载体，关联时必须明确反转或按整数转换，不能直接copy。priceDecimals完整u8只是声明；采集器18位本地预算不成为协议价格单位或codec语义限额。语法可以表达零值、最大整数、None、Some0和倒序声明区间，均不据此成为有效价格或轮次。

`ReportID` 候选为 SHA256(完整规范EncodeReport字节)，包括域、版本、用途与全部声明。ID为原始32字节摘要，不是LE整数；它不包含签名附件，也不决定未来签名算法或是否使用prehash。SHA256仅沿用既有F2命题ID候选的工程方案，不决定上述不透明承诺、交易hash或账本hash算法。

## 接受检查仍须集中完成

编码/解码成功与摘要相等不认证网络、规则、市场映射、来源 epoch、发布者或行情真值。reporterKeyID / version 不是节点身份、验证者注册、市场报价资格或历史生效证明；快照承诺与高度必须从同一已最终确认权威状态取得，不能用调用者提供的列表作为完整分母。

reportNonce 是声明的报价反重放字段，不复用钱包资金nonce或共识view；其作用域、递增/重复/冲突审计、轮次关闭/补报和source恢复边界尚未冻结。来源publish time明确缺失时不能用本机采集时间替代。declaredCollectedAt及声明有效高度均不是可信墙钟或有效期限判断。

observationCommitment只是未经验证的承诺；完整来源材料、证明获得/验证、数据可用性、风险与时间规则仍须定义。接受后的唯一计权、完整市场资格分母/coverage、恰好半数取值、更新确认和risk生效顺序仍保持阻断，不把ID或字节通过称AcceptedReport/ValidPrice。

## 实现与验证范围

`superfas-node/internal/protocol/quotewire/` 复用现有有界 Borsh 原语与 NetworkContext，仅新增独立候选。显式input/output budgets为正且只可收紧541本地硬预算，所有错误返回零对象/nil bytes/zero ID，返回数据独立。无签名、P2P发送/接受、历史资格、持久化报告池、聚合价格状态或运行API。

独立标准库Python从文本契约推导固定字节/ID及拒绝事实；另一作者Go测试消费全部固定事实，并核对字段绑定、时间Option、长度/版本/用途/资源与复制边界。实际命令、源码/原始输出/ELF/runtime提供者和工程审查见 [本批证据](../progress/evidence/quote-report-2026-10-12.md)。完整F1–F8、真实签名/通信/链确认、资金、Android/iOS/race和具名专业审查仍未完成；Windows交付取消继续适用。
