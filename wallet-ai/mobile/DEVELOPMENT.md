# superfast Android 开发预览

本目录是开发中的**单机热钱包**：使用者在一部手机上操作，沿用 MetaMask Mobile 的密钥库、创建与恢复流程。钱包密钥不发送给 RPC。当前不是可分发的钱包，也没有真实资产验收。

## 工程来源

`metamask-mobile` 是 MetaMask Mobile `v8.17.1`（`8a8346178853f3a6ef1617f9beca00a3f87d5376`）的 Git worktree，基于原工作区未提交的 superfast 改动继续开发。`source-local-changes.patch` 记录了复制时的已跟踪改动；原工程中未跟踪的 superfast 文件也已按路径复制。来源与许可记录见 `METAMASK-UPSTREAM.json` 和上游 `LICENSE`。目前的记录**不能证明已取得 MetaMask Mobile 的独立授权**；正式分发前必须核实。

源码文件位于当前目录；Git 的 worktree 元数据仍关联原工作区 `F:\workSpace2030\superfast\superfast-wallet\android\metamask-mobile`。移动或删除原仓库前，应先将该工作区安全转换为独立仓库并保留全部未提交改动。

本地 Android 构建使用包名 `io.superfast.wallet.dev.preview`，与原 `io.superfast.wallet.metamask.preview` 和 Rabby 预览包分开。`.local/build-signing/debug.p12` 是本机开发签名证书，不是正式发布凭据，也不是钱包密钥。

## 已开发的部分

- 采用已确认的 C 方案新增 React Native 首页和“我的”页面，保留原生主题选择；未接通的功能会明确提示。
- 用公开测试助记词的第一条 `m/44'/60'/0'/0/0` 路径，比较 MetaMask HD keyring 与桌面 `wallets.mjs`：Ethereum 地址为 `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`，Cosmos 地址为 `superfast17w0adeg64ky0daxwd2ugyuneellmjgnxgwvln6`。这是公开测试向量，不能存入真实资产。
- 用独立的内存测试确认上游 KeyringController 可以创建钱包，并同时管理两组不同的 HD 助记词，而不是仅从一组助记词派生两个账户；测试还覆盖加密保管库、错误密码、锁定、重新加载和单组助记词恢复。此测试使用 Node WebCrypto，不代表手机端原生加密或页面流程已验收。
- 首页支持显示和复制同一 20 字节账户的 superfast、Ethereum 收款地址。用户可进入上游钱包选择、网络选择、网络管理、安全设置与交易记录流程。
- 网络由用户自行配置。查询前后分别核对 EVM、Cosmos REST、CometBFT 链标识及已保存的端点；三处一致**不证明**节点诚实或交易最终确认。没有预置所谓正式网络。
- 手机没有公网连接时，仅允许三个端点均为用户配置的本机或模拟器主机转发地址继续查询，以支持 USB 转发；不会为手机自动启动链。其他离线端点不发起请求。
- 首页查询 Cosmos bank 的可用 `asfast`、staking 的委托及解绑队列和链参数、distribution 的待领取委托奖励；全部使用整数或十进制字符串，失败时显示不可用，不把空响应当作 0。解绑完成时间来自链上响应。
- 验证者页面可查询完整分页列表、节点状态、质押总额及链上佣金比例；当前账户在列表中时可查询本人待领取佣金，查询失败显示 `--`，不把待领取额写成累计收益。
- 退到后台或锁定后不展示旧的首页查询结果，切换账户和网络后丢弃旧请求结果。
- `cosmosDirect.ts` 实现固定消息的 DIRECT protobuf 文档准备、签名格式校验、`TxRaw` 和哈希计算，没有密钥、确认界面或网络访问能力。公开测试 keyring 的原始 Keccak 签名、`r || s` 及七组消息与桌面 Cosmos 编码向量一致；`personal_sign` 不能替代该签名。此代码尚未接入生产签名流程或真实隔离链。
- 上游资料同步默认值为开启，且身份模块可能自动登录。开发包改用禁止云身份和远端用户存储的控制器，启动时强制关闭各项同步开关，并在设置中明确显示未启用；构建脚本也显式关闭无助记词社交登录。相关测试覆盖控制器接口和 messenger 入口。
- 预览包不在启动时查询地区或预取上游买卖服务数据，也不加载相关交易服务提示；地区服务和交易服务的启动行为有独立测试。该检查不等于对所有上游网络请求完成了运行时审计。

