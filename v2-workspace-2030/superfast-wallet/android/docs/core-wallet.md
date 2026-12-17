# Android 原生钱包核心

本轮用户已授权把只读 Android 工程继续开发为具有创建、恢复、密钥管理和 SFAST 转账能力的钱包。
纯 Java 核心位于 `app/src/main/java/io/superfast/wallet/android/core`，没有 Android、RPC、磁盘或 UI 依赖。
平台的 Android Keystore 二层封装、私有文件、界面生命周期及联网由独立平台层负责。

## 固定密码学依赖

使用 web3j 实现 BIP39、BIP32/BIP44、secp256k1、Ethereum 地址、Keccak 与 RLP/EIP-155；
本项目没有自行实现这些算法。固定为 `org.web3j` 的 `crypto`、`abi`、`rlp`、`utils`
四个 `4.8.9-android` Java 模块。它们具有 Apache-2.0 许可，来源见
[官方仓库对应版本](https://github.com/LFDT-web3j/web3j/tree/v4.8.9-android) 和
[Maven Central crypto POM](https://repo.maven.apache.org/maven2/org/web3j/crypto/4.8.9-android/crypto-4.8.9-android.pom)。

明确固定配套依赖：Bouncy Castle `bcprov-jdk18on:1.83`、SLF4J `2.0.17`，以及
Jackson core/databind/annotations `2.18.11`。这些版本替代 web3j POM 中较旧的默认传递版本，
没有跟随 `latest` 自动更新。[Jackson 2.18 的官方说明](https://github.com/FasterXML/jackson/wiki/Jackson-Release-2.18)
列出 Android API 26 要求，与本工程最低版本一致。

依赖来源与 SHA256 位于 `tools/dependencies.lock.json`。首次取件来自 Maven Central HTTPS，
本轮固定哈希时也与仓库发布的 SHA1 对照；此后构建对每个下载文件及缓存文件核对锁定 SHA256。
校验失败会停止，不静默接受替代版本。JAR 缓存在忽略目录 `.local/crypto-dependencies`。
不得直接遍历该目录构造 classpath，必须使用锁文件函数，避免混入历史评估文件。

所有依赖许可证和第三方 NOTICE 保留在 `tools/licenses` 并打入 APK。
[Bouncy Castle 许可](https://www.bouncycastle.org/licence.html)为 MIT 风格，SLF4J 为 MIT，
web3j 与 Jackson 为 Apache-2.0；Jackson 内嵌数值解析模块的附加许可证也随包保留。
使用 `tools/dependencies.ps1` 提供的接口：

```powershell
. ./tools/dependencies.ps1
$jars = @(Get-WalletDependencyJars -ProjectRoot $androidRoot)
# javac classpath / D8 输入使用 $jars。
# 更新 APK ZipArchive 时：
Import-WalletDependencyResources -Archive $archive -ProjectRoot $androidRoot
```

第二个函数还把 web3j 的 `en-mnemonic-word-list.txt` 放在 APK 根目录，以供类加载器访问。
遗漏该资源会使助记词创建/恢复失败，单纯把 JAR 交给 D8 不会保留它。

## 账户和保险库

- 使用 `SecureRandom` 产生 256 位熵，生成 24 个英文 BIP39 助记词。
- 恢复支持合法的 12/15/18/21/24 个英文词，校验词表与校验和。
- Ethereum 派生路径固定 `m/44'/60'/0'/0/0`，BIP39 额外 passphrase 固定为空。
  钱包密码仅用于加密本机保险库，不能代替额外助记词口令；当前不支持带 passphrase 的恢复。
- 私钥导入只接受 32 字节十六进制，拒绝零值及超出 secp256k1 范围的数值。
- 核心保险库使用 JCE `AES/GCM/NoPadding`，256 位密钥、128 位认证标签、每次随机 16 字节盐与
  12 字节 nonce；密码使用 `PBKDF2WithHmacSHA256`、600,000 次迭代。密码长度为 12–128 个字符。
- `SFWV` 二进制信封有固定版本、固定 KDF 参数、明确密文长度，整个头部作为 GCM AAD。
  最大保险库 4096 字节，解密前拒绝未知版本、KDF 降级/任意放大、长度不匹配和尾部数据。
  解密后重新验证私钥，以及助记词派生账户与私钥一致。
- 密钥只在内存中解密；`lock()` 尽力清零持有的私钥 byte[]。Java/Web3j 的不可变 String、BigInteger
  及库内部临时副本不能保证全部即时擦除，不能把 Java 清零描述为硬件隔离。

## `WalletEngine` 公共接口

`create(char[] password)`、`importMnemonic(String, char[])`、`importPrivateKey(String, char[])`
均为静态方法，返回 `CreatedWallet`：`byte[] vault`、`String address`、`String mnemonic`。
私钥导入的 mnemonic 为 null；这些操作不自动解锁，也不写磁盘。创建结果中的助记词用于用户明确备份确认，
平台确认后再封装保存保险库。

实例方法：

- `String unlock(byte[] vault, char[] password)`：返回当前公开地址。耗时 KDF 在锁外完成，再检查会话 epoch；
  如果期间发生锁定或另一解锁，旧结果不能重新打开钱包。
- `void lock()`、`boolean isUnlocked()`、`String address()`：锁定清除密钥、网络与审批；锁定状态不能签名。
- `long sessionVersion()`、`boolean isSessionActive(long)`：平台可检测异步结果是否属于当前会话。
- `byte[] changePassword(byte[] vault, char[] oldPassword, char[] newPassword)`：校验旧密码、重新随机加密；
  前后均锁定，使所有已有授权失效。
- 静态 `backupMnemonic(byte[], char[])`、`exportPrivateKey(byte[], char[])`：必须再次提供正确密码。
  私钥导入账户请求助记词时明确报错；平台应提供单独确认并保护显示内容。

这些方法是原生可信层接口，不应暴露为 WebView/DApp 或任意 HTTP/IPC 的通用秘密读取接口。

## 原生 SFAST 转账授权

`Amounts.parseSfast(String)` 把普通正十进制文本转为精确 asfast BigInteger，最多 18 位小数、不得超过 uint256。
拒绝零、负数、正号、指数形式及多余精度。

`prepareNativeTransfer(NetworkConfig, to, amountSfast, nonce, gasPrice, gasLimit)` 返回不可变 `Approval`，
包含 `id/from/to/cosmosChainId/chainId/value/nonce/gasPrice/gasLimit/maxFee/expiresAtMillis`。
收款支持 0x/superfast 地址；混合大小写 0x 地址检查 EIP-55，拒绝零地址。
平台必须先核对三接口链 ID、pending nonce、余额、Gas 和目标账户类型，并向用户显示此审批快照。

`signTransfer(approvalId, expectedConfig)` 只消费该快照并签署空 data 的 EIP-155 legacy 原生转账，
没有任意合约 data、任意消息、EIP-712 或 Cosmos 通用签名接口。审批采用随机 ID、60 秒单调时钟期限，
绑定当前账户、会话以及 Cosmos ID 和全部三个 endpoint URL。签名尝试即消费授权；错误 ID、错误网络、
锁定/解锁、账户切换、网络切换再切回、显式失效、被新审批替换或超时都不能继续使用旧授权。

`selectNetwork(NetworkConfig)`、`invalidateApprovals()` 用于平台配置/生命周期变化。
网络绑定发生变化会递增 sessionVersion；平台在 prepare 之后取得用于确认的会话版本。
`transactionHash(String raw)` 使用 web3j Keccak 计算本地交易哈希，便于网络超时时查询而非盲目重发。
平台确认发送前仍必须再次核对链 ID、nonce、余额和会话，广播后按哈希查询真实回执。

核心不联网，因此不会声称 RPC 身份、nonce 或余额已在这里被验证。
它不包括 ERC20、DApp、质押、EIP-1559 或正式主网配置。

## 已执行验证

2026-10-27，Windows / JDK 21，`tools/test.ps1` 通过：原有观察模块 82 项断言，加钱包核心 74 项断言。
其中使用 [Trezor BIP39 公开向量](https://github.com/trezor/python-mnemonic/blob/master/vectors.json)、
[EIP-155 官方完整签名交易向量](https://eips.ethereum.org/EIPS/eip-155)，并用独立 ethers 实现对照 BIP44 地址。
这些公开离线向量不能用于承载实际资金；随机创建测试也不读取或保存用户秘密。

测试覆盖随机生成/合法恢复/错误词与私钥、保险库参数和随机性、错误密码、头部与密文篡改、
截断/尾部/超限、显式备份、改密、精确最小金额与 100 亿数量级、15 位链 ID、发送者恢复、
空 data、审批生命周期，以及 KDF 运行期间锁定阻止迟到的解锁结果。

纯 Java 测试通过不能代替 Android Keystore、实际设备 UI、网络交易或完整安全审计验收。
平台与设备测试结果应另行记录并指明对应 APK/节点哈希。

同日已从冻结源码构建 `build/superfast-wallet-android-0.2.0-wallet-preview-debug.apk`，
SHA256 为 `3f82c2167996f848025e0d2fe78bc2ad8860b3ae2dd623f93e403acb087a8e88`。
Android SDK 35 原生 javac/D8 构建、zipalign、APK v2/v3 签名核验通过，包版本为 code 2 / `0.2.0-wallet-preview`。
同名 `.sources.json` 与 `.verification.json` 保存全部 16 个 `app/src/main` 文件哈希，构建前后逐项一致；
其中 MainActivity 为 `fd30043cd9329fdc680314419f468a7766c4d216d8c3bd0fb8a4285bd9a05e7a`，
RpcClient 为 `29e332eaf6bac8af19aace6bbca12bc670011ceba22ad942475dffaa708438af`。

`tools/verify-wallet-package.ps1 -ApkPath <APK路径>` 已核实 2048 词 BIP39 资源与锁定 web3j JAR 一致，
12 份依赖许可/NOTICE 和依赖锁文件逐项一致，DEX 含 WalletEngine 与 web3j TransactionEncoder，
不含验收应用包名、WalletDeviceTests、WalletTests、CoreTests 及已知夹具密码标志。
这是构建与包内容验证，`device_ui_tested` 明确为 false；APK 使用开发签名，不代表正式商店发布或安全审计。
