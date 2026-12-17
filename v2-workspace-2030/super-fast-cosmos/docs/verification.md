# 2026-11-08：可配置创世经济与初始余额

管理端 preview.16 使用 economy `policy_version=1` 创建新创世：初始发行量、八类预算和 `genesis_grants` 使用 `asfast` 精确整数，八类预算合计必须等于初始发行量。初始余额只能从社区、空投、生态、网络、运营和流动性预算扣除；团队与创始人预算仍由原治理/锁仓流程领取，原创世账户和治理成员权限没有替代路径。已有省略 `policy_version` 的固定政策创世保持 100 亿 SFAST 校验与原始序列化。

`GenesisGrant`、bootstrap 验证者质押、原创世账户手续费和八个 treasury escrow 在 `ValidateGenesis` 中逐项守恒；模块账户、重复账户、锁仓预算、超额 spending 和未知策略版本被拒绝。管理端本机/外部验证者固定签名包将完整公开创世计划摘要写入 `MsgCreateValidator.description.details`，核心仍只接受签名后的标准 gentx。真实 workflow 证据在相邻管理端 `docs/cosmos-preview16-delivery.md` 及隔离 stage 的 `verification.json`；本轮没有读取原创世私钥、用户钱包或启动现有网络。

# superfast Windows / Cosmos EVM 验证记录

## 2026-11-07：高度治理及面板钱包交易 preview.11

扩展 economy MsgExecute 的固定 payload 字段，增加提案、逐人投票、等待高度、手动执行、治理版本、期限变更及分页事件。保留原创世签名、八预算、精确金额、既有时间锁与发行时钟；旧状态不自动启用新规则。`tools/quality.ps1` 的模块校验、全部 Go 测试、vet 与原生构建通过，SHA-256 `3f3d98bdac355e20c03196e1214872d67daf44cfd8227154d6eee91dfa393781`。新的 SDK 内存测试覆盖发布/截止/执行高度、停时钟不增加高度、不可改票、成员版本失效、精确拨付、防旧接口绕过及导出恢复；未使用原创世秘密提交真实初始化。

同一 EXE 的 Windows 基本链/固定经济钱包协议测试均通过；管理端实际服务在新五节点网络确认转账、验证者注册、自质押、委托、两类奖励领取及撤回委托，验证者由 4 增至 5，链上索引返回 1 asfast 转入，解绑完成时间为链上约 7 天后。证据 `../../superfast-node/tmp/superfast-stage-cosmos-finance-MqQXlZ/verification.json`，安全停止五个测试节点、释放 20 端口。没有等待七天最终到账，没有实际现网升级、真实治理多签或远程 Docker 验收。全部分层记录与软件使用见 [管理端 preview.11](../../superfast-admin/docs/cosmos-preview11-delivery.md)。

## 2026-11-07：管理端 preview.9 钱包签名兼容性

Go 源码未改。新隔离目录 `superfast-node/tmp/superfast-stage-cosmos-wallet-native-I09Zs1/` 实际启动 4 个原生验证者，管理端查询经济/账户状态并生成固定原创世 Ed25519 授权的治理初始化包。新临时 Cosmos EVM 助记词钱包的 SignDoc/Keccak-256 签名银行转账上链成功；没有使用任何真实用户助记词或原创世秘密。测试后全部进程安全停止、16 端口释放。

治理初始化与 founder 绑定未在真实网络提交；原始授权不由新钱包替代。现有 `go test ./app -run '^TestFixedGenesisAndGovernanceStateMachine$' -count=1` 通过，仅为内存应用状态机验收，不等同于外部钱包真实多签。完整证据见 [管理端 preview.9](../../superfast-admin/docs/cosmos-preview9-delivery.md)。未执行全量 Go 质量入口或性能测试。

## 2026-11-07：管理端 preview.8 复制与日志验收

管理端在全新 `superfast-node/tmp/superfast-stage-cosmos-clone-Gcf3Pf/` 实际创建四验证者，再从公开网络配置新建两个独立普通节点；6 个独立 P2P 身份、24 个独立端口，相同 genesis，普通节点未复制验证者 keyring。六节点同步至高度 ≥ 2，六份运行日志由面板实际写盘，运行中调整日志策略并重载确认。全部测试节点安全停止，24 个端口释放。公开结果为该目录 `verification.json`。

Go 源码未修改；Windows 核心 SHA-256 保持 `d9aee927e98ff4039950f1e6d4869571fc0f41a65c5b992b891610f969e5398b`，未重跑全量 Go 质量入口。为远程容器预览交叉构建 Linux amd64 / CGO=0 核心，SHA-256 `7cd118fe41e2407df74b0dc1e0223e84550c569d922e968c73e7524f4e2adba8`，仅构建与 ELF 头检查，没有实际 Linux/Docker 运行或跨机出块验收。用户原网络和秘密未操作。[面板交付与证据](../../superfast-admin/docs/cosmos-preview8-delivery.md)。

