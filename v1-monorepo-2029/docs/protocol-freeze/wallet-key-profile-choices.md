# 第一版钱包地址与恢复方案

2026-10-13，M0.04/F8，版本0.1.1，用户已选择 A。第一版固定英文 BIP39、BIP32/secp256k1 与 `m/44'/60'/0'/0/index` 的恢复地址方向；同一助记词、附加口令和精确索引控制同一常见 Ethereum 路径地址。根 AGENTS 的主要资金方向确认规则与完整冻结要求适用。此前账户序列方案A是独立决定，本次不再讨论它。

实际回复：“A：兼容 Ethereum 常见恢复路径（推荐）。使用同一助记词、附加口令和索引恢复常见路径的地址；本链交易仍需单独签名确认。”见 [用户决定原话](../progress/evidence/wallet-key-profile-decision-2026-10-13/user-decision.json)。以下保留原比较，B 未选，不是待定的生产分支；原待答版本快照保留于同批证据目录。

| 方案      | 地址/恢复行为                                                                                           | 成本与限制                                                                                                                        |
| --------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A（已选） | BIP39英文助记词、BIP32 secp256k1，固定 m/44'/60'/0'/0/index；公开key65byte及legacy Keccak最后20byte地址 | 相同助记词、附加口令与索引可得到常见Ethereum路径的同一地址；不是读取Ethereum余额或执行其交易。已有公开恢复与Android签名资料可复用 |
| B         | 同样保留secp256k1/EVM地址格式，采用Superfast专用派生路径                                                | 相同助记词将产生独立地址；专用coin type及分配/注册还须明确，不自行编造已注册编号。当前60路径资料不能证明B的地址                   |

采用A，并在实现创建流程时生成全新的随机助记词。兼容恢复不意味着应该复用已有资金助记词；用户自行决定导入哪些控制权。任意附加口令都可能得到合法新地址，无法仅靠checksum判断是否输错。原生确认页显示实际路径、索引和完整地址，不能静默切路径或搜到任意有余额地址便宣称恢复成功。

两方案共同约束：创建使用32byte系统CSPRNG熵/24英文词，导入校验12/15/18/21/24词；纯Unicode15 NFKD/2048次PBKDF2-HMAC-SHA512/64byte seed、精确BIP32路径及无效子key固定拒绝。index<2^31、account=0/change=0；附加口令与APP/设备解锁凭据分开。网络/创世/规则、共同nonce/代际和逐笔签入依既有A方案绑定，不从地址兼容推定裸Ethereum raw扣款权限。

生产签名拟复用已验证的recoverable low-s/RFC6979候选及原生libsecp provider；套件编号、全操作wire、native恢复/保护、原生确认与专业批准仍须完整冻结。用户选择这里只确定恢复与控制地址的大方向，不表示这些项通过。

依据：[BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki)、[BIP32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki)、[BIP44](https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki)、[SLIP44](https://github.com/satoshilabs/slips/blob/master/slip-0044.md)。60为Ethereum用途；选择A不表示Superfast注册了独立coin type。

完整设备保管与未完成原生入口见 [custody候选](wallet-native-custody-candidate.md)，决策记录见 [ADR0006](../architecture-decisions/0006-wallet-key-profile-and-native-custody.md)。本文件不能发放资金签名权限。
