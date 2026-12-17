# Android 验证记录

## 2026-10-27 · 用户转向统一 Rabby 后暂停

用户明确要求 Android/Windows 也基于 Rabby，停止原生 Java 界面重写。本目录现保留为历史实现和验收参考；没有执行后续界面重做、打包或安装。下方 0.2.0 构建证据属于修补前源码，不能作为当前安全修补的设备验收。

独立复核确认 P1：旧改密码 worker 在旧密码 KDF 已复制输入后，如果后台锁定擦除了仍被 worker 引用的新密码数组，可能使用 NUL 新密码完成加密并继续覆盖 vault。用户输入的新旧密码都无法打开此结果。

已完成的最小源码修补：改密码 worker 在捕获数组锁内复制旧/新密码，自行在 finally 擦除；worker 只返回旧密文与新密文，主线程先通过 generation/taskId/foreground 校验后才原子替换，过期结果擦除两份密文。新钱包保存同样在当前前台事件提交，避免已取消 worker 晚落盘。该次仅修改 `MainActivity.java`；没有改变 core 或新增产品能力。

- MainActivity 当前 SHA-256：`81a6e9563198f709caed65af89d7c6c3037b11135df4701df749aad43cf91485`。
- 使用 JDK 21、Android 35 与固定依赖实际执行 `javac --release 17` 编译通过。
- **未重建 APK、未对修补代码做实机回归**。现有 `3f82c216…` APK 仍含修补前代码，已安装包不会因源码修改而改变。
- 另发现需要在签名后、实际广播前再次验证单调 60 秒期限；当前核心只在签名前检查，该增强未实现，随原生架构暂停保留为未解决项。

### 最后一轮原生设备验收已结束

公开报告已复制为 `docs/android-native-legacy-device-verification-20261027.json`，来源为 `F:/workSpace2030/superfast/superfast-node/tmp/superfast-stage-cosmos-android-wallet-1793114340368-aebd22a2/verification.json`。**整轮结果 FAIL**：Activity 生命周期 instrumentation 没有返回报告而超时，不能宣称完整应用验收通过。

该报告中单独通过的阶段：

- 真机型号 `2211133C`、Android API 36，独立测试包 `io.superfast.wallet.android.acceptance`；22 项创建、助记词/私钥导入、主动备份、Android Keystore 包装、不可导出密钥、篡改/错密码拒绝、不覆盖、锁定、改密码检查通过。没有宣称硬件保护级别。
- 14 项真实转账检查通过：锁/切链使审批失效、错误 ID、零地址/预编译/保留地址拒绝、单次审批、精确 value、广播哈希、回执和手续费。
- 交易值 `1000000000000000001 asfast`（`1.000000000000000001 SFAST`），费用 `23625000000000 asfast`，接收方余额精确相等；交易哈希 `0x95e92997eca86857d137cbbb0cf00778073ed3f9ea81dc664a2fe3886b41dd69`。
- Windows 原生隔离链 ID `superfast-local-1793114340368` / EVM `1793114340368`，真实手机通过本轮 USB 回环映射访问；节点重启后的 4 项锁定、同账户解锁和公开 RPC 回执持久化检查通过。
- 两次本轮节点均优雅退出、退出码 0，没有强杀；端口释放、3 个本轮 reverse 映射移除、独立测试包卸载、临时身份清除均已记录。

正式 `io.superfast.wallet.android` 的旧 `3f82c216…` APK 已成功安装到用户授权的该手机，保留正式应用数据；本轮未把测试钱包注入正式应用。**安装的是 P1 修补前包**，源代码 `81a6e956…` 的修补没有重包或重新安装。Activity 界面/生命周期的超时失败和源码补丁未验证属于明确剩余项；这轮仅保留历史原生方案证据，后续基于 Rabby 的产品另行构建验收。

## 2026-10-27 · 0.2.0-wallet-preview

用户追加授权创建/导入/管理密钥和原生 SFAST 转账，并明确要求安装到所提供手机。本轮仍只使用新建隔离验收链与临时钱包，不读取旧节点、历史手机钱包或真实资金；正式应用和临时 instrumentation 包拥有不同应用 UID。