## 2026-11-07：管理端 preview.7 的已有节点导入与端口修复

管理端改用原生本机 HTTP 读取节点状态，修复 Fetch 拒绝 4190 导致等待响应；核心本身正常，无需重建节点。新隔离目录 `superfast-node/tmp/superfast-stage-cosmos-import-KrQLj6/` 实际运行四验证者并由另一管理器导入观察，验证原端口保留、外部进程不被停止、停止原控制器后托管启停/重启、移除重新导入保持 genesis 和高度；另外通过 CLI 直接初始化一个普通节点，从 TOML 导入后启动同步。最后所有测试进程正常停止，20 个端口释放。证据见该目录 `verification.json` 和 [管理端验证](../../superfast-admin/docs/verification.md)。

本轮 Go 源码与链规则未改，原生 EXE SHA-256 保持 `D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`；未重跑全量 Go 质量入口。未重启用户现有节点或读取其秘密；不代表远程部署或正式发行验收。

## 2026-11-07：安装版面板的创世组网与多节点验收

管理端 `0.3.0-preview.6` 使用正式面板初始化服务在全新 `superfast-node/tmp/superfast-stage-cosmos-modes-3VcYip/` 创建四验证者固定经济网络与两个普通节点。六个节点使用相同 genesis，初始供应保持精确 100 亿 SFAST；四个验证者的账户、P2P 身份、Ed25519 共识公钥独立，账户使用加密 file keyring。实际验证四节点出块、两普通节点同步、停一继续、停二暂停确认、恢复法定人数后继续；全部托管进程安全停止，24 个端口释放。证据为该目录的 `verification.json`。

本次使用 Windows 原生 `superfastd.exe`，SHA-256 仍为 `D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`，Go 源码未修改且未重跑全量 Go 质量入口。面板生成 NSIS Setup 并完成载荷核对和提取后直接启动检查；未执行实际安装、升级、卸载或原生对话框人工操作。本机开发网络不构成正式发行，跨机公网和上线后增补验证者不在本次实现范围。详细 UI、进程和包证据见 [管理端验证](../../superfast-admin/docs/verification.md)。

## 2026-11-07：Cosmos Windows 便携面板

Go 质量入口及 Windows 原生 `tools/smoke-windows.ps1 -SkipBuild` 通过，节点 SHA-256 为 `D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`。在新回环链上实际验证原生转账、质押、解绑、费用、重放拒绝、重启与端口释放。面板监督模块随后用同一隔离账本与相同核心验证启停及 RPC，具体范围见 [管理端验证](../../superfast-admin/docs/verification.md)。

## 补充：2026-10-27 自有钱包实际 keyring 链上验收

新 CORS 版本节点（SHA-256 `D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`）随后在全新 `superfast-stage-cosmos-wallet-keyring-*` 隔离目录完成实际 Windows 验收。调用 `superfast-wallet/extension/tools/keyring-chain-smoke.cjs`，使用真实 Rabby SimpleKeyring 而非 ethers Wallet 替身，广播 legacy `1 asfast` 与 type-2 `1000000000000000001 asfast`；回执均成功，最终收款 `1.000000000000000002 SFAST`。精确手续费、nonce、Cosmos/EVM 余额一致、重放/错误链拒绝、重启持久化、RPC/REST 精确扩展 Origin 准入全部通过。Windows 宿主实际只读 RPC 模块也取得相同余额并拒绝错误预期 ID。

两次节点启动均通过 managed stdin 优雅退出，五个回环端口释放，临时节点身份已清理。公开证据见 [钱包链上记录](../../superfast-wallet/extension/docs/windows-keyring-20261027.json)，过程与边界见 [keyring 验收说明](../../superfast-wallet/extension/docs/keyring-test.md)。不是实际浏览器/桌面 GUI 验收，未重跑四验证者全套测试；原历史证据与哈希仍保持各自版本含义。

## 补充：2026-10-27 Chrome / Edge 扩展 CORS

新增 `chrome-extension://<32位小写a-p ID>` 精确 Origin 配置与准入。Ethereum RPC / Cosmos REST 的各自白名单需要显式 opt-in，回环地址不自动允许扩展；拒绝端口、路径、query、fragment、userinfo、通配符、其他 ID 与非法字符。新增配置与 POST/OPTIONS 准入测试，完整质量检查和新构建结果见 [扩展 CORS 记录](windows-extension-cors-20261027.md)。本次不启动节点或真实钱包；以下历史验收与原哈希保持不变。

