# 原生 SFAST 钱包与 MetaMask 开发 Snap

2026-10-26 preview.18：当前核心的原生钱包及官方 Snap SES 实际新链回归通过，余额、费用、收款二维码、分页、签名篡改拒绝和重开记录已验证；本轮未重复实际扩展交互。普通 MetaMask 发布/允许列表仍未完成。用户要求稳定后再推进主流钱包，见 [当前接续矩阵](mainstream-wallet-status-20261026.md)、[稳定版交付](delivery-preview18-stability-20261026.md)。下面各预览版记录保留对应历史范围。

preview.17 补充：连接和签名返回后重新核对 Snap 权限，撤权时丢弃签名并要求重连。确认期间报价过期、节点变化及撤权的实际扩展状态见 [本地安全与合约验收](security-contract-acceptance-20261025.md)。合约部署通过本链原生 EVM1 工具完成；当前 Snap 不开放 ERC20 或任意合约签名。普通 MetaMask 未发布/未允许列表的边界保持。下面 preview.16 段落属于该版来源与验收记录。

2026-10-25，桌面版 0.2.0-preview.16、Snap 0.1.1。保持原生 Ed25519、HotStuff-2、SFAST 精度和现有派生，未增加 Ethereum 交易/eth_*。原生功能见 [preview.14](delivery-preview14-wallet-20261025.md)，首次扩展验收见 [preview.15](metamask-extension-acceptance-20261025.md)，当前 npm 候选、普通稳定版实际安装阻塞和包哈希见 [稳定版发布前记录](metamask-stable-preflight-20261025.md)。

## 桌面收发

1. 在「节点管理」启动自己已配置、可信且支持本版只读钱包 RPC 的节点，再进入「钱包 → SFAST 资产钱包」选择网络节点与账户。未创建账户、RPC 不可用、过期数据和零余额分别显示；无节点时仍可离线创建、备份和恢复钱包。
2. 核对网络名称和完整链身份。余额是已确认账户余额；可花余额保守保留租金，转账另付核心预估费用。该数值不承诺可以动用质押本金，也不把累计收益计数当余额。余额和记录每 10 秒刷新；确认报价期间暂停自动刷新，可手动重新查询。
3. 「收款」可输入可选 SFAST 金额并生成公开二维码，主动复制收款信息。载荷为带 SHA-256 校验和的 `superfast://receive/v1` URI，包含链身份、地址和可选整数 lamports。校验和用于发现损坏，不能证明收款人身份，应通过可信渠道核对完整地址。没有二维码图片识别或相机权限入口；扫描后得到的 URI 可粘贴到转账框。
4. 转账输入收款地址或收款 URI、最多九位小数的 SFAST 金额，点击「预估手续费并核对」。确认区显示网络、链身份、完整收款地址、金额、费用和有效期；输入本机钱包密码，点击「确认并解锁签名」。密码短时留在页面内存并及时清除。切换账户/节点或取消会使预览失效，解锁期间的可撤销请求也会取消。
5. 交易 ID 在广播前以公开记录落盘。已广播、待确认、最终确认、节点拒绝、链上失败及结果未知分别显示。未知或超时请按 ID 查询，不要另发一笔替代付款。重开应用、刷新记录只恢复查询，不会自动签名或重发。签名已进入广播阶段后，取消界面不能撤回链上交易。

`1 SFAST = 10^9 lamports`。拒绝负数、指数、超过九位小数、非规范整数和 uint64 溢出。首次收款必须达到核心租金要求；1 lamport 只适用于已满足租金的接收账户。报价来自 `estimateNativeTransfer`，复用核心计算预算、费用计算器、账户扣款与租金检查；没有写死费用数值。广播前会重新核对费用并运行完整有效签名模拟。区块哈希可能先于报价时限过期，此时应重新预估。

