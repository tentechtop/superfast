# 钱包恢复与地址派生候选

版本0.1.0，draft，M0.04/F8，2026-10-13。范围是补齐创建/导入前的可复现恢复算法，固定完整输入及地址输出；代码只在独立Go测试模块消费公开资料。本批不导入真实用户秘密，不接APP，不创建链上账户或签名，也不将候选选择当作生产签名套件或完整冻结批准。完整原生秘密、专业审查和链/资金阶段门槛保持。

## 依据与候选选择

- [BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki)：英文2048词表、128–256bit熵及SHA256校验；UTF-8 NFKD助记词和附加口令，PBKDF2-HMAC-SHA512/2048/64byte。
- [BIP32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki)：Bitcoin seed主HMAC及secp256k1 CKDpriv；索引4byte big endian、硬化与非硬化的不同完整输入。
- [BIP44](https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki)和[SLIP44](https://github.com/satoshilabs/slips/blob/master/slip-0044.md)：测试候选路径`m/44'/60'/0'/0/index`。60是Ethereum用途，本项目没有因此取得Superfast coin注册，也不宣称恢复sol账户；生产是否采用该兼容路径须在完整profile冻结中明确。
- 复用[签名恢复候选](account-proof-candidate.md)的无压缩65byte公钥和legacy Keccak(X||Y)最后20byte地址。相同恢复输入跨网络得到相同控制地址；网络/创世/规则、共同nonce/代际通过完整交易绑定，地址不表示活跃余额或链授权。
- sol的hd_wallet分离助记词、seed和派生可作为工程参考；其SLIP10/Ed25519/501/Base58与本候选不兼容，不复制其秘密返回接口、真实资料或网络配置。

候选生成profile拟用32byte CSPRNG熵/24词；本批不提供随机生成或真实备份接口。导入接受12/15/18/21/24英文词，校验必须正确；附加口令与APP解锁密码是不同概念，任何合法口令都可能得到另一个有效地址，无法凭算法识别“输错口令”。不得静默改口令、词或派生路径后宣称恢复原地址。

## 接口和精确拒绝

独立`tests/protocol/wallet-recovery-candidate`提供`DerivePublic(mnemonic []byte, passphrase []byte, index uint32, limits Limits) (PublicIdentity,error)`。PublicIdentity只包含profile/version、规范路径、无压缩公钥和20byte地址，不包含熵、seed、私钥或链码。固定profile=`superfast.bip39-bip32-evm-address.candidate`、version u16=1；与软件发行版和生产suite分开。失败为整个零PublicIdentity及固定拒绝码；结果为值，无秘密日志/网络/存储/签名接口。

默认limits为`MaxMnemonicBytes=1024, MaxPassphraseBytes=1024`，两者正且不超过hard cap。调用可收紧，零值拒绝；原始输入和NFKD后分别检查预算。index必须小于2^31，候选固定account=0/change=0；不接受任意路径、xprv、自动账户发现、Ed25519或多个兼容分支。

固定顺序：LIMIT_CONFIG → LIMIT_INPUT → TEXT_ENCODING → LIMIT_NORMALIZED → MNEMONIC_FORMAT → MNEMONIC_COUNT → MNEMONIC_WORD → MNEMONIC_CHECKSUM → INDEX → DERIVATION_INVALID。

输入UTF-8必须有效且不含NUL；候选规范化固定Unicode15.0.0（Go x/text v0.22.0，独立Python3.12的对应资料版本需记录）。NFKD之后助记词须是小写a–z单词、恰好一个ASCII空格分隔，不自动trim、合并多空格、改大小写、纠错或补词；NFKD规范等价形式允许并按规范重新检查。口令NFKD保留空格/大小写/组合字符语义，空口令合法；无NUL或隐含换行处理。PBKDF2只在助记词、预算及index通过后执行，标准短校验不证明本来希望恢复哪个账户。

此处是纯Unicode NFKD，不使用stream-safe形式。超过30个连续非starter时不得自动插入U+034F；用户输入已有的U+034F必须保留其CCC=0边界。跨输入rune的组合类排序稳定、相等CCC保留先后，不能在分段归一化中遗漏跨段重排。候选按provider的单rune分解与Unicode15 CCC表组合，固定预算及独立长组合/重排/显式CGJ事实；这项适配不表示设备秘密或生产provider已审。

BIP32主key要求0<IL<N；每个子步骤IL<N且(IL+parent)modN!=0，IL=0的子tweak按BIP32合法。使用指定的exact index；极罕见无效主/子key固定拒绝，不悄悄跳到下一索引并把路径标回原值。若未来实现BIP32递增重试，必须返回真实变更路径并另冻profile，不改变本候选恢复事实。

可控派生key、链码、seed、HMAC/tweak等临时缓冲尽量清零，调用者输入不改写。Go runtime/库内部临时对象、GC与NFKD/HMAC复制无法证明彻底擦除；独立测试模块不属于安全设备秘密宿主，严禁用它装载真实资金密钥。后续原生设备内流程必须另验Keystore/Keychain包装、认证、备份排除、生命周期和秘密输出边界。

## 本批验收和仍缺项

固定官方词表/来源hash/许可证与官方公开BIP39向量，另由独立Python根据同一书面profile计算具体派生路径的公开key/address，Go消费者不能读取Python实现或用自己输出作为预期。覆盖五种词数、空及NFKD口令、不同index、leading-zero密钥语义、严格格式/未知词/校验/UTF8/预算/index拒绝和失败零值；低概率无效主/子步骤通过私有test seam核对，不暴露可变全局provider。

实际Linux测试/vet及加载provider/源码/ELF、原始流与完整输出关联；独立源码和证据审查。仅运行新消费者与参考资料，不重跑同版旧codec/proof/plan/store/Android诊断。本批没有Android/iOS宿主、用户本笔签名、助记词原生显示/导入、设备持久化或恢复产品流程，不能标F8-CL-A-KEYS/NATIVE整体通过。生产profile、完整协议/专业与真实转账回执继续未完成。
