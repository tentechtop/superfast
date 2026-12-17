# 钱包恢复算法与公开地址前置

批次 `F8-WALLET-RECOVERY-PROFILE-20261013`，M0.04，draft。实现创建/导入之前缺少的完整恢复算法候选：校验英文助记词，按固定附加口令与路径派生公开身份。本批没有产品创建/导入入口、设备密钥、真实秘密或签名，不完成钱包业务。

独立 Go `wallet-recovery-candidate` 固定 BIP39 英文词表/校验、纯 Unicode15 NFKD、PBKDF2-HMAC-SHA512/2048、BIP32 精确 `m/44'/60'/0'/0/index` 和既有候选的65byte公钥/20byte地址。输出为公开值，失败为整个零值及固定拒绝；没有私钥、seed或链码输出、随机生成、存储、网络与资金权限。60是Ethereum候选兼容路径，不表示Superfast币种注册或生产profile已经选定。契约见 [恢复候选](../../protocol-freeze/wallet-recovery-profile-candidate.md)。

本批发现并修复普通 Go NFKD 的stream-safe语义差异：超过30个连续非starter可能插入CGJ，从而改变BIP39附加口令与恢复地址。最终实现按单rune分解与跨rune稳定CCC排序，不插入CGJ，保留用户输入的CGJ/starter边界。原源码快照、provider依据和新增独立反例保留；未把旧源码未跑的Go套件称为实际功能失败。

实际验证：

- 官方2048词表与24公开BIP39向量按commit获取，来源hash和许可证保留。最初直接raw下载失败，改用既有7897代理的验证TLS后5条来源成功；未更改用户AI配置。原全语言vectors/API下载body未保存，记录的原bodyhash属于下载时工具观察，不能声称已经独立重算；英文词表完整原bytes及NOTICE附带原许可证可重算。
- 独立Python首次新参考生成失败：U+2473实际NFKD为2byte，没有超过3byte预算。只把该资料改成U+2167的4byte分解；一次生成及验证88case、53正/35拒、24官方锚、6关系通过。之后针对真实NFKD风险只增量派生10和3新事实，保留全部旧对象而不重算，最终101case、66正/35拒、13关系。
- 最后3事实的Python执行实际0，捕获helper尝试写已有snapshot而EEXIST，旧文件未覆盖；已有原始流及前98资料关联后完成元数据。捕获时间限制、失败原因和finalizer保留，没有重跑功能掩盖失败。
- 新JSON格式首次检查1；格式修订保存原bytes、前后hash和解析对象完全相同，Python功能不重跑。作者最终gofmt及离线mod校验按实际工具观察引用，未另存原始流的限制明确；根不重复同版检查。
- 根7项独立命令实际0：格式、Go vet、实际依赖、Linux test ELF构建/身份、Linux环境及真实执行。ELF 6352466B，SHA256 `0460c468e13ef57a2095ede81dd454bf0b85b4f99ba9472716a6829621612ae2`。实际WSL新消费者9顶层/160 PASS，0失败/跳过；完整101事实、24官方seed、13关系、极低概率主/子key拒绝、IL=0、leading-zero和exact index/失败零值/拷贝边界在此范围内。

独立源码审查及实际材料复核另存同名目录。专业批准为false；该provider公钥计算调用NonConst函数，Go/库临时秘密只做best-effort清理，不宣称恒定时间或彻底擦除。全Unicode组合覆盖、Android/iOS原生安全宿主、恢复UI/备份、设备逐笔签名、可信账户/模拟、耐久提交与真实回执及完整冻结仍未通过。

原255冻结artifact内容、版本和摘要保留，新增恢复候选仍为draft。M0与M0.04未完成，软件0.0.1不变，不创建完成里程碑tag。旧codec/proof/plan/store/Android诊断不重跑，没有新APK/ADB操作，既有API和模拟器钱包状态保留；未重新观察它们，不作为新产品证据。Windows交付继续取消，节点协作所有权保持。

同名目录包含下载观察、各阶段Python原始流和资料快照、作者观察、JSON格式等价、独立审查和 `linux-validation.json`。Linux-only CI配置了新参考与Go消费者，远程CI未执行。后续主线仍需集中生产profile/设备秘密与本笔签入、可信账户/模拟及节点提交/回执的必要完整契约，再按阶段接入产品。