## 最新：2026-10-26 0.3.0-dev 公链基础、固定经济与钱包协议

本节对应最终 Windows amd64 / CGO=0 二进制，Go 1.25.12；SDK 0.53.8、CometBFT 0.38.23、Cosmos EVM 0.6.3 未升级。`bin/superfastd.exe` 为 114,878,976 字节。

```text
SHA256 16E4D54892BFECB4E76B996C10E850058089F35C4C955CC13FFE6CF84CCE6219
```

### 实现与代码检查

- 接入 evidence、独立多节点 P2P、显式公网服务开关、精确 HTTP Host/Origin 白名单与资源限制；增加 Cosmos REST、SDK 快照/状态同步和保留高度/罚没状态的全模块导出。
- 新增 `x/economy`：100 亿初始供应、八用途真实 escrow、原 Ed25519 公钥的 Cosmos 授权地址、受限时间发行、年度衰减及滚动上限、M-of-N 预算支出、团队/创始人时间锁。原生 SFAST 保持 18 位，未读取原创世秘密或迁移旧链。
- 固定经济创世绑定实际共识时间与初始高度；引导质押必须与 network 支出、账户余额、本人签署的 gentx 对应；禁止未注册的引导额度启动链。
- `wallets/` 新增 Keplr Cosmos DIRECT、Ethereum 钱包 EIP-1193/EIP-6963 接入页面；支持转账、Cosmos 委托/解绑/奖励领取、ERC20 添加请求、链身份校验与账户切换处理。
- `tools/quality.ps1` 退出 0：gofmt、go mod verify、全量 Go 测试、vet、Windows 构建通过。测试覆盖 1000 天发行上限、年度衰减、烧币不能重开额度、无合格者额度过期、时间锁、nonce、零地址、创世时间/高度篡改。SDK 内存 bank + ante 实际验证两个临时治理账户的 DIRECT 签名，缺签/伪造第二签名被拒绝；有效双签可执行预算支出。原创世配置成功路径只通过直接 keeper 调用验证，没有签署真实原创世交易。
- 钱包 `npm test` 4 项通过，`npm run build` 通过；构建存在单 JS 包超过 500 kB 的体积提示（834.10 kB / gzip 230.21 kB），不作为功能失败。未做前端性能指标承诺。

### 四组 Windows 实际验收

| 验收 | 结果 | 公开证据 |
| --- | --- | --- |
| Cosmos 基础：签名转账、费用、质押、七天解绑、重放、重启 | PASS | [native](windows-native-v030-verification-20261026.json) |
| EVM：legacy/type-2、合约/ERC20、日志、过滤器、失败原子性、共享 nonce、持久化身份与启动失败恢复 | PASS | [EVM/ERC20](windows-evm-v030-verification-20261026.json) |
| 四验证者 + 两全节点：容错、同步、快照、离线与双签罚没、重启 | PASS | [public-chain](windows-public-v030-verification-20261026.json) |
| 固定经济 + REST + 钱包协议：新增发行、奖励领取、拒绝越权、钱包签名交易、导出时钟与重启 | PASS | [wallets/economy](windows-wallets-economy-v030-verification-20261026.json) |

执行入口：`smoke-windows.ps1 -SkipBuild`、`smoke-evm-windows.ps1 -SkipBuild`、`node tools/evm-client/public-network.mjs`（已编译临时证据工具/安装锁定依赖）、`smoke-wallets-windows.ps1 -SkipBuild`，均退出 0；复现第三项可用完整包装入口 `smoke-public-windows.ps1 -SkipBuild`。

实际结果：

- ERC20 `0x314c22a0961369FC8a3F6f8F29f81875aa1dfCDA`，开发链 `superfast-local-1793029308836`，部署交易 `0xbebdad95c0ee1c2bc208b477c709d5178cb5020f9d461694d38db2312e9faf8c`。完成 18 位 transfer、approve、transferFrom、撤销、无授权回滚及重启后余额/日志/allowance 核对。
- 多节点链 `superfast-testnet-1793029320063`：四个独立验证者，停一继续、停二停止确认、恢复法定权重后继续；普通全节点追块；两个独立 RPC 信任锚支持第六节点状态同步，ERC20 状态恢复。同高度 block/app hash 一致。
- 同一临时验证者离线罚没 1,000 SFAST；签名 unjail 后恢复。伪造证据拒绝；实际冲突签名导致再罚 4,950 SFAST，进入永久 tombstone。重复证据不重复扣罚，unjail 被拒绝，整体重启保持记录，最终高度 272。fixture 的 jail 等待为 60 秒、timeout_commit 为 300 ms；默认 jail 为 600 秒，不能以该回归推导 TPS 或生产延迟。
- 固定经济链 `superfast-testnet-1793029314302` 初始供应精确为 `10000000000000000000000000000 asfast`，八预算锁定，governors 为空。已认证验证者获得真实新增发行并领取奖励；普通验证者尝试初始化治理被拒绝。
- Keplr 协议 DIRECT 最小单位转账 `41612C665851F5FAF3C1A8FEF8188C2594DA07743679967024AD22D8A1DB3393`；Ethereum 钱包协议转账 `0x8381278264c123157bc06414fd48270fa0286e899cb02fcc083c4128a0b23d2d`。同一收款账户最终得到 2 asfast；随后委托、奖励领取、解绑通过，解绑到期至少七天。链上拒绝 Cosmos 重放，节点不提供 eth_sign/解锁/代发交易。
- 全模块导出保留经济时钟及高度；原账本重启保持余额和时钟。没有执行导出到新账本的完整恢复演练。
- 四份报告哈希与最终 EXE 一致；所有本次正常节点以私有 stdin shutdown 退出，端口复用检查通过，最终没有残留 superfastd 进程。

