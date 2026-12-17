# superfast 钱包接入

本目录是独立浏览器连接页，不复制到节点 EXE 中。已实现 Keplr Cosmos 账户、转账、质押、解绑、领取委托奖励；Ethereum 接口支持 MetaMask、Rabby 及兼容 EIP-1193/EIP-6963 的注入钱包，提供添加网络、转账和添加 ERC20。钱包自行签名，页面不接收私钥/助记词，不保存密钥或钱包授权。

## 本地使用

需要 Node.js 24+，以及用户主动启动并启用 REST 的新版本节点。默认接口为 EVM 8545、REST 1317、Comet 26657；实际端口以节点参数为准。

```powershell
Set-Location 'F:\workSpace2030\superfast\super-fast-cosmos\wallets'
npm ci --ignore-scripts
npm test
npm run build
npm run dev
```

打开终端显示的 `http://127.0.0.1:5173`，填写实际 Cosmos chain ID 与三个接口，然后“核对网络”。本机私有模式允许回环站点 Origin；启用公开 HTTP 模式时需要将页面 Origin 显式加入 CORS 白名单。正式网站需 HTTPS、真实链 ID 与运维提供的接口，不使用历史 smoke 的临时地址。验收脚本结束后节点已停止，不能直接连其报告地址。

浏览器扩展后台若带有 `chrome-extension://<扩展ID>` Origin，请按实际安装 ID 在节点的 `--json-rpc.cors`（Ethereum）或 `--api.cors`（REST）明确加入。仅接受 32 位小写 a–p ID，无尾部 `/`、端口或通配符；回环模式也不自动允许扩展。此项是跨域兼容设置，不代表实际钱包弹窗或签名已验收，见 [扩展 CORS 记录](../docs/windows-extension-cors-20261027.md)。

Keplr：点击“Keplr · Cosmos”，批准添加网络与连接。账户 coin type 为 60，采用 Ethereum 派生地址，显示相同 20 字节账户的 `0x` 和 `superfast1` 两种表示。转账可以输入这两种收款地址；质押操作填写 `superfastvaloper1...`。领取奖励无需填金额。解绑至少七天，页面不会把尚在解绑中的本金显示为立即可用。

MetaMask / Rabby：在发现的钱包列表选择扩展，点击“连接 Ethereum 钱包”，批准添加/切换网络。原生币 SFAST、18 位精度；由钱包确认转账。需要 Cosmos 质押时使用 Keplr Cosmos 连接。输入已部署 ERC20 地址后，“读取并添加代币”会读取链上 symbol/decimals 并请求钱包添加。

## 接口约定

- Cosmos ID 最后一段为 EVM 数字 Chain ID，连接和每次发送前同时核对 REST node_info 与 eth_chainId。
- Keplr suggestion 的 features 包含 `eth-address-gen`、`eth-key-sign`、`eth-secp256k1-cosmos`。DIRECT protobuf 公钥类型是 `/cosmos.evm.crypto.v1.ethsecp256k1.PubKey`，签名使用钱包的 Cosmos EVM 能力。
- 金额通过十进制字符串转 bigint，最多 18 位。Cosmos account_number、sequence 以 bigint 编码，不经 JavaScript 浮点数。
- 当前 Cosmos 默认 gas=300000、gas price=2000000000 asfast，总费用 0.0006 SFAST；不代表所有未来消息均足够。签名前固定 body/auth/chain/account，钱包返回内容改变时拒绝广播并提示重新确认。
- 监听账户和链切换，清除旧连接；提交后查询真实回执，失败与尚未确认分别提示。
- `eth_sendTransaction` 只调用用户注入的钱包 provider。节点仅接收已签名 `eth_sendRawTransaction`，不会解锁或代签。
- Keplr 的公开 Comet RPC 要通过受限网关提供；详见 [节点指南](../docs/public-chain-guide.md)。

## 已验证与待验收

`npm test` 验证网络配置、精确金额/地址、超过 2^53 的序号、签名内容绑定和切链拒绝。`npm run build` 验证页面编译。

项目根执行 `tools/smoke-wallets-windows.ps1 -SkipBuild`：使用临时内存密钥模拟 Keplr/EIP-1193 协议，与真实 Windows EXE 完成 Cosmos DIRECT 最小单位转账、Ethereum 转账、委托、领取奖励、七天解绑、重放拒绝、CORS、经济发行及持久化。**这不是实际 Keplr/MetaMask/Rabby 浏览器扩展测试**。

待用实际扩展逐项验收：安装版本与网络导入、连接授权/拒绝、签名弹窗的金额/费用、发送与取消、切换账户/链、ERC20 添加、断线恢复。当前没有执行这些人工步骤，未接入 WalletConnect/手机深链、Ledger 或其他硬件钱包，也未将 superfast 提交到钱包默认链目录。EIP 标准兼容不能代替逐钱包认证。

参考官方接口：[Keplr Suggest Chain](https://docs.keplr.app/api/guide/suggest-chain)、[Keplr EVM](https://docs.keplr.app/api/multi-ecosystem-support/evm)、[EIP-6963](https://eips.ethereum.org/EIPS/eip-6963)、[MetaMask 发送交易](https://docs.metamask.io/metamask-connect/evm/reference/json-rpc-api/eth_sendTransaction/)。
