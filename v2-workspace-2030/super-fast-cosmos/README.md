# superfast：Cosmos SDK + Cosmos EVM

Windows 原生 Cosmos 公链工程，节点为 `bin/superfastd.exe`，当前版本 `0.3.0-dev`。支持 Cosmos 账户、转账、质押与七天解绑、Cosmos EVM、Ethereum HTTP JSON-RPC 和 Solidity 合约。本版补齐多验证者组网、离线/双签罚没、状态同步、固定经济模块、Cosmos REST 与浏览器钱包连接页；仍处于隔离网络验收阶段。

**链名 superfast，原生币 SFAST，18 位精度：1 SFAST = 1,000,000,000,000,000,000 asfast。** Cosmos bank 和 EVM 共用同一份原生余额，最小单位均为 asfast，不需要余额缩放桥。金额使用整数或 bigint。

这是独立开发网络；测试资产不是正式发行或旧链资产。旧 9 位 lamports 测试链及相邻 HotStuff-2 链保持独立，不能用此版本直接打开旧账本。

## 固定版本

2026-11-07 增加 economy 高度治理：投票默认 120000 块，通过后等待 18000 块，初始化可配置；仅成员投票，固定类型提案经手动多签执行。旧网络协调所有验证者升级后，由旧成员多签显式启用，不能混合新旧核心直接使用新交易。相邻管理端 preview.11 还提供钱包转账、注册新验证者、质押/委托与撤回和收益面板；已在隔离 Windows 原生网络验证。具体规则与边界见 [经济规则](docs/economy-policy.md)、[验证记录](docs/verification.md)。

| 项目 | 版本/设置 |
| --- | --- |
| Go | 1.25.12 |
| Cosmos SDK / CometBFT | 0.53.8 / 0.38.23 |
| Cosmos EVM | 0.6.3 |
| Ethereum 引擎 | 上游指定 `cosmos/go-ethereum v1.16.2-cosmos-1` |
| Windows | amd64，CGO=0，GoLevelDB；无需 WSL、Docker 或 C 编译器 |
| EVM 验收客户端 | Node.js 24+、ethers 6.15.0、solc 0.8.30、OpenZeppelin Contracts 5.4.0，锁文件固定 |
| 地址 | `superfast1...` / Ethereum `0x...`，验证者 `superfastvaloper1...` |
| 网络 ID | `superfast-local-<ID>` / `superfast-testnet-<ID>` / `superfast-<ID>` |
| EVM Chain ID | 1–15 位正整数、无前导零，须与 genesis 后缀一致 |
| 出块 gas 上限 | 30,000,000 |
| 最低 gas price | 1,000,000,000 asfast（0.000000001 SFAST） |
| 权重 / 解绑 | 每 1 SFAST 对应 1 个整数投票权重；至少 7 天 |