隔离数据均位于 `../../superfast-node/tmp/`：`superfast-stage-cosmos-20261026-234142-eed410`、`superfast-stage-cosmos-evm-1793029308836-d39830`、`superfast-stage-cosmos-public-1793029320063-f968cb`、`superfast-stage-cosmos-wallets-1793029314302-2154ce`。这里只复制公开报告，未复制 keyring、共识私钥或其他秘密到源码/文档。

### 当前限制

钱包验收使用临时内存 Keplr/EIP-1193 协议适配器签名，并广播给真实节点；`browser_extensions_tested=false`。实际 Keplr、MetaMask、Rabby 弹窗、取消、默认链目录、移动端/硬件钱包均未验收，不能声称这些产品已认证支持 superfast。

公网跨机、TLS/受限 Comet 网关、监控告警、抗攻击容量、生产 TPS、安全审计、链升级与迁移演练、IBC/资产桥和桌面接入仍未完成。正式治理成员、团队受益人、公开 chain ID/节点端点未配置；没有公开部署或正式资金发放。本版不是可宣称生产就绪的主网发布。

详细使用说明：[公链节点](public-chain-guide.md)、[经济规则](economy-policy.md)、[钱包](../wallets/README.md)、[验证者条件](validator-conditions.md)。以下历史章节与哈希原样保留，仅代表相应旧版本。

---

## 2026-10-26 ERC20 实际部署与验证者条件核对（0.2.0 历史）

新增 `contracts/SuperfastTestToken.sol`，使用锁定的 OpenZeppelin Contracts 5.4.0：18 位精度、固定供应 1,000,000 SFTT，无外部增发或管理员入口。SFTT 是测试合约资产，原生手续费和质押仍使用 SFAST。

`node --check` 检查 `tools/evm-client/erc20.mjs` 和 `smoke.mjs` 通过；`tools/smoke-evm-windows.ps1 -SkipBuild` 使用锁文件安装依赖后，真实 Windows EXE 完整验收 PASS，退出码 0。本轮没有修改节点 Go 代码，复用下节已通过 quality 的构建，EXE SHA256 仍为 `49065C88DAAD02F747CAFF56BBCDDADB9B4E84BA8FB7A72952908729A3095931`；未将此前 Go 检查描述为本轮重跑。

- 新链 `superfast-local-1793024857586`，ERC20 地址 `0xD2F3C0fDC66DF2c65920BFF04F92E75B72de935a`，部署区块 10。部署代码与编译结果一致；元数据、总供应和初始 mint 事件正确。
- 实际完成精确 18 位 transfer、approve、独立 spender 的 transferFrom、撤销授权；未授权的实际交易 status=0，状态保持。超额 allowance、撤销后的支出、余额不足和零地址转账通过调用校验确认拒绝。
- 核对 Transfer/Approval 事件、原生 SFAST 手续费和固定供应守恒；重启至高度 17 后代码、余额、授权、供应、历史回执与日志均保持。原有 EVM 完整验收项目同时通过。
- 从运行节点查询 staking/slashing 参数和 bonded 验证者：前 100 个正整数共识权重候选者可进入活跃集合，权重单位为 1 SFAST，CLI 默认最低自质押声明为 1 asfast。测试自质押 100,000 SFAST 不是正式准入门槛。
- 当前未装配双签证据处理的 `x/evidence` 模块，不能把参数中的双签罚没比例视为该功能已经实现；未执行多验证者离线或双签罚没验收。本轮只记录当前规则，没有改变经济政策。
- 两次正常运行均通过私有 stdin 优雅退出，四个端口全部释放。

