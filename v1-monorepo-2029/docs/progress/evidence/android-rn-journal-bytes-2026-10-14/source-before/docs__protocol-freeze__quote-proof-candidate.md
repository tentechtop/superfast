# 完整报价公开签名匹配候选

版本0.1.0，draft，F6 / M0.04，2026-10-12。本批把完整 [报价声明字节](quote-report-candidate.md) 与单个已验证PoP的BLS密钥进行真实密码学匹配，只在独立 `tests/protocol/quote-proof-candidate` Go模块运行，不将密码学provider加入生产节点，也不选择生产报价签名suite。

候选专用KeyID为SHA256(165字节规范名称)：`SFQKEY01` 域、u16版本1、u8用途1、u16独立候选suite1、networkID32/chainIDLE32/genesisHash32、u64LE reporterKeyVersion、48字节规范公钥。它与旧Node/BLS身份名称的域不同。完整网络和版本进入名称，但名字及版本一致仍不认证注册、版本生效、市场权限或历史资格。

`VerifyRaw` 先核正且可收紧的541字节本地预算、原始报告大小和96字节签名附件，再严格解码533/541完整报告，核调用者显式预期网络及版本、opaque已PoP密钥、报告内专用KeyID，最后复用已锁定隔离标准MinPK/POP验证器对**完整原始SFQUOTE1字节**做单密钥匹配。ReportID绝不作为隐含prehash，不增加第二前缀或签部分字段。消息、签名分别复制后使用同一快照解码、hash及验签，输入调用期间不得被并发修改。

本候选复用标准POP消息/PoP域，不修改旧验证器或自行重复实现配对。新声明用途域及KeyID域与旧共识命题/密钥声明区分；没有自动把节点身份、已有PoP或共识签名suite变成市场授权。单密钥API不接多密钥列表，不声称能辨别数学等价签名的生成过程。将来生产suite/DST、独立报价用途、密钥登记/轮换及各市场资格仍须集中冻结和专业审查。

严格错误顺序为 LIMITS → RESOURCE → SIGNATURE_LENGTH → REPORT → NETWORK → KEY_VERSION → UNVERIFIED_KEY → KEY_ID → SIGNATURE。REPORT/SIGNATURE可保留组件错误，日志不包含输入字节。所有失败返回零CryptographicMatch；零值getter拒绝并返回零值。成功的私有immutable state仅返回声明/ReportID/QuoteKeyID的值副本，无AcceptedReport、ValidPrice、SignPermission或链状态权限。

调用者的预期网络/版本是显式断言，不是可信链锚。任何签名匹配都不证明行情真值、来源publish time、nonce/轮次未重放、资格快照/本金完整、coverage/半数、时效、外部证明数据可用性、HotStuff-2最终确认或risk生效。本候选没有签名/密钥生成API、钱包私钥/资金、报告提交/池、P2P或运行价格端点。

另一作者使用已锁定py_ecc缓存与公开合成数值，独立推导专用key名称、PoP、完整消息签名及变异拒绝事实；不读取新Go。实际Linux执行、源码/原始输出/ELF/provider关联、交叉工程审查及未完成范围见 [本批证据](../progress/evidence/quote-proof-2026-10-12.md)。node go.mod与旧169artifact保留；完整F1–F8、原生Android/iOS/race/专业及真实链钱包验收仍未完成，Windows取消适用。