### 已实现

- 原生单钱包创建、24 词备份核对、英文助记词/私钥导入。固定 Ethereum BIP44 路径，额外 BIP39 passphrase 为空并在导入页明确说明；密码仅用于本机加密。
- 密码加密 vault 外包 Android Keystore AES-GCM，私有 noBackup AtomicFile 原子写，拒绝创建覆盖；改密码进行旧密文比较后替换。手动/后台/2 分钟空闲锁；主动备份重验密码、60 秒关闭。
- FLAG_SECURE、禁自动填充/控件保存/长按复制；捕获的字符数组在取消、输入变化和锁定时擦除。串行任务在开始/返回时检查请求版本、任务编号与前台状态，过期解锁会锁定核心；旧窗口 dismiss 仅清理自身秘密控件。
- 原生转账准备、完整费用/账户/身份预览、60 秒单次 approval、确认后重新核验 nonce/余额/费用、EIP-155 空 data 签名、广播哈希一致性与回执查询。拒绝有合约 code 的地址和 0–0xffff 系统保留地址，不提供通用签名。
- 观察余额和旧交易状态均绑定当前网络配置；输入修改后旧请求不能覆盖新状态。金额全程精确整数，SFAST 18 位。

### 测试分层

1. `tools/test.ps1` 已通过 **82 项原核心断言 + 74 项钱包断言**。后者包含 BIP39/BIP44/EIP-155 官方向量、错密码/篡改、导入导出、改密码、会话/网络/单次/超时审批以及 EIP-2681 nonce 上界。它们是 JVM 测试，不能证明 Android Keystore 或真实手机 UI 已通过。
2. 最终源码的 Java 编译、D8、资源/词表/依赖许可证打包、对齐和开发签名已通过。v2/v3 签名、包名/版本/入口核验通过；2048 词表、12 份依赖许可证与依赖锁逐字节核对通过，正式包不含仪器测试类或 fixture 口令标记。16 个 `app/src/main` 文件在构建前后哈希一致，见同名 `.sources.json` 和 `.verification.json`。
3. 首次设备尝试曾通过 22 项密钥/Keystore 和 11 项真实转账检查；随后添加保留地址检查并修复测试流程的节点就绪等待，最终阶段数为 **22 + 14 + 4**，详见上方最终设备记录。
4. Activity 生命周期 instrumentation 没有返回报告而超时，最终整轮 FAIL。没有鼠标键盘自动化，没有将测试身份写入正式包；这些设备运行均未包含后续 P1 源码修补。

### 最终构建产物

- `build/superfast-wallet-android-0.2.0-wallet-preview-debug.apk`，2,631,609 字节。
- SHA-256：`3f82c2167996f848025e0d2fe78bc2ad8860b3ae2dd623f93e403acb087a8e88`。
- `MainActivity.java`：`fd30043cd9329fdc680314419f468a7766c4d216d8c3bd0fb8a4285bd9a05e7a`；`RpcClient.java`：`29e332eaf6bac8af19aace6bbca12bc670011ceba22ad942475dffaa708438af`；`AndroidVault.java`：`d47c649e83ff4cc54afd08bed5d4a8b114f293788be3398047ce757cd8edd677`。
- 包内容核验明确标注 `device_ui_tested=false`，它只证明构建产物；设备验收另列。构建过程中旧中间包哈希不作为交付证据。

### 仍未覆盖

GUI 人工完整操作、更多 Android 版本/OEM、断网/证书异常覆盖、系统备份/恢复兼容、恶意输入法或已 root 设备、生物识别、正式发布签名与第三方安全审计未完成。不可变 Java String/BigInteger 不能承诺逐字节清零；三接口身份检查不是轻客户端或最终性证明。没有 ERC20、质押、Cosmos 原生消息、多账户、任意合约、DApp/WalletConnect。

正式包名 `io.superfast.wallet.android`，版本 code 2 / `0.2.0-wallet-preview`，minSdk 26 / targetSdk 35，唯一权限 INTERNET。旧 0.1.0 产物及下方历史记录保留。