依赖选择匹配现有 SDK 0.53 系列，见 [Cosmos EVM 0.6.3 官方版本](https://github.com/cosmos/evm/releases/tag/v0.6.3)。实际依赖以 go.mod/go.sum 为准，不自动跟随 latest。

## Windows 构建与实际验收

Windows x64 安装包包含 `superfastd.exe` 和本机管理面板，详见 [管理端安装版](../superfast-admin/README.md#cosmos-evm-windows-安装版)。面板提供创世主模式创建本机固定经济网络及 4–8 个验证者，普通模式创建或导入多个节点；也可按下文使用命令行。面板创建的网络仍属独立本机开发网络，不代表正式发行或公网部署。

在 PowerShell 7 执行：

```powershell
Set-Location 'F:\workSpace2030\superfast\super-fast-cosmos'
.\tools\quality.ps1
.\bin\superfastd.exe version
# Cosmos 转账、质押、解绑、重放拒绝及重启
.\tools\smoke-windows.ps1 -SkipBuild
# EVM 原始交易、Solidity/ERC20 合约、授权、日志、过滤器、重启；需要 Node.js 24+
.\tools\smoke-evm-windows.ps1 -SkipBuild
# 四验证者、两全节点、容错、快照恢复与罚没
.\tools\smoke-public-windows.ps1 -SkipBuild
# 固定经济、REST、Keplr/EIP-1193 协议真实链上交易和页面构建
.\tools\smoke-wallets-windows.ps1 -SkipBuild
```

仅构建可执行文件使用 `tools/build-windows.ps1`。quality 包含格式、依赖校验、Go 测试、vet 和 Windows 构建；EVM smoke 使用 `npm ci --ignore-scripts` 安装锁定的测试依赖，不把 Node.js 加入节点运行依赖。

每次 smoke 都在 `../superfast-node/tmp/superfast-stage-cosmos-*` 新建独立目录，使用新链 ID、临时身份、回环端口。脚本不覆盖已有数据；结束会通过私有 stdin 优雅停机并检查端口释放。结果保存为该目录的 `verification.json`。测试 keyring 仅供隔离测试，不能保存真实资产；EVM 验收钱包仅存在于测试进程内存，结束后无法恢复。

实际验收和限制见 [验证记录](docs/verification.md)。

已实际部署并验收一个 18 位、固定供应的 ERC20 测试合约，源代码为 [SuperfastTestToken.sol](contracts/SuperfastTestToken.sol)，地址和交易证据见 [ERC20 部署记录](docs/erc20-deployment-20261026.md)。测试覆盖 transfer、approve、transferFrom、授权撤销、拒绝路径及重启恢复。SFTT 是独立合约代币，原生手续费和质押仍使用 SFAST。

验证者的注册、活跃集合、自质押、在线和解绑条件见 [当前验证者条件](docs/validator-conditions.md)。脚本的 100,000 SFAST 自质押是测试投入量。已接入证据模块，并实际验证离线 1%、双签 5% 罚没及 tombstone。

公链组网与运维入口见 [组网指南](docs/public-chain-guide.md)，100 亿初始供应、八用途预算、受限发行和治理见 [18 位经济规则](docs/economy-policy.md)，Keplr / MetaMask / Rabby 连接页见 [钱包接入说明](wallets/README.md)。

## 手动创建新的本地链

以下所有资产都是测试分配。`--home` 必须是显式绝对路径，init 只接受新空目录。示例每次产生新的数字网络 ID，不要重新初始化已有节点。

```powershell
$evmID = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString()
$chainID = "superfast-local-$evmID"
$nodeHome = "F:\workSpace2030\superfast\superfast-node\tmp\superfast-stage-cosmos-manual-$evmID\node1"
.\bin\superfastd.exe init superfast --chain-id $chainID --home $nodeHome
.\bin\superfastd.exe keys add validator --algo eth_secp256k1 --no-backup --keyring-backend test --home $nodeHome
$address = (.\bin\superfastd.exe keys show validator --address --keyring-backend test --home $nodeHome).Trim()
.\bin\superfastd.exe genesis add-genesis-account $address 1000000000000000000000000asfast --home $nodeHome
.\bin\superfastd.exe genesis gentx validator 100000000000000000000000asfast --chain-id $chainID --keyring-backend test --home $nodeHome
.\bin\superfastd.exe genesis collect-gentxs --home $nodeHome
.\bin\superfastd.exe genesis validate-genesis --home $nodeHome
.\bin\superfastd.exe start --home $nodeHome
```

保持终端运行，Ctrl+C 优雅退出。后台托管使用 `--managed`，父进程在重定向的私有 stdin 写入 `shutdown` 或关闭该管道。不会自动启动旧网络或加载旧钱包。

| 接口 | 默认地址 | 用途 |
| --- | --- | --- |
| Ethereum HTTP JSON-RPC | `http://127.0.0.1:8545` | `eth`、`net`、`web3` 查询和 `eth_sendRawTransaction` |
| CometBFT RPC | `http://127.0.0.1:26657` | Cosmos 状态与交易 |
| gRPC | `127.0.0.1:9090` | 模块查询 |
| Cosmos REST | `http://127.0.0.1:1317` | 使用 `--api.enable` 显式开启 |
| P2P | `127.0.0.1:26656` | 默认回环；公网需 `--p2p.public` |

可通过 `--json-rpc.address`、`--rpc.laddr`、`--grpc.address`、`--p2p.laddr` 改为其他回环端口；用 `--json-rpc.enable=false` 关闭 Ethereum RPC。EVM Chain ID 在 init 时写入 `config/app.toml`，启动时同时核对 genesis 与数据库保存的链身份及创世内容。即使一起改动两个配置文件，也不能把已有数据库换成另一网络；创建新链需要新 home。

## Ethereum 客户端

客户端使用本节点的数字 Chain ID、符号 SFAST、18 位精度和上述 HTTP RPC。`wallets/` 已实现 Keplr Cosmos DIRECT、MetaMask/Rabby EIP-1193/EIP-6963 接口；协议签名与真实节点交易已验收，实际浏览器扩展交互尚待验收。

```powershell
$body = @{ jsonrpc='2.0'; id=1; method='eth_chainId'; params=@() } | ConvertTo-Json
Invoke-RestMethod 'http://127.0.0.1:8545' -Method Post -ContentType 'application/json' -Body $body
```

支持 legacy / EIP-1559 已签名原始交易、余额/nonce/代码/存储查询、gas 估算、合约调用、回执、事件日志和 HTTP 轮询过滤器。外部钱包自行签名，再提交 `eth_sendRawTransaction`。节点 RPC 使用空内存 keyring，`eth_accounts` 返回空数组；不提供 `eth_sign`、`eth_sendTransaction`、解锁、personal 或 debug。默认拒绝远端 Host/Origin，公网服务需要显式开关和精确白名单，见组网指南。

创建兼容 Ethereum 地址的 CLI 账户时指定 `--algo eth_secp256k1`，默认派生 coin type 为 60。普通 Cosmos secp256k1 地址算法不同，不能仅换前缀当作相同 Ethereum 钱包。当前不启用旧式 Cosmos EIP-712 扩展交易；Ethereum EIP-155/EIP-1559 原始交易不受此限制。

## 模块与当前边界

- 模块：auth、bank、staking、distribution、slashing、evidence、consensus、genutil、evm、feemarket、economy；启用标准 Ethereum precompiles。尚未接入 Cosmos 特有 staking/ERC20/IBC 合约预编译接口。
- 没有默认通胀 mint 或投票治理模块。`--fixed-economy` 启用受限发行和预算治理；不带此选项的 local/testnet 仍为无新增发行的测试配置。EVM 的 mint/burn 仅作内部余额记账，合约没有随意增发原生币的入口。
- 100 亿初始供应、八用途预算、发行衰减/滚动上限、原创世治理授权和时间锁已实现。正式治理成员和受益人没有配置，没有执行正式资金发放或旧链迁移。
- 已做 Windows 本机四验证者容错、两全节点同步及快照恢复。跨机/公网、生产 TPS、安全审计、浏览器扩展人工验收和干净 Windows 主机安装仍未完成。
- 已支持保留高度及经济/罚没状态的完整导出；自动链升级及导出后的生产迁移演练尚未完成。WebSocket、IBC、原生资产/ERC20 桥及桌面管理端接入仍未实现。
- 节点 EXE 可独立运行，Windows 便携面板通过 `--managed` 管理它。