详细交易和构建证据见 [ERC20 部署记录](erc20-deployment-20261026.md)、[完整公开结果](windows-erc20-verification-20261026.json)和[验证者条件](validator-conditions.md)。源目录为 `../../superfast-node/tmp/superfast-stage-cosmos-evm-1793024857586-ae88ff/`。本次仍为本机单验证者开发链，不代表公网部署或生产验收。

---

## 2026-10-26 集成复核与边界补强

本节对应最新 `0.2.0-dev` 构建；下方先前记录及其二进制哈希保持原样，属于之前的构建。

### 修复

1. **数据库链身份与创世内容绑定**：之前仅比较 app.toml 和 genesis.json 的 Chain ID；CometBFT 实际会优先使用数据库中的 genesis，因此同时改动两个文件可能使 EVM 配置与旧账本的链身份脱节。现在装载 Comet 状态库时核对保存的 Chain ID 和完整创世内容，不匹配立即失败。JSON 比较使用精确数字，允许格式/对象字段顺序差异，不能因 float64 舍入忽略金额变化。真实节点已测试两个文件一起变更仍被拒绝，恢复原文件后账本正常继续。
2. **启动失败的资源清理**：后续监听失败时也取消并等待 gRPC 工作协程，再关闭数据库；Ethereum HTTP Serve 的异常退出纳入节点 errgroup。真实节点测试占用 Ethereum 端口导致启动失败，释放占用后同一数据目录和全部端口能够正常重启。
3. **补强交易与状态验收**：增加无效 ECDSA r=0、余额不足、合约 out-of-gas、失败交易费用/nonce、Cosmos/EVM 共享 nonce，以及节点重启、交易缓存清空后的旧签名重放校验。

### 代码检查

`tools/quality.ps1` 通过 gofmt、模块校验、Go 测试、vet 和 Windows 构建。新增单元检查覆盖持久化 genesis 绑定、超出 float64 精度的金额变更，以及 Ethereum 消息不能通过普通 Cosmos envelope 绕过 EVM 验签（包括 simulate 路径）。`node --check` 和 PowerShell 脚本语法检查通过。

当前 Windows EXE：113,945,088 字节。

```text
SHA256 49065C88DAAD02F747CAFF56BBCDDADB9B4E84BA8FB7A72952908729A3095931
```

### 实际 Windows EXE 验收

- Cosmos 回归 `tools/smoke-windows.ps1 -SkipBuild`：PASS，退出码 0。新链 `superfast-local-1793023383150`；18 位转账、质押、七天解绑、费用、原生重放、供应守恒、两次优雅停机和高度 7 重启持久化全部通过。证据：[windows-native-hardening-verification-20261026.json](windows-native-hardening-verification-20261026.json)。源目录 `../../superfast-node/tmp/superfast-stage-cosmos-20261026-220303-f87eaf/`。
- EVM 完整增强验收 `tools/smoke-evm-windows.ps1 -SkipBuild`：PASS，退出码 0。新链 `superfast-local-1793023387707`；之前的 1 asfast 精度、legacy/type-2、Solidity 部署/存储/事件/过滤器、revert、Host/Origin 与签名方法边界全部回归通过。证据：[windows-evm-hardening-verification-20261026.json](windows-evm-hardening-verification-20261026.json)。源目录 `../../superfast-node/tmp/superfast-stage-cosmos-evm-1793023387707-ce049d/`。
- 无效签名及超出余额的交易由真实 RPC/节点拒绝；有效账户 nonce 不增加。
- 合约调用耗尽 gas 后回执 status=0，原存储值保持；发送者扣款精确等于回执 `gasUsed * gasPrice`，nonce 正常加 1。
- 同一验证者发出 Cosmos 原生转账后，Ethereum 查询到的 nonce 同步增加 1；两条接口共用账户状态。
- 重启后再次提交此前签名交易，明确因 nonce/sequence 错误拒绝；发送者和收款者余额及 nonce 均不变。本次不依靠重启前的交易缓存作为防重放证据。
- 故意同时改动 app.toml 和 genesis.json 的链 ID，启动明确报告与数据库中链身份不一致；恢复配置成功重启。
- 故意占用 Ethereum HTTP 端口，节点以失败退出；释放占用后使用同一账本重启成功，确认启动失败没有阻止后续正常运行。
- 正常运行两次均通过私有 stdin 优雅退出；重启继续到高度 10，合约状态、余额、nonce、历史回执和日志保持。最终四个端口释放，测试节点全部退出。

上述两份报告的哈希均匹配当前 EXE。此次修复和验收均只使用新建隔离开发链，不修改相邻旧链源码、正式经济政策或任何真实钱包。

### 仍未覆盖

