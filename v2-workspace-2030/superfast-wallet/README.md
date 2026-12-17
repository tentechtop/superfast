# superfast Wallet

2026-11-07：基于 MetaMask Mobile `v8.17.1` 的 Android `0.4.0-metamask-preview` 已完成 Windows 构建、APK 检查和独立真机冷启动。先前安装的 Rabby 预览属于另一应用；本轮未迁移钱包数据。见 [Android 验证记录](android/docs/metamask-verification.md#2026-11-07-接续)。

2026-10-28：Android 最新改用 [`android/metamask-mobile/`](android/metamask-mobile/README.md) 的完整 MetaMask Mobile 源码；Windows 暂停，扩展保持原路线。手机上已安装的版本是 `0.3.0-rabby-preview`，并未自动替换为 MetaMask。新开发、构建和测试状态见 [`android/docs/metamask-verification.md`](android/docs/metamask-verification.md)。下面“三端 Rabby”及 Java 原型内容均为历史阶段。

**当前开发路线：三个端全部基于 Rabby 二次开发。** 用户于 2026-10-27 明确否定独立简版，当前改用以下完整上游：

| 项目 | 当前源码基础 | 状态 |
| --- | --- | --- |
| Chrome / Edge | `extension/`：Rabby | 已有 superfast 品牌与网络适配，保留原界面、keyring 和审批体系 |
| Windows | `windows/rabby-desktop/`：RabbyDesktop；`windows/rabbyx-extension/`：配套 RabbyX | 固定源码后接入，不复用旧独立签名服务 |
| Android | `android/rabby-mobile/`：Rabby Mobile | 完整 React Native monorepo，保留上游界面、keyring 与原生安全存储，正在适配 |

用户已声明拥有 Rabby Mobile 二次开发授权；上游整体无公开 LICENSE，来源与授权依据分开记录在 `android/UPSTREAM.json`。各项目保留来源和已有许可；产品使用自己的 superfast 名称与图标。

手机当前安装的 `0.2.0-wallet-preview` 是下述历史原生原型，**不是 Rabby Mobile 版**。该版在后续审查中发现改密取消竞态，修补尚未进入已装 APK；不作为当前交付版。替换时保留数据，不自动读取或迁移钱包秘密。

以下记录为改用完整 Rabby 上游之前的历史实现与验收，不能代表新的 Rabby Desktop/Mobile 已完成。

三个独立客户端项目，服务于 superfast Cosmos EVM 链，原生 SFAST 为 18 位精度。

| 项目 | 平台 | 本轮实际交付 |
| --- | --- | --- |
| [extension](extension/README.md) | Chrome / Edge 浏览器扩展 | 固定 Rabby 完整源码、自有品牌/通道、superfast 网络接入、MV3 构建；实际 keyring 已完成 Windows 链上交易验收 |
| [windows](windows/README.md) | Windows 桌面钱包 | Electron preview.3：创建、助记词/私钥导入、加密密钥库、备份、改密、锁定及逐笔确认的原生 SFAST 签名转账 |
| [android](android/README.md) | Android App | 原生 Java 0.2.0：相同的钱包功能、Android Keystore 设备加密、后台锁定、EVM/REST/Comet 三接口核验 |

扩展基于 Rabby `v0.94.13`，实际提交 `bae583c63ea45ffad1cb5a40ce46e9e17db85218`。保留上游 MIT 许可及品牌限制。各子目录的 README 和验证记录说明实际完成程度；复制源码、构建通过和实际钱包使用不是同一项验收。

不读取现有钱包或旧节点数据，不自动配置主网，不自动启动演示链。所有钱包操作使用用户明确选择并核对的网络。

扩展源代码和资产约 2,800 个文件，原有后台密钥库、签名审批与 UI 保留。Windows 与 Android 现已实现独立单钱包：BIP39/BIP32 标准派生、密码加密、显式秘密备份、不可覆盖已有钱包，以及绑定账户、网络、金额、费用和有效期的一次性转账审批。两端原生钱包只向普通无代码账户发送 SFAST，拒绝低位系统保留地址；ERC20、DApp、质押和治理界面仍是后续功能。

2026-10-27 实际 keyring 测试在全新隔离链广播两笔交易（legacy / type-2），最终收款 `1.000000000000000002 SFAST`，验证费用、Cosmos/EVM 余额、拒绝重放/错误链及重启持久化。Windows 的生产只读模块也核对了该余额。两次节点进程已优雅关闭、端口释放、临时身份清理，不能拿测试地址作为常驻网络。公开证据见 [链上验收](extension/docs/windows-keyring-20261027.json)。

2026-10-27 原生钱包验收：Windows 最终源码 50 项测试通过，实际 WalletService 在新建 Windows Cosmos EVM 链上发送 1 asfast 和 1.000000000000000001 SFAST，核对费用、审批失效、钱包改密及节点重启。Android 已通过 82 项观察模块断言、74 项密码学/签名断言，并在提供的手机上完成第一轮 Keystore 与真实签名转账测试；最终重启与生命周期验收、安装结果见 [Android 验证记录](android/docs/verification.md)。

浏览器实际安装与点击授权、Windows 完整 GUI/安装升级、商店发行和独立安全审计尚未完成。各端的 `docs/verification.md` 分别记录构建、测试替身、真实链和实际设备证据；本地测试链不是正式公共网络，测试结束会关闭节点并撤销临时 USB 转发。
