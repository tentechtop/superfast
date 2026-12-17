# 钱包原生密钥保管与本机密文容器

版本0.1.1，draft，M0.04/F8，2026-10-13。用户已 [选择恢复路径 A](wallet-key-profile-choices.md)，解除地址方向等待；原生恢复、保管实现、生产签名套件与专业验收仍未通过。此前容器批次只实现public数据的结构编码，未实现加密/解封装、真实秘密、认证或产品接口。其余接口是集中候选，保持not_run；本次方向记录没有改变容器格式或运行结果。

## 原生保管和权限接口

原生模块负责CSPRNG、BIP39/32恢复、秘密显示/导入、系统钥匙保护、派生和完整操作签入。JS/Agent仅取得非秘密身份、真实任务状态及已授权签名结果，没有私钥、助记词、seed、generic sign或确认句柄。

拟定原生入口：beginCreate/beginImport在受保护native UI内收集材料并展示实际路径/地址；commitCreation在用户核对备份后持久化；reviewTransaction从完整bytes独立解码、校验可信账户/模拟和范围；confirmAndSign只消费该次native核对和设备认证；取消/过期/后台/锁屏/来源变化清除未签上下文，恢复前台不复活。调用方bool或管理登录不发许可。

助记词/口令不进入JS TextInput、聊天、记忆、普通备份、日志或自动剪贴板。Android秘密页面拟FLAG_SECURE、拒遮盖触摸并限制IME；清理可控缓冲，不能承诺系统/IME/GC/库副本彻底擦除。iOS原生入口、截图/切应用和Keychain权限另行验证。

建议Android系统AES256-GCM钥匙包装原生恢复材料：随机96bit nonce/128bit tag，密文和所有公开身份元数据一起认证。未来使用真实Cipher生成nonce，不接受外部固定nonce；原生普通地址不意味着链上已激活。Keystore安全等级须读取并展示，不把软件/TEE/StrongBox混同，也不假定硬件直接支持secp256k1。

设备认证与本笔内容核对是两件事。候选优先每操作认证，不允许自动回退到无认证/长期解锁。API30+的系统per-use strong-biometric/device-credential方式须实际绑定同一CryptoObject并以真实钥匙操作成功为准，callback bool不解锁秘密；API24–29、无安全锁、认证失效和缺硬件路径仍待完整定义及验证，不宣布移除平台。依据 [官方Keystore](https://developer.android.com/privacy-and-security/keystore)和[认证参数](<https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUserAuthenticationParameters(int,%20int)>)，平台类存在不代表本APP已实现。

签名必须在原生保护范围对完整raw求digest并核对所派生key/sender、网络/创世/规则/永久序列/代际/预算/有效高度及操作；已有内部digest provider不能作为Agent资金API。管理绑定/登录用独立解码器/domain，不收交易手续费且不授权链上写。完整native签入与可信模拟仍未实现。

钥匙与密文不是同一个原子系统：创建钥匙→准备密文→同步写暂存→发布并同步目录→记录身份，故障/孤儿key/file须恢复或明确阻断，不能悄悄生成另一把key。拟私有noBackup目录及严格alias/文件名映射，不经调用方路径；系统备份、跨APP、重装或复制旧文件不能成为授权恢复。AES tag只认证内容，不证明新鲜性/防回滚；本地恢复、删除/换钥匙与签后耐久任务各需完整协议，不使用AtomicFile名称代替实测。

## 本批固定的局部格式

仅本机container，不是P2P/交易wire，suite1也不是资金签名suite编号。固定AAD恰为下列165byte完整header；ciphertext含16byte tag。全部整数little endian，不用本地JSON代替。

| offset | 字段             | 长度/约束                                         |
| ------ | ---------------- | ------------------------------------------------- |
| 0      | magic=SFVAULT1   | 8 ASCII bytes                                     |
| 8      | containerVersion | u16=1                                             |
| 10     | localAEADSuite   | u16=1，拟AES256-GCM96/128                         |
| 12     | walletID         | 16，非全零；格式检查不证明来自CSPRNG              |
| 28     | profileDigest    | 32，非全零；不证明已选生产profile                 |
| 60     | accountIndex     | u32<2^31                                          |
| 64     | publicKey        | 65，前缀04；此codec不验证曲线/归属                |
| 129    | address          | 20，仅长度，不验证Keccak对应                      |
| 149    | ciphertextLength | u32，17..4112，含tag                              |
| 153    | nonce            | 12，不证明随机性/唯一性，零值也可能是合法随机结果 |
| 165    | ciphertextAndTag | ciphertextLength bytes，完整blob182..4277         |

当前局部有效payload仅有不透明预算1..4096；真正恢复材料的内部schema、profileDigest算法/注册和值检查须后续集中固定，不能把随机JSON或未认证header当真实账户身份。解码永远输出unverified_ciphertext，Authenticated/SecretsAvailable/FundsAuthorized=false；即使将来验证tag，也不能仅据此证明链状态或用户逐笔签名。

独立C候选接口固定value输出：blob结构bytes[4277]+length；record持有完整AAD[165]、metadata及ciphertext[4112]+length。复制输入，输出无借用；失败整个固定输出清零，固定code，不打印内容。调用方提供真实缓冲/长度、不重叠、不并发改输入；伪造指针和C内存攻击不在此纯codec的安全保证内。无malloc、磁盘、网络、RNG、Cipher或钥匙访问。

成功record的FormatParsed=true仅表示结构解析成功，Authenticated/SecretsAvailable/FundsAuthorized=false，meaning=unverified_ciphertext。失败FormatParsed也为false且全record清零；不使用未限定的valid标志表示认证。

预算先于数据：Limits的MaxBlobBytes/MaxCiphertextBytes为正且<=4277/4112，只可收紧。decode顺序：NULL → LIMIT_CONFIG → LIMIT_INPUT → TRUNCATED(<165) → MAGIC → VERSION → SUITE → WALLET_ID → PROFILE → INDEX → PUBLIC_PREFIX → CIPHERTEXT_LENGTH → LIMIT_CIPHERTEXT → TRUNCATED/TRAILING。encode顺序：NULL → LIMIT_CONFIG → VERSION → SUITE → WALLET_ID → PROFILE → INDEX → PUBLIC_PREFIX → CIPHERTEXT_LENGTH → LIMIT_CIPHERTEXT → LIMIT_OUTPUT(完整165+length超过MaxBlobBytes)，再一次发布bytes；不支持未知版本、自动修复或尾随扩展。

## 适用验收

本批用独立Pythonstruct生成完整header/AAD/blob公开事实，由新C消费者检查全部bytes、字段、精确错误/全零、u32上界/预算/截断/尾随/副本。实际Android x86_64 CLI只处理公开合成ciphertext，不安装诊断APP、不改产品/真实钥匙或API数据；arm64只有构建则明确not_run。不得把synthetic tag或结构通过算AEAD/保管成功，不重复已过native crypto/旧codec/Go suite。

后续必须实现并实际验证原生payload/profile及安全库、系统认证/安全等级/钥匙失效/跨UID/备份重装、AEAD tag篡改、目录耐久/中断恢复、秘密显示/导入与本笔签入、后台/未知完成以及可信链结果；还需完整冻结、依赖安全和具名专业审查。上述任何接口未验收均保持未完成。