这是本地单验证者集成与故障边界验收，不等于生产安全审计。强杀/断电后的崩溃恢复、多验证者故障、跨机/公网、生产性能、正式发行与治理规则、桌面端集成仍未完成；不能因本轮通过而算作已实现。

---

## 以下为前轮实现与验收记录（原样保留）


## 2026-10-26：0.2.0-dev，18 位 SFAST 与 Cosmos EVM

用户追加授权：现在集成 Cosmos EVM，链名 superfast，代币 18 位精度，保持原生 Windows。以下结果对应本轮最终二进制；后面的 0.1.0 基础链记录是历史证据，不能用于描述当前模块或精度。

### 实现

- Cosmos EVM 0.6.3 的 evm / feemarket 模块与现有 SDK 0.53.8、CometBFT 0.38.23 集成；Go 1.25.12、CGO=0、Windows amd64、GoLevelDB。geth 使用上游指定的 Cosmos fork v1.16.2-cosmos-1。
- 链名 superfast，`1 SFAST = 10^18 asfast`。bank 与 EVM 共用原生余额；投票权重按 10^18 换算。保留七天解绑，不加载旧链数据，不迁移旧 9 位测试账本。
- `superfast-local-<数字 EVM ID>` 将 Cosmos genesis 网络 ID 与 EIP-155 ID 绑定；init 写入 app.toml，启动拒绝两者不一致。限制正整数为 1–15 位、无前导零。
- 注册 Ethereum 密钥与签名类型、coin type 60、Bech32/hex 地址 codec。Ethereum envelope 使用官方 MonoDecorator；Cosmos envelope 保留 SDK 标准验签且拒绝伪装的 MsgEthereumTx。旧式 Cosmos EIP-712 扩展未启用，避免其 CGO 依赖。
- Ethereum HTTP RPC 提供查询、原始签名交易及轮询过滤器。RPC 使用空内存 keyring，并显式限定方法；不提供代签、解锁、personal/debug。方法大小写、混合无效元素的 batch 和尾随 JSON 不能绕过边界。
- 保留回环地址、Host/Origin 校验、严格 TOML/JSON、显式绝对 home、空目录初始化和 managed 私有 stdin 优雅关闭。
- 添加 Comet 事件通道关闭适配，解决启用 EVM 过滤器后等待通道结束的停机问题；pending listener 使用原子装配。HTTP 停止、事件退订、Comet 停止和数据库关闭均纳入现有 Windows 生命周期。
- 未安装默认通胀 mint、gov、IBC 或 ERC20 资产桥模块。EVM 内部 mint/burn 权限只用于原生余额记账；本轮验证原生供应守恒。

### 代码检查与构建

`tools/quality.ps1` 退出码 0：gofmt、go mod verify、go test ./...、go vet ./...、Windows EXE 构建全部通过。所有 PowerShell 脚本语法解析及 `node --check tools/evm-client/smoke.mjs` 通过。Go 测试包含模块、genesis、费用、开发网络 ID、严格配置、CLI/managed、HTTP 方法与 Host/Origin 边界。

最终 `bin/superfastd.exe`：113,938,432 字节；`version` 为 `0.2.0-dev`。

```text
SHA256 750E41D13A593AE8FB1D6D0BF49F893D8AB0C407DB5F5094D7A58D0DA58B88DA
```

### 实际 Windows EXE：Cosmos 路径

`tools/smoke-windows.ps1 -SkipBuild` 返回 PASS，退出码 0。新链 `superfast-local-1793022409395`；证据 [windows-native-18-verification-20261026.json](windows-native-18-verification-20261026.json)。源 stage 为 `../../superfast-node/tmp/superfast-stage-cosmos-20261026-214649-4e78af/`。

- 初始供应 1,000,000 SFAST，自质押 100,000 SFAST；CLI 使用 Ethereum secp256k1 临时测试账户。
- 转账 1 SFAST，收款余额精确为 `1000000000000000000` asfast；发送者同时支付 `250000000000000` asfast 手续费。
- 追加委托和解绑各 1 SFAST；解绑完成时间相对提交区块至少 604800 秒，未实际等待七天。
- 零费用拒绝、原样重放拒绝、原生供应不变；重放命中 Comet 缓存，本项不单独证明清空缓存后的 sequence 拒绝。
- 两次 stdin 优雅停机，重启继续到高度 7；余额、解绑金额及完成时间保持，三个端口释放。

### 实际 Windows EXE：Ethereum 路径

`tools/smoke-evm-windows.ps1 -SkipBuild` 使用锁定 npm 依赖后返回 PASS，退出码 0。新链 `superfast-local-1793022414250`，EVM ID `1793022414250`；证据 [windows-evm-verification-20261026.json](windows-evm-verification-20261026.json)。源 stage 为 `../../superfast-node/tmp/superfast-stage-cosmos-evm-1793022414250-7708af/`。

