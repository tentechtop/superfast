# superfast Wallet Android

**2026-10-28 最新路线：用户要求基于 MetaMask 安卓版开发。** 新的完整源码在 [`metamask-mobile/`](metamask-mobile/README.md)，固定正式标签 `v8.17.1`。应用业务与 UI 在 `metamask-mobile/app/`，Android 原生工程在 `metamask-mobile/android/`。构建入口 `tools/build-metamask.ps1`，结果见 [MetaMask 验证记录](docs/metamask-verification.md)。

新代码已接入 superfast 三接口校验及原交易钩子，使用独立预览包名 `io.superfast.wallet.metamask.preview`，不迁移 Rabby 钱包数据。MetaMask APK/设备状态以验证记录为准；手机上此前安装成功的是 `0.3.0-rabby-preview`。来源和许可区别见 `METAMASK-UPSTREAM.json`。

2026-11-07：MetaMask 预览版 `0.4.0-metamask-preview` 已在 Windows 构建并通过 arm64 APK 检查，已在手机上独立安装并通过冷启动。产物位于 `build/metamask-0.4.0/`，另附 SHA-256 和包检查结果。钱包创建、签名和真实转账尚未验收。见 [本轮验证](docs/metamask-verification.md#2026-11-07-接续)。

## 上一阶段：Rabby

当前开发入口为 **`rabby-mobile/` 官方完整源码**，固定上游提交 `5376de39e7c30d86082062bea63fb09f1de58b1d`。使用 Rabby 原有 React Native 页面、创建/导入、密钥服务和交易审批，适配 superfast 品牌及 18 位 SFAST。用户已声明拥有 Rabby Mobile 二次开发授权；来源见 `UPSTREAM.json`。

最新任务仅推进 Android，Windows 版按用户要求暂停。构建入口是 `tools/build-rabby.ps1`；旧的 `tools/build.ps1` 和下方 Java 方案仅保留为历史记录，不能作为当前产品或 Rabby 真机通过的证据。

新版本为 `0.3.0-rabby-preview` / code 3，包名 `io.superfast.wallet.android`。独立真机验收包使用 `.acceptance` 后缀；只向该测试包注入新生成的临时钱包，不读取或清除正式包数据。构建和设备结果见 `docs/rabby-verification.md`。正式 Chain ID/RPC 尚未配置，网络需主动添加并检查 EVM、Cosmos REST、CometBFT 三处身份；不自动启动链。

## 历史 Java 原型（已停止产品开发）

**当前状态：原生方案已暂停。** 用户最新要求各端统一基于 Rabby，本目录保留为历史预览和测试参考，不继续新增原生界面或功能。现有 `0.2.0` APK 存在已确认的改密码取消竞态；最小修补仅已写入源码并通过 Java 编译，尚未重包或设备验收，不能把现有/已安装 APK 当成已修复版本。详见验证记录。

原生 Android 单钱包预览，当前版本 `0.2.0-wallet-preview`。支持创建、英文助记词/私钥导入、加密保存、解锁、锁定、改密码、主动备份，以及经过完整预览审批的原生 SFAST 转账。金额固定 18 位精度。旧 `0.1.0-observer` 产物保留，历史验收不等于本版验收。

Java 17 原生 UI，以 JDK 21、Android SDK 35 构建，最低 Android 8.0 / API 26。使用有明确许可的 Web3j、Bouncy Castle 等库，不复制 Rabby 手机源码；来源及版本见 `THIRD_PARTY_NOTICES.md` 和 `tools/dependencies.lock.json`。各端实现和验收独立。

## 单钱包与密钥

- 创建生成 24 个英文 BIP39 单词。先在禁止截图的临时窗口显示，核对指定单词并确认已离线备份后才保存。取消或后台锁定放弃未保存的创建。
- 助记词恢复固定 `m/44'/60'/0'/0/0`，BIP39 额外 passphrase 为空，当前不支持自定义路径、额外助记词口令或多账户。钱包密码只用于本机加密，不改变派生账户。私钥导入的钱包没有助记词。
- 密码 12–128 字符。内层使用 PBKDF2-HMAC-SHA256 600,000 次与 AES-256-GCM；外层由 Android Keystore AES-GCM 密钥包装，写入应用私有 `noBackupFilesDir/wallet.v1.bin`。原子写入；已有文件拒绝创建覆盖，改密码校对旧密文后替换。Keystore 绑定设备/应用 UID，不能把复制文件当作恢复方案。
- 主动备份与改密码均重新校验密码。秘密不写日志、剪贴板、SharedPreferences 或明文文件，不通过网络发送。秘密输入禁止状态保存、自动填充、个性化输入学习与长按复制；窗口设置 `FLAG_SECURE`，不进入最近任务预览。
- 手动锁定、进入后台、空闲 2 分钟清理解锁密钥、秘密控件、捕获的密码数组及审批。主动备份窗口 60 秒关闭。异步任务同时绑定请求版本和前台状态；过期解锁结果不能重建会话。
- Java/第三方密码库中的不可变 String 和 BigInteger 无法承诺逐字节清零；锁定会释放其可达引用并擦除本项目持有的字节/字符数组。这不是针对已控制操作系统、root 或恶意输入法的防护保证。Keystore 不等于每台设备都具有硬件级隔离；本版无生物识别功能。

## 网络、观察与转账

不预设正式网络，不自动创建或启动节点。填写 Cosmos Chain ID、EVM RPC、Cosmos REST、CometBFT RPC 后主动核验。Chain ID 允许 `superfast-数字`、`superfast-local-数字`、`superfast-testnet-数字`，正整数后缀为 EVM ID，最多 15 位。

每次观察和准备转账核对 `eth_chainId`、REST `/cosmos/base/tendermint/v1beta1/node_info`、Comet `/status`。观察先取 `eth_blockNumber`，再用明确区块号读余额，之后再次核对身份。金额使用 `BigInteger`，并列展示 SFAST/asfast；不使用模拟余额。输入变化清除旧观察，并使旧请求和审批失效。

`0x` 只检查 20 字节格式，**尚未验证 EIP-55 大小写校验**；`superfast1` 验证 Bech32。两种地址表示同一组 20 字节。

转账流程：

1. 解锁后填写收款和精确十进制金额，读取 pending nonce、Gas 单价/估算与余额；拒绝存在合约 code 的收款地址，以及 `0x0` 至 `0xffff` 的低位系统保留地址（包括零地址）。
2. 显示发送账户、完整收款地址、Cosmos/EVM ID、RPC、value/asfast、Gas 上限、单价、最大手续费、最大总扣款与 nonce。
3. 用户明确确认后重新核验身份、nonce、余额和费用，消费核心 60 秒、单次、绑定账户/网络/内容/会话的 approvalId；只签 EIP-155 空 data 的原生转账。
4. 广播前保存本地计算的公开交易哈希；节点返回哈希必须一致。可查询链上回执。发送错误、超时或退后台时仍可能已有请求到达节点，应先查该哈希，不要直接重复发送。

本版没有任意签名、合约调用、ERC20、质押、Cosmos 原生消息签名、DApp/WalletConnect、多账户或跨链功能。三处身份和合约 code 都是节点自报；没有轻客户端、固定创世哈希或最终性验证，不能防恶意节点谎报。本版本拒绝低位预编译/系统地址，但不能识别未来协议新增到其他范围的系统入口；连接自有已核验开发链。

公网 URL 必须 HTTPS；开发 HTTP 只允许回环、localhost 或 RFC1918 私有 IPv4。拒绝 URL 凭据/参数/片段、重定向、超过 1 MiB 的响应；连接/读取各超时 8 秒。只有 `INTERNET` 权限，无 WebView、遥测、云备份或远程签名入口。

手机 `127.0.0.1` 指手机自身。USB 开发验证仅由显式授权的测试流程配置回环转发，不开放公网。原生 HTTP 不发送浏览器 Origin，节点 Host 白名单和监听范围仍有效，应用不修改节点安全策略。

## Windows 构建

需要 JDK 21、Android SDK Platform 35 与 Build Tools 35.0.0；通过参数或环境变量提供路径。首次构建从 Maven Central 下载固定 9 个 JAR 并校对 SHA-256，之后复用忽略目录缓存；不需要 Gradle 或 Node.js。

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-wallet\android'
.\tools\test.ps1 -JdkHome $env:JAVA_HOME
.\tools\build.ps1 -AndroidSdk $env:ANDROID_SDK_ROOT -JdkHome $env:JAVA_HOME
```

脚本使用独立工作目录，顺序运行 aapt2、javac、D8、zipalign、apksigner，检查对齐、签名与包信息。版本从同一 Manifest 快照读取。输出 `build/superfast-wallet-android-0.2.0-wallet-preview-debug.apk` 和同名 `.sha256`。APK 包含固定依赖清单、英文词表、许可证和来源说明。

开发签名只在忽略目录 `.local/build-signing/` 使用，不是账户密钥或正式发行证书。应用本身 `debuggable=false`。构建不安装、不调用设备、不启动节点。

## 验收与限制

`tools/test.ps1` 包含金额、地址、网络身份测试，以及 BIP39/BIP44/EIP-155 标准向量、加密篡改/错密码、导入、改密码、备份和审批单次/超时/锁定/网络切换回归。纯 JVM 断言不能替代真实 Android Keystore、生命周期和节点交易验收。

设备验收使用独立 `io.superfast.wallet.android.acceptance` 包和应用 UID，测试临时密钥只在其 sandbox；不读取或注入正式钱包数据。正式包安装保留既有数据。实际执行结果和产物哈希以 `docs/verification.md` 为准，GUI 人工操作、设备覆盖、系统备份/恢复兼容、正式签名与独立安全审计分别列明，未验收项不作为已完成能力。
