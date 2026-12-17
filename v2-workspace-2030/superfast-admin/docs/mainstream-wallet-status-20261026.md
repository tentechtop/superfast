# 主流钱包接续状态，2026-10-26

用户已将优先级改为先收尾稳定系统，再适配主流钱包；不再将原生 20000 TPS、混合 10000 TPS 作为本次交付门槛。当前复用已有原生钱包和 MetaMask Snap，不改变原生 Ed25519 账户、派生路径、创世身份、经济与交易签名。

## 当前实现和证据

| 接入方式 | 本地已完成 | 仍缺少的条件 |
| --- | --- | --- |
| Windows 内置钱包 | 余额、收款、固定原生转账、权威费用、记录分页及 ID 恢复；当前核心新链实测、四账本重开 | 当前版实际图形交互、干净系统安装/升级/卸载未重验 |
| MetaMask Flask + Snap 0.1.1 | 当前核心官方 SES 地址/签名和真实转账复验；preview.15/16 有实际独立扩展连接、拒绝、锁定、撤权、重授权证据 | 本轮没有重复浏览器扩展端到端；不能把历史扩展测试算作当前版重跑 |
| 普通 MetaMask + `npm:@superfast/native-wallet-snap` | 固定 npm 版本、提供者及会话绑定、拒绝/撤权保护、来源和权限预检、自包含审核归档 | 组织所有权、公开源码/仓库、支持联系、认可审计、npm 发布、精确版本允许列表；普通版成功交易尚未验证 |
| OKX / Trust 的添加 EVM 网络入口 | 已核对官方接口能力，尚未实现本链适配 | 当前原生 RPC 不具备 Ethereum 账户、原始签名交易、nonce、完整 eth_*；添加名称/RPC 按钮无法解决 |
| Phantom | 已核对官方支持网络列表，未发现本链；未实现适配 | 需要钱包方支持本链交易和账户协议；相同 Ed25519 或派生路径不构成 Solana 兼容 |
| Rabby、其他钱包、移动端 | 未实现、未验收 | 须逐个核对实际协议与平台，不能从 MetaMask Snap 泛化 |
| WalletConnect | 未接入 | 会话必须获钱包批准对应链、账户和方法；接入 SDK 不会增加钱包的本链签名能力 |

当前核心 SHA-256 为 `9ce8ad7f66f703ceef0a5e8b3c5833953f384277b356383a3b53ffcb9e15361a`。新链 `superfast-stage-wallet-stable12-20261026-005223-73938b22` 中，钱包报告含 23 笔本机转账记录和另 1 笔官方 SES 签名转账，后者为 1 lamport、权威费用 5000 lamports；无真实钱包、原始创世秘密或公网。本次仍只开放固定原生转账，Snap 不签任意合约部署/调用，也未集成 MetaMask 资产主页/Keyring 多账户。完整清理及证据见 [稳定版交付](delivery-preview18-stability-20261026.md)。

## 下一阶段的执行边界

先沿现有 MetaMask 原生 Snap 完成允许列表材料和正式审核。公开源码、npm 及第三方审计属于实际外部工作，本轮没有执行或擅自注册。普通 MetaMask 的成功验收必须使用获准的精确版本并实际完成交易，不能用 Flask 成功或测试替身替代。

如果要覆盖多个钱包的“添加网络即可使用”，应另行选择完整 Ethereum 账户/交易/RPC 兼容阶段，定义地址映射、secp256k1 授权、链 ID、nonce、费用与回放保护，再做独立安全和共识验收。当前不会用远端代签、同名方法包装或通用签名绕过这些要求。钱包协议扩展不与本次稳定候选混合发布。

## 官方依据

以下内容于 2026-10-26 重新核对，只用于能力边界，不表示已取得钱包方认可。

- MetaMask 的保护权限需要允许列表；使用本候选的 `snap_getBip32Entropy` 还需认可第三方审计及被审/修复版本。源码、npm 和支持资料也是审核前提：[允许列表](https://docs.metamask.io/snaps/how-to/get-allowlisted/)、[发布格式](https://docs.metamask.io/snaps/how-to/publish-a-snap/)。
- Snap 的非 EVM 私密材料应留在 Snap 执行环境：[非 EVM 网络](https://docs.metamask.io/snaps/features/non-evm-networks/)。
- OKX 的自定义 RPC 说明涉及自定义 EVM 网络：[官方说明](https://www.okx.com/en-gb/help/how-do-i-add-a-custom-rpc-to-the-okx-web3-wallet)。据此结合当前源码判断，尚不能直接接入本链原生 RPC。
- Trust 扩展的 EVM 入口使用 EIP-1193、`wallet_addEthereumChain` 和 `eth_sendTransaction`：[开发文档](https://developer.trustwallet.com/developer/develop-for-trust/browser-extension/evm)。原生新链还有钱包方收录条件，不能靠本地 PR 或库构建视为官方支持：[新链要求](https://developer.trustwallet.com/developer/wallet-core/newblockchain)。
- Phantom 当前支持链见 [官方列表](https://help.phantom.com/articles/41372840389651)。
- WalletConnect 会话需批准链与方法；钱包不支持时不得判成功：[官方命名空间规范](https://github.com/WalletConnect/walletconnect-specs/blob/main/docs/specs/clients/sign/namespaces.md)。
