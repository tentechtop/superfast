# 钱包恢复方向与原生保管集中材料独立审查

四材料有界范围通过（passed），专业批准 false。四个当前源码绑定一致。A仅推荐，directionSelected=false、selectedOption/humanAnswer=null；需要真实用户选择，已确认的账户序列A不能代替恢复地址方案A。

选项说明了相同有效恢复输入在固定60路径下的控制地址、独立路径B的coin type待定，以及原生秘密/逐笔许可、管理登录与资金权限的分离。[BIP39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki)、[BIP32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki)、[BIP44](https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki)与[SLIP44](https://github.com/satoshilabs/slips/blob/master/slip-0044.md)已核对；exact-index拒绝是明确的候选约束，不能宣称所有罕见无效子key分支与上游重试行为完全相同。

[Android认证参数](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUserAuthenticationParameters(int,%20int))与[Keystore说明](https://developer.android.com/privacy-and-security/keystore)支持文档所列候选方向；实际钥匙操作/安全等级、API24–29、失效和iOS路径仍待验证。没有执行设备、密码学或旧9/101套件。

当前只允许与A/B无关的165byteAAD+不透明合成密文结构；格式成功不证明AEAD、Keystore、派生地址归属、防回滚、原生确认或资金权限。集中原生接口和未完成范围已明确，完整绑定及逐项范围见 [JSON](custody-material-review.json)。