- 使用 ethers 6.15.0，验收钱包仅在客户端内存生成；验证者使用新隔离 test keyring。
- Legacy 原始签名交易转账 **1 asfast**，收款在 EVM 与 Cosmos bank 中都等于 1；发送者精确扣除本金和 receipt 的 `gasUsed * gasPrice`。
- EIP-1559 type-2 转账 1 SFAST；错误 Chain ID、未保护交易、零 EVM 费用和已提交交易重放被拒绝，拒绝后 nonce 未增加。重放项包含缓存拒绝，不冒充缓存清空后的专项验证。
- 使用 solc `0.8.30+commit.73712a01`、Prague target 编译 Counter.sol；真实部署、gas 估算、eth_call、写入和 eth_getStorageAt 通过。写入 `2^200 + 123456789`，证明 uint256 值未经过 JS 浮点数。
- 合约地址 `0x0a2cb1B35b714b5f98751a6D35F77d895553f592`；部署 tx `0x7fdf5e864135232038f1838e475b96abc627ae807480d1abe49ae7c1b669dbdf`。这些只属于该次临时开发链。
- 事件 receipt/getLogs 正确；区块、pending、日志过滤器及卸载通过。eth_call revert 与已上链失败交易 status=0 均正确，失败后合约状态保持。
- Cosmos 原生签名转账 `1234567890123456789` asfast 到 Ethereum 地址，EVM 余额精确增加同额，bank 余额一致。
- 测试总供应保持 `1000100000000000000000000` asfast（1,000,100 SFAST）；未出现额外原生发行。
- web3_clientVersion 返回 superfast/0.2.0-dev 标识，web3_sha3 对十六进制字节计算 Keccak，空字节标准向量校验通过。
- eth_accounts 返回空列表；通用签名/解锁/调试方法未开放，远端 Host/Origin 返回 403，配置 EVM ID 不一致时在启动前拒绝。
- 保持过滤器启用后优雅退出，重启继续到高度 9；合约值、余额、nonce、历史交易回执和事件日志均保持。两次正常退出，四个端口全部释放。

两份实际验收报告的 EXE SHA256 均与上述最终构建一致。所有本轮节点进程已停止；没有将编译或内存测试代替实际 Windows 运行结果。

### 未实现或未验收

- 当前是单验证者本机开发链。多验证者容错、公网/跨机、生产性能、安全审计、干净 Windows 主机和实际用户加密 keyring 尚未验收。
- 未实测 MetaMask 浏览器交互；当前验证的是 HTTP RPC/ethers。WebSocket、任意网站 CORS、REST、IBC、Cosmos 原生资产/ERC20 桥、Cosmos 特有预编译接口未启用。
- gRPC 随节点运行，未做独立外部 gRPC 客户端全接口验收；未声称 Ethereum 全接口一致性或 Merkle 状态证明兼容性通过。
- 正式经济政策、原创世授权映射、完整发行/预算模块、多机部署、状态导出/升级、桌面端接入和安装包尚未完成。
- 本轮仅修改本项目与根 AGENTS 的项目例外说明，没有修改相邻旧链或管理端源码、读取真实钱包、启动历史网络、初始化 Git 或公开部署。

---

## 历史归档：0.1.0-dev（以下原记录保持不变）

# Windows Cosmos 基础链验证记录

日期：2026-10-26。用户范围：独立 Cosmos SDK 基础链、账户/转账/质押/本地验证、原生 Windows；EVM 留待后续。

## 实现与构建

- 使用 Go 1.25.12、Cosmos SDK 0.53.8、CometBFT 0.38.23；Windows amd64，关闭 CGO，使用 GoLevelDB。
- 新增账户、银行、质押、奖励分配、罚没、共识参数及 genesis 模块装配；没有 mint/治理/EVM 模块和原生铸币权限。
- SFAST 展示精度为 9，账本与交易使用精确整数 lamports；默认每 1 SFAST 为 1 单位投票权重。
- 原生正数手续费在应用 ante 路径校验；采用 SDK 标准验签、sequence、余额及 gas 检查。
- 明确开发链 ID、空目录 init、显式绝对路径 home、回环监听、拒绝未知/重复 TOML 配置项及重复 JSON 字段。
- Windows 后台节点由私有 stdin 请求关闭，随后停止 CometBFT 并关闭应用数据库。没有用强杀作为成功停机。
- SDK 默认 init 会重新打开 pprof，已在 init 写配置前恢复关闭；修正 CLI 输出流，使 AutoCLI 查询结果可被 PowerShell 正确解析。