## 2026-10-27 · 0.1.0-observer

本轮新增独立原生 Java Android 观察工程。没有复制 Rabby 手机源码；没有读写其他项目、真实钱包、旧手机数据或节点目录；没有安装 APK、启动链或发布。

### 实现范围

- 原生中文界面，手动输入网络和观察地址；公开配置本机保存。
- Chain ID 格式与 `super-fast-cosmos/wallets/adapter.mjs` 一致，数值后缀对应 EVM ID。
- EVM / Cosmos REST / CometBFT 三接口一致性检查，余额查询前后均执行。
- 使用明确区块号读取真实 `eth_getBalance` 的代码路径；余额和区块号使用精确整数，SFAST 18 位展示与原始 asfast 并列。
- 公开 EVM / Bech32 地址验证转换，0x 仅格式校验，未实现 EIP-55 校验。无密钥派生、密钥导入、签名或广播功能，交易入口禁用。
- 网络访问限制、配置变化清除旧观察、取消与异步结果失效处理。

### 已实际执行

1. Windows 原生 JDK 21.0.1，Android Platform 35 / Build Tools 35.0.0。
2. `tools/test.ps1`：**82 项断言通过**。覆盖最小 asfast、100 亿供应数量级、uint256、无效数量、三个独立 Cosmos 地址向量、地址损坏、HTTP/URL 限制、三处 ID 错配、查询后切链与固定区块读取。网络读取使用测试替身；不属于真实节点验收。
3. `tools/build.ps1`：实际完成 aapt2、javac、D8、zipalign、apksigner 构建，退出码 0。修复 SDK Windows aapt2 对嵌套 assets 使用反斜杠的问题，签名前统一规范路径，并校验必需包条目。
4. `zipalign -c -p 4` 通过；`apksigner verify --verbose` 通过，APK Signature Scheme v2 / v3 均为 true，1 个本次项目开发签名证书。
5. `aapt2 dump badging` 核对：包名 `io.superfast.wallet.android`，版本 `0.1.0-observer` / code 1，minSdk 26，target/compileSdk 35，入口 `MainActivity`。唯一权限 `android.permission.INTERNET`。源码 Manifest 设置 `allowBackup=false`、`debuggable=false`，仅为开发局域网允许平台 cleartext，应用层限制 HTTP 目标。
6. APK ZIP 结构核对存在 `AndroidManifest.xml`、`classes.dex`、来源声明及 Bech32 规范许可，条目不含反斜杠。
7. `adb devices` 仅查询设备状态，返回无已连接设备。该命令启动了本机 ADB daemon；未发送设备安装、转发、文件或运行指令。

### 产物

- 文件：`build/superfast-wallet-android-0.1.0-observer-debug.apk`
- 大小：29,308 字节。使用系统原生 UI/API，无嵌入 Web 前端或第三方运行时库。
- SHA-256：`2bb114233a17f0e63350c85e5b2653b2bcec0154d7401d2b08ae903c2d7a9dc3`
- 调试签名材料位于忽略目录 `.local/build-signing/`，不得提交或作为正式发行证书。
- 此哈希只对应本次构建；再次构建的 ZIP 时间和签名可能改变哈希，应读取同名 `.sha256` 文件。

### 未验收及未实现

没有 Android 设备/模拟器运行、UI 视觉核验、生命周期实机测试、网络证书/断网实机测试，也没有通过 Android 实际调用运行中的 superfast 节点。不能把 JVM 测试、包结构或签名检查描述成这些能力的实机验证。

资金钱包能力仍未实现：安全密钥库与 Keystore 包装、解锁、助记词备份/恢复、签名审批、SFAST 转账、质押、ERC20、WalletConnect/DApp、正式发行签名及安全审计。本版本只负责公开地址观察，既不保管资金，也不接受任何秘密输入。

当前三处链身份核验依据节点自报，不是轻客户端安全验证。尚未固定创世哈希或验证最终性；对端可谎报链 ID。Android 原生 HTTP 请求不使用浏览器 Origin，仍受节点 Host 白名单与监听范围限制。任何真实设备或节点验收需使用新隔离开发环境并单独记录。