原有 `T` 前缀展示地址和原始 Base58 公钥保持。个别字符串可以同时解释为两种不同公钥，输入这类歧义地址会拒绝。请使用完整收款 URI，或输入 `raw:原始Base58公钥`；不要自行删除不确定的字符。收款 URI 内的地址字段明确为 T 展示格式，解析后与原始公钥绑定。

记录分页复用 `getAddressTransactions`，每页 20 条，并查询每笔 `getTransaction` 的费用与执行状态。金额、付款人费用和奖励类型分开展示，不把含奖励的总余额差冒充转账本金。链上地址历史继承核心公开余额变化索引的范围，不声称提供所有历史合约内部调用或逐区块奖励的完整会计账。无执行回执的旧历史不补造认证回执。

桌面公开记录位于 `<程序目录>/data/wallet-history/`，Portable 使用外层 EXE 旁的 data；加密钱包仍在 data/wallets。记录仅含公开意图、ID、状态和查询结果，不含密码、明文密钥或助记词。记录目录有 10000 个文件的上限，待确认恢复每轮最多查询 20 条并优先轮询最久未检查项。保留原有钱包格式、标准 HD 与旧 seed 备份类型，详见 [助记词指南](mnemonic-wallet-guide.md)。

## 外部钱包能力矩阵

| 钱包/平台 | 原生连接与地址 | 固定转账签名 | 广播/最终确认 | 本轮证据 |
| --- | --- | --- | --- | --- |
| 内置 Electron，Windows x64 | 已实现 | 主进程专用 IPC | 核心模拟、广播、ID 恢复与分页 | Node/DOM、新隔离四节点实际交易；未做桌面操作或安装器交互 |
| 内置 Electron，Linux x64/arm64 | 同一界面和专用 IPC | 同一主进程实现 | 同一原生协议 | 两种架构构建验包；具体 Linux 实跑范围以交付记录为准 |
| MetaMask 开发 Snap，Windows Flask 13.50.0 | 已实际连接并核对公开地址 | Snap 内派生 Ed25519，真实确认/拒绝 | 实际新链最终确认，扣款/到账/费用一致 | 正常沙箱的独立无头 Chrome 156.0.8078.47；实际安装、连接、转账、拒绝、锁定、站点撤权及重新授权通过；13.52/13.53 在本环境启动失败 |
| 普通 MetaMask 13.53.0，Windows | npm 来源连接流程已实现；候选尚不能安装 | 允许列表前不能实际签名 | 未有稳定版成功交易结论 | 未修改官方扩展实际取到本地 npm 归档后明确拒绝：not on the allowlist；同归档在 Flask 实际安装成功；未发布、未获准审计/允许列表 |
| MetaMask 移动端、Rabby、OKX、Trust、Phantom | 未实现 | 未实现 | 未实现 | 不从桌面 Snap 或 Ed25519 派生推断兼容 |
| Ethereum 添加网络方式 | 未实现 | 未实现 | 未实现 | 原生 RPC 不提供完整 eth_*、secp256k1 交易和 Ethereum 账户语义 |