`tools/quality.ps1` 已通过格式检查、`go mod verify`、`go test ./...`、`go vet ./...` 和 Windows EXE 构建。PowerShell 工具脚本语法解析通过。

二进制：`bin/superfastd.exe`，96,145,408 字节。

```text
SHA256 B880E62A0A98B8EB265ADC128C6FBCF77CC40423E8D828DA0A55D00D1F05A6D0
```

## 自动化逻辑测试

Go 测试覆盖模块装配、未启用 mint/gov/EVM、原生币元数据、拒绝过短解绑和额外 mint 状态、费用 denomination/正数/混币拒绝、开发链 ID、JSON 重复字段、TOML 未知/重复项、回环地址、CLI 构造和 managed 管道取消。

这些测试与下方真实 EXE 验收分开记录；没有把内存应用或编译成功当成节点运行成功。

## 真实 Windows 进程验收

最终完整通过的隔离链：`superfast-cosmos-local-20261026-021805-6c8244`。

源证据：`../../superfast-node/tmp/superfast-stage-cosmos-20261026-021805-6c8244/verification.json`。公开结果副本见 [windows-local-verification-20261026.json](windows-local-verification-20261026.json)，包含二进制哈希、三个已确认交易哈希和测试结果，不含身份秘密。

- 真实 Windows EXE、单验证者、三个回环端口，首次观察到已提交高度 2。
- 创世测试供应 `1000000000000000` lamports；自质押 `100000000000000` lamports。
- 签名转账收款 `1000000000` lamports；发送者减少 `1000001000` lamports，包括 `1000` 手续费。
- 签名追加委托 `1000000000` lamports，委托余额变为 `100001000000000`。
- 签名解绑 `1000000000` lamports，链上完成时间相对交易区块时间至少 604800 秒。
- 交易后原生总供应不变；零费用交易因缺少正数原生手续费而拒绝，检查了明确错误原因。
- 原样重放已确认签名交易，被 CometBFT 重复交易缓存拒绝，没有第二次转账。当前验收不把缓存拒绝等同于已单独测试缓存清空后的 sequence 验证。
- 两次通过私有 stdin 优雅停机，重启继续至高度 7，收款余额与解绑金额/完成时间保持一致。
- 退出后成功重新绑定全部三个测试端口，证明端口已释放。

最终 `tools/smoke-windows.ps1 -SkipBuild` 返回 `PASS`，退出码 0；运行二进制哈希与上述质量检查产物一致。所有本轮节点进程均已退出。

## 尚未完成或未验证

- 没有等待实际七天领取解绑本金；当前仅验证链上等待期限、金额和重启持久化。
- 单验证者回环测试不能证明多节点容错、跨机/公网网络、跨 NAT、实际生产性能或安全审计完成。未做 TPS/延迟基准，未降低经济/共识要求宣称达标。
- 真实桌面 GUI、安装/升级/卸载、Windows 服务、干净 Windows 主机，以及实际用户加密 keyring 未验收。
- gRPC 服务已随节点启动；未单独进行外部 gRPC 客户端兼容性验收。REST 未启用。
- 正式 100 亿供应、八用途托管、原创世授权映射、发行衰减/滚动上限、完整惩罚经济政策尚未移植。本地测试 genesis 不代表正式经济政策。
- EVM/Solidity、Ethereum RPC、MetaMask、IBC、多验证者组网、状态导出/链升级迁移、管理端接入尚未实现。
- 未运行相邻旧节点或管理端的回归，因为未改其源码；未读取旧钱包或旧节点身份；未初始化 Git、公开部署或发布分发安装包。
# 2026-11-08：可配置创世经济与初始余额

管理端 preview.16 使用 economy `policy_version=1` 创建新创世：初始发行量、八类预算和 `genesis_grants` 使用 `asfast` 精确整数，八类预算合计必须等于初始发行量。初始余额只能从社区、空投、生态、网络、运营和流动性预算扣除；团队与创始人预算仍由原治理/锁仓流程领取，原创世账户和治理成员权限没有替代路径。已有省略 `policy_version` 的固定政策创世保持 100 亿 SFAST 校验与原始序列化。

`GenesisGrant`、bootstrap 验证者质押、原创世账户手续费和八个 treasury escrow 在 `ValidateGenesis` 中逐项守恒；模块账户、重复账户、锁仓预算、超额 spending 和未知策略版本被拒绝。管理端的本机/外部验证者固定签名包将完整公开创世计划摘要写入 `MsgCreateValidator.description.details`，核心仍只接受签名后的标准 gentx。真实 workflow 证据在相邻管理端 `docs/cosmos-preview16-delivery.md` 及隔离 stage 的 `verification.json`；本轮没有读取原创世私钥、用户钱包或启动现有网络。