## 明确未完成

superfast 转账的确认失效机制尚未覆盖所有入口，开发包中的交易签名和广播钩子因此对所有网络明确关闭，避免仅靠网络名称识别而被绕过。Cosmos DIRECT 的确认和密钥库集成、委托、追加自质押、撤回委托、领取奖励、领取验证者佣金和注册验证者尚未完成；不能将上游普通 Ethereum 签名或 personal_sign 当作 Cosmos DIRECT 签名。真实账户在链上尚未公开公钥时，获取并核对压缩公钥仍需要可信 keyring 适配及用户授权；不能通过导出种子或私钥解决。二维码收款、消息与扫码入口尚未接通。

首页的“节点身份一致”表示最近一次查询成功，并非持续在线心跳。页面在前台会按设备与网络能力低频重新核验，支持下拉刷新和顶部刷新；慢蜂窝与明确离线状态不做后台轮询，回到前台或切换账户、网络后会丢弃旧结果并重新查询。交易流程不得依赖这个旧显示，签名前必须重新核验三接口及请求有效期。

上游允许导入独立助记词，但多独立钱包的创建与隔离、备份、恢复、错密码、锁定与解锁都尚未在本开发包完成端到端验收。未声明任何真实链转账或质押成功。没有配置正式 RPC、可信创世摘要、遥测、云备份或正式发布凭据。

## 功能与验收状态

| 项目 | 当前结果 |
| --- | --- |
| 创建、恢复、锁定及多钱包 | 上游 KeyringController 的内存测试通过；手机端完整创建、备份确认、恢复、错误密码及多钱包隔离尚未验收。用户在独立测试包中创建了临时测试钱包并进入首页。 |
| 地址与收款 | 公开测试向量与桌面派生一致；真机收款弹窗显示了临时测试账户的两种地址。复制功能尚未在真机核验。 |
| 网络管理 | 真机已配置现有 `superfast-local-1794023903570` 链，并通过 USB 访问该节点的原生 REST、EVM 和 CometBFT；手机首页显示“节点身份一致”，网络选择器可搜索到该网络。一致、不一致和离线场景也有模拟请求测试；上游列表仍包含其他 EVM 网络。 |
| 余额、委托、解绑和奖励查询 | 已实现真实接口查询并通过替身测试；手机在现有链上完成首页只读加载。未完成用隔离链临时账户逐项对照余额、委托、奖励及节点重启后的变化。 |
| 验证者和本人佣金 | 真机从现有链的原生 REST 读到 4 个验证者；验证者页支持顶部和下拉刷新，刷新失败时保留上一次已核验列表；本人佣金使用验证者账户的场景尚未验收。 |
| 转账、委托、自质押、撤回、领取及注册 | 尚未完成确认、签名、广播与链上验收；预览包的交易控制器签名和广播钩子保持关闭，真机转账入口显示未完成提示。 |
| 交易状态 | 上游记录入口可访问；待确认、成功、失败和结果未知的完整链上闭环尚未验收。 |
| 主题及界面 | 首页及“我的”复用原生主题；首页在真机截图对照，向上滚动可将资产行显示在固定底栏上方。其他页面和深色主题未完成全面视觉验收。扫码、消息及若干操作入口尚未接通。 |

## 构建与测试

依赖 Node.js 24.16、仓库 Yarn 4.14.1、JDK 21、Android SDK 36、NDK 27.1.12297006、SDK Ninja 1.12.1。预览脚本会使用本地开发签名，不自动安装或启动链。路径过长时，仅将 CMake 中间目录映射到临时短盘符；不要从映射盘启动整个 Gradle。

```powershell
subst R: 'I:\workspace2026\superfast-wallet-ai\mobile'
.\tools\build-metamask.ps1 -AndroidSdk 'F:\DependencyLibrary\AndroidSdk' -JdkHome 'D:\SoftwareSpace\JAVA\java21\jdk21' -CmakeStagingDirectory 'R:\metamask-mobile\.cxx\sf' -MaxWorkers 2
subst R: /D
```