官方资料核验于 2026-10-25：[非 EVM 密钥边界](https://docs.metamask.io/snaps/features/non-evm-networks/)、[固定 SLIP-10 派生 API](https://docs.metamask.io/snaps/reference/snaps-api/snap_getbip32entropy/)、[来源权限](https://docs.metamask.io/snaps/reference/permissions/)、[确认 API](https://docs.metamask.io/snaps/reference/snaps-api/snap_dialog/)、[官方运行时测试](https://docs.metamask.io/snaps/how-to/test-a-snap/)、[Flask 开发环境](https://docs.metamask.io/snaps/get-started/install-flask/)。本地开发 Snap 使用 Flask；这不是邀请普通用户导入真实钱包进行试用。

## 开发者本地连接

Snap 源码位于 `external-wallet/snap`，已锁定独立依赖；独立开发包保留 `shared` 与 `external-wallet/snap` 的相邻层级。仅在新浏览器配置和合成账户中验收。本轮用户授权的独立无头浏览器流程见 [实际扩展驱动](../external-wallet/extension-e2e/README.md)；该授权不扩大到现有浏览器或真实钱包。不要把真实 MetaMask 助记词导入面板，也不需要本机加密密码。

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-admin\external-wallet\snap'
npm ci --ignore-scripts
npm run build
npm test
npm run serve
```

将 Snap 仅服务在本机 8080 端口。开发 DApp 复用现有管理网页：在另一个终端进入 superfast-admin，构建页面，为 `nodes.local.json` 配置自己新隔离节点的公开回环 RPC，再运行 npm start。打开启动时给出的 `http://127.0.0.1:39765/#<临时会话>`，进入「钱包」选择节点，在「MetaMask 接入方式」显式选择「Flask 本地开发」，再点击「连接 MetaMask 开发 Snap」并批准。会话片段只保留在页面内存，不复制到 Snap 或持久化。Electron 没有浏览器扩展提供者，外部签名使用此本机网页。

默认接入方式现在是「普通 MetaMask（发布前候选）」，请求 `npm:@superfast/native-wallet-snap` 的精确版本 `0.1.1`，不回退到 local。当前包未公开发布、未获允许列表，页面会说明尚不能安装。EIP-6963 按 MetaMask 类型选择提供者；签名绑定连接时的同一提供者、Snap ID、版本、账户和链身份，事件或选择变化后丢弃迟到结果。EIP-6963 元数据本身不是可信身份证明，仍应由用户控制所安装的钱包扩展。

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-admin'
npm run build
# 在新的 nodes.local.json 中仅配置可信回环 RPC；不复制节点秘密。
npm start
```

开发 Snap ID 为 `local:http://localhost:8080`，普通版候选 ID 为 `npm:@superfast/native-wallet-snap`；调用来源仍仅为 `http://127.0.0.1:39765`。端口占用先核对服务，不能停止其他服务或放宽来源。自行改端口须同时审查来源权限和适配器并重建；没有任意远程代理。版本固定是为了让当前候选与将来审核的精确产物对应，不自动追踪 npm latest。

当前资产和历史在本机伴随页面显示，未实现 MetaMask 资产主页/Keyring 多账户界面。固定 m/44'/501'/0'/0' 派生属于根助记词的原生账户，不等于当前选中的 EVM 地址；相同助记词和派生可保持既有 SFAST 地址。local 与 npm 是不同 Snap 实例，状态各自保存，不自动迁移或清空重放记录。

连接/切换网络需要 Snap 确认；签名只允许完整固定原生转账意图。Snap 仅申请固定路径 `m/44'/501'/0'/0'` 的 ed25519 派生、确认、公开签名结果状态和指定来源 RPC 权限；无网络访问、任意字节签名或远程代签。历史路径保持与本机钱包一致，但不会导入二者的真实秘密。每笔交易在 Snap 内核对链身份、收发地址、金额、费用及有效期；同一请求 ID 返回同一公开签名，篡改重复请求拒绝。状态最多保留 512 个开发签名，达到上限后拒绝新签名，不自动清空防重放记录。

网页处理拒绝和权限错误，账户/网络/连接事件清除当前外部账户；签名返回后再次检查页面账户是否仍有效。实际 Flask 13.50.0 锁定时请求停在解锁界面，解锁后仍须逐笔确认；Snap 专属设置中 Connected sites → Disconnect 撤销的是实际 wallet_snap 站点权限，之后页面拒绝签名且不广播。重新授权保留原地址，不自动重发。锁定后公开地址可能仍显示，不能据此判断钱包已解锁；真实签名由扩展解锁和确认控制。本轮未测实际浏览器重启、Linux 扩展、移动端或普通稳定版体验。

浏览器公开交易记录位于管理端 `.local/browser-wallet/wallet-history`，可通过 `SUPERFAST_WALLET_HISTORY` 指定新的保存目录。HTTP 仅支持公开快照、收款、外部报价、固定签名提交、取消和历史；不能解锁本机钱包、提交密码或选择任意 RPC/执行程序。