仅在 R: 未使用时创建映射，命令从 `mobile` 目录运行。脚本仅为该次 Gradle 进程设置 4 GiB 堆和 2 GiB Metaspace；不更改全局配置。生成后脚本检查 APK 身份、签名、ABI、备份设置和运行时，并输出同名 SHA-256 文件。中途失败不代表已生成有效 APK。

```powershell
cd .\metamask-mobile
$env:CI='true'
$env:TOOL_USAGE_COLLECTION_OPT_IN='false'
node .yarn/releases/yarn-4.14.1.cjs jest app/util/superfast app/util/transactions/hooks/superfast-preview.test.ts app/util/transactions/hooks/index.test.ts app/components/Views/SuperfastHome app/core/Engine/controllers/identity/superfast-cloud-disabled.test.ts app/core/Engine/controllers/identity/user-storage-controller-init.test.ts app/core/Engine/controllers/identity/authentication-controller-init.test.ts app/actions/identity/index.test.ts app/components/UI/Identity/BackupAndSyncToggle/BackupAndSyncToggle.superfast.test.tsx app/core/Engine/controllers/superfast-startup-network.test.ts app/core/Engine/controllers/geolocation-api-service-init.test.ts app/core/Engine/controllers/geolocation-controller/index.test.ts app/core/Engine/controllers/ramps-controller/ramps-controller-init.test.ts --runInBand --coverage=false
```

可用桌面工程的依赖重建独立签名向量（只使用公开测试助记词）：

```powershell
node ..\tools\generate-direct-vectors.cjs 'F:\workSpace2030\superfast\superfast-admin'
```

从 `mobile` 目录运行上游 KeyringController 的独立内存测试：

```powershell
node .\tools\test-keyring-lifecycle.mjs
```

测试替身和公开派生向量不等于真实隔离链测试。设备测试仅使用已授权测试设备和独立包，不清理其他应用的数据。iOS 尚未构建或在设备上验证。

本次开发中的上述 Jest 范围为 21 组、151 项通过；其中包括上游交易钩子回归、云身份关闭及 messenger、地区和交易服务启动、网络及金额、公开地址、DIRECT 向量、只读查询、USB 转发和原生页面状态。项目 TypeScript 全量检查通过。结果不包含设备和真实链验收。

2026-11-08 增加首页网络选择入口后，首页相关 Jest 为 2 组、11 项通过，ESLint 和项目 TypeScript 检查通过。此后重新构建的网络连接验证包为 `build/metamask-0.5.0-dev-network/superfast-wallet-0.5.0-dev-preview-network-arm64-v8a.apk`，版本 `0.5.0-dev-preview`，包名 `io.superfast.wallet.dev.preview`，SHA-256 `9877615f9a6894d40d4687e59191bfdcfc40076eece092042bd59cf94ee10dad`；APK 身份、签名、ABI 等静态检查通过。它已在授权测试机上以保留应用数据的方式更新并运行。构建脚本的 `-OutputDirectory` 和 `-OutputFileName` 可指定单独输出目录与文件名，避免覆盖此前交付的包。

2026-11-08 完成品牌资源清理：Android 和 iOS 的启动图、应用图标、fox/MetaMask wordmark、未引用的 MetaMask 图标字体及奖励图形已移除或替换为 superfast 标志；密钥、交易控制器、上游来源记录和许可证文件未删除。资源清理后的 Android 包为 `build/metamask-0.5.0-dev-brand/superfast-wallet-0.5.0-dev-brand-arm64-v8a.apk`，版本 `0.5.0-dev-preview`，包名 `io.superfast.wallet.dev.preview`，SHA-256 `07f7f8d164433946bb9e01a6f40385f804183fac57cad3113fd94e756fc21687`。13 个 Jest 套件、196 项测试通过，TypeScript 通过，针对性 ESLint 通过（仅有既有弃用警告），Android lint 与 APK 静态检查通过。构建完成后测试机暂时离线，因此本次品牌包尚未在设备上重新安装；此前安装的数据包没有被清除。

用户开启节点原生 REST 后，本机核验 REST、EVM、CometBFT 的链身份一致，节点报告未落后；从手机经 ADB reverse 请求三接口也得到相同身份。首页显示“节点身份一致”，验证者列表显示 `validator-1` 至 `validator-4`；关闭临时只读适配器后再次查询仍成功。本次只读连接使用现有链，不代表它是已确认隔离的测试链，也未进行签名、广播或真实资产交易。接口地址、端口和备用只读适配器说明见 `tools/readonly-cosmos-bridge/README.md`。链 ID 一致不证明节点诚实或交易最终确认。

随后应用户要求，为手机提供的公开收款地址准备单独的普通功能测试链，并在获得用户明确许可后启动。它的创世分配为 1 亿仅供测试的 SFAST；本机 Cosmos bank、EVM 和手机经 USB 的只读查询已核对一致，手机在切换到对应账户后，首页也显示 1 亿 SFAST。该链没有启用固定经济政策，不能测试创始者预算和治理；手机预览包仍关闭交易签名与广播。网络参数、创世摘要与手机截图见 `docs/isolated-functional-testnet.md`。

最终 Android 开发包已构建并通过静态包检查：`build/metamask-0.5.0-dev/superfast-wallet-0.5.0-dev-preview-arm64-v8a.apk`，版本 `0.5.0-dev-preview`，包名 `io.superfast.wallet.dev.preview`，SHA-256 `7b9294394fa9eff52dabca2fbd614a0464b4a3c48ef814cde43f939956de92a4`。该包使用本机开发证书签名，不能代替正式发布或安全验收。

本次连接已授权的 Android 测试机后，系统最初返回 `INSTALL_FAILED_USER_RESTRICTED`；用户处理安装权限后，独立测试包安装成功，首版冷启动进入 `MainActivity`，用户创建临时测试钱包并进入首页。最终包在保留测试数据的情况下更新并运行，截图为 `evidence/android-home-final.png` 和 `evidence/android-home-scrolled-final.png`。首次使用页面的窗口设置了 `SECURE`，系统截图为黑色，因此不能用它验收页面；没有关闭截图保护，也没有清除其他应用的数据。新建的隔离模拟器未能完成 ADB 授权，未安装测试包。真实隔离链交易和 iOS 均未执行。

最终首页对照确认的 C 方案调整了余额布局、渐变和卡片重叠；系统字体、状态栏、部分图标与原生弹窗仍有差异。启动时使用了品牌图标，但完整启动页和上游创建、恢复页面尚未按设计稿重做或完成视觉验收。

构建日志中 Expo 更新资源生成步骤会输出 LavaMoat 未注入提示；该预览已关闭 OTA。主 Metro bundle 的 JavaScript 原始输出末尾已检查到 `hardenIntrinsics();__r(0)`，这只是构建产物检查，不代替设备运行时安全审计。

2026-11-08 完成第二轮可见品牌清理：Superfast 构建的账户菜单隐藏上游“MetaMask 卡”入口，并将“MetaMask 简介”改为“superfast 钱包简介”。同一版本也保留密码解锁与设备生物识别解锁路径；用户可在“安全中心”开启系统指纹/面容，失败或取消时仍可使用钱包密码。新版包为 `build/metamask-0.5.0-dev-brand-menu-clean/superfast-wallet-0.5.0-dev-brand-menu-clean-arm64-v8a.apk`，版本 `0.5.0-dev-preview`，包名 `io.superfast.wallet.dev.preview`，SHA-256 `ff5a99253f1dd07d9f56740cd79a03a62e9cd2ba42cea2cae290c6867a6a7627`；静态 APK 检查通过。已在授权 Android 测试机上保留应用数据更新安装并启动，首页截图为 `evidence/android-brand-menu-clean-afterwait.png`，我的页截图为 `evidence/android-account-menu-clean.png`，账户页 UI 树中未发现 `MetaMask` 或 `MetaMetrics`。本轮未实际触发系统指纹弹窗，仍需用户在设备上开启并点按一次指纹以完成交互验收；iOS 未构建或真机验证。

2026-11-08 解锁与启动页视觉调整：Superfast 构建下登录/解锁页固定纯白背景，隐藏上方 wordmark 和底部品牌标志，只保留密码、系统生物识别和解锁控件；Android 冷启动布局、窗口背景及 Android 12 splash 图标也改为空白。未安装新 APK。电脑端 Metro 热更新已启动（`http://localhost:8081`，Superfast 环境变量开启）；需要已安装的开发客户端或 Android 模拟器连接该 Metro，当前没有浏览器 Web 端验收。
