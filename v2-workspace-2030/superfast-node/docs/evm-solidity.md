# superfast 链 Solidity / EVM 开发

2026-10-16。当前合约执行与部署仅支持基于 go-ethereum v1.17.8 的 EVM，固定使用 **Cancun** 规则。Go 工具链要求 1.25 或以上，本轮验证使用 1.25.12。

已验证 Solidity 构造函数、ABI 返回值、SSTORE/SLOAD、事件、revert、gas 耗尽回滚，以及同一 EVM 域内的 CREATE 和跨合约 CALL。2026-10-17 补充 OpenZeppelin ERC1155、UUPS/ERC1967 代理升级和 DELEGATECALL、CREATE2、Cancun 十个预编译地址、多池 DEX 与抵押借贷集成测试，具体边界和复现方式见 [新增测试说明](../vm/testdata/evm-integration/README.md)。DEX/借贷采用专用多合约工作负载，不代表已验证 Uniswap/Aave 原版或全部 Ethereum 合约；完整指令与执行规范测试集仍未穷尽。

本轮新增 154 项测试（含子测试）；干净导出的代码通过全量 1863 项测试、vm/runtime 两包 316 项 race 测试、两项各 20 秒的模糊测试与完整构建。[机器可读验证记录](evm-coverage-20261017.json) 保存测试树、工具链、产物和证据哈希及实际覆盖边界。

## 执行与账户模型

- Solidity creation bytecode（不是单独的 deployed/runtime bytecode）加 ABI 构造参数，封装为带版本与校验和的 `EVM1` 文件。当前运行时及部署/冻结路径拒绝 `OVM1`、`SVM1` 和未经封装的任意字节码。旧格式解码/汇编库仅供离线工具使用；旧合约不会自动转换或继续运行。
- 原生程序账户保存不可升级的初始创建代码及部署者公钥。另一个由该程序拥有的可写状态账户保存一个 EVM 域，包含多个 EVM 地址的代码、余额、nonce 与 storage。域内合约可互相调用，域之间不共享状态。
- 状态采用排序的规范 RLP 编码，固定分配，上限 1MiB；示例分配 128KiB。空间不足会整笔回滚，不截断数据。单域写入互相串行，不同域可利用原生账户并行。
- 原生 Ed25519 签名仍负责授权。`msg.sender` 为 `Keccak256("superfast.evm.caller.v1" || 原生公钥)` 的后 20 字节。`block.chainid` 从原生链 ID、程序地址和域地址确定，不是预先注册的 Ethereum chain ID。
- `block.number` 为实际区块高度，`block.timestamp` 来自提案中签名的时间；新版共识与预执行从已验证父分支提供最近 256 个区块哈希。它们不取本地机器执行时钟或把 view 当作块高。
- `PREVRANDAO`、`COINBASE` 当前为零，没有提供链上可验证随机信标。`GASPRICE` / `BASEFEE` 为零，实际手续费由原生交易系统按声明预算预收；不使用 Ethereum base fee 市场及 gas refund 结算。
- `--value-lamports` 将签名钱包的原生余额原子地移入域的准备金并执行 EVM value：1 lamport = 10^9 EVM wei，因此 1 SFAST = 10^18 wei。取款只能扣除该签名地址自己的 EVM 余额。准备金不能凭 EVM 记账增发，revert 不改变原生余额或域状态。

这是 Solidity 字节码执行与原生交易的接入。当前未提供 `eth_sendRawTransaction`、完整 `eth_*` JSON-RPC、Ethereum 交易编码或 MetaMask 直连；原生 RPC 不应被当作 Ethereum RPC 地址。`getEVMRealm` 查询已确认域与链上时间，`callEVM` 静态读取 ABI 返回值，`getEVMCode` 查询实际 runtime code，`getEVMTemplateRegistry` 返回固定模板注册表。事件以 `evm:` 日志片段携带 ABI 数据；普通成功交易的最终状态不一定包含 EVM 返回值或事件，客户端需在确认后读链上状态。返回数据目前沿用 1024 字节原生上限；单条日志有大小限制，大事件分片，超限失败回滚。

历史 OVM 的资产、稳定币、募资、市场、奖励、RWA 与质押池模板不再作为链上合约提供。其解码器和业务处理器保留离线库单元测试，这些通过不表示旧模板仍可部署或执行。原生内置 System、Stake、Token 与 TreasuryBudget 程序保持各自职责；EVM 域内的 CALL/CREATE 不会接入历史原生 syscall/CPI 桥。2026-10-17 已删除链上隐私池、隐私 Gas 和对应 RPC，EVM 调用使用签名账户支付公开 SFAST 手续费。

当前 Solidity 模板提供 Token/NFT、募资、稳定币、RWA share/NFT、应用奖励、整单市场，以及真实原生币 backing 的 Merkle 空投和 vesting。源码、完整 ABI、固定编译产物与功能边界见 [模板说明](../contracts/templates/README.md) 和 `contracts/templates/manifest.json`。旧四个 `*-template` CLI 已拒绝生成 OVM；旧 RPC 模板获取入口也返回停用错误，历史状态查询保留。

## 使用固定模板打包

以下命令仅列出模板或创建本地文件，不启动节点、不读取私钥。构造参数按 ABI 顺序提供；大整数可以写成十进制字符串或精确 JSON 整数，不经过 float64。owner、beneficiary 等必须是 `0x` 加 40 个十六进制字符的 EVM 地址，bytes32 必须是 `0x` 加 64 个十六进制字符。`-deployer` 是原生 raw base58 公钥。

```powershell
go run ./cmd/evm-template -list
go run ./cmd/evm-template -template factory -deployer <NATIVE_PUBLIC_KEY> -out factory.evmbin
go run ./cmd/evm-template -template token -deployer <NATIVE_PUBLIC_KEY> -constructor-json '["Example","EX",9,"1000000000000000","1000000000","0x1122334455667788990011223344556677889900"]' -out token.evmbin
```

owner 示例地址仅为格式演示，应替换成目标原生公钥按本页映射得到的地址。`-out` 是包含 creation code 与构造参数的 EVM1 文件，可以作为 realm 主合约部署；钱包默认使用 Factory 创建子合约，后者从注册表获取未封装的 creation bytecode 并附构造 ABI。空投/vesting 构造需真实 value；仅打包文件不等于托管资金、创建合约或发行成功。

原生空投的公开名单工具为 `go run ./cmd/airdrop-manifest`：绑定真实原生链 ID、program、state、expectedContract、campaign 与 expiry，输出精确预算、Merkle 根/证明和钱包扫码 JSON，首轮总额硬限 100 万 SFAST，不签名或发币。完整操作顺序、地址规范和参数见 [空投工具说明](../contracts/airdrop/README.md)；先确认 ready realm，再生成根并用 FactoryAt 保护预期地址，最终确认真实合约后才发布扫码载荷。

## 编译与打包（不启动节点）

普通 Solidity 项目可使用自己的编译流程，但必须指定 `evmVersion=cancun`。仓库示例编译器固定 `solc@0.8.37`，首次使用 npx 需要下载编译器。Go 离线测试直接使用已经生成的夹具，不在测试中运行编译器或连接 RPC。

```powershell
node tools/compile_solidity.mjs vm/testdata/Counter.sol counter.json
$compiled = Get-Content counter.json -Raw | ConvertFrom-Json
[IO.File]::WriteAllText((Join-Path (Get-Location) 'counter.bin'), $compiled.contracts.Counter.evm.bytecode.object)
```

`Counter(uint256)` 的参数是一个 32 字节 ABI 整数；下面的值为 42。`<DEPLOYER_PUBLIC_KEY>` 应替换为现有部署钱包公钥，不涉及导出私钥。

```powershell
go run ./cmd/evmpack -bytecode counter.bin -out counter.evmbin -deployer <DEPLOYER_PUBLIC_KEY> -constructor-args-hex 000000000000000000000000000000000000000000000000000000000000002a
```

脚本不包含 imports 下载器。多文件、库链接、Hardhat 或 Foundry 项目应由其正常构建工具完成链接，再将目标合约的 creation bytecode 交给 `evmpack`。

## 原生 CLI 调用示例

以下是客户端命令说明，不会因阅读或编译本页而启动节点。真实 stage 的运行与验收记录另见 `doc` 下当前报告；不能把示例当成已向旧链提交。使用现有钱包密钥文件；程序和状态是应用账户，不是新的创世钱包。部署权限还受节点既有部署策略限制。

```powershell
go run ./cmd/wallet deploy-contract -rpc <NATIVE_RPC> -payer-key <EXISTING_WALLET_FILE> -program-key <PROGRAM_ACCOUNT_FILE> -bytecode counter.evmbin
go run ./cmd/wallet create-contract-account -rpc <NATIVE_RPC> -payer-key <EXISTING_WALLET_FILE> -account-key <STATE_ACCOUNT_FILE> -program <PROGRAM> -space 131072
go run ./cmd/wallet evm-call -rpc <NATIVE_RPC> -payer-key <EXISTING_WALLET_FILE> -program <PROGRAM> -state <STATE> -operation create -simulate
go run ./cmd/wallet evm-call -rpc <NATIVE_RPC> -payer-key <EXISTING_WALLET_FILE> -program <PROGRAM> -state <STATE> -operation create
go run ./cmd/wallet evm-call -rpc <NATIVE_RPC> -payer-key <EXISTING_WALLET_FILE> -program <PROGRAM> -state <STATE> -operation call -data-hex 3fa4f245 -simulate
```

`3fa4f245` 为 `value()` selector。初始化前的模拟返回创建地址，但不落盘；提交后再模拟 getter 可读到构造值 42。`-operation call` 可用 `-to 0x...` 指定域内其他合约，不填时调用初始主合约。直接 native CREATE 仅允许程序指定的部署者；Factory realm 创建业务子合约使用其 ABI 方法。`-operation withdraw -value-lamports N` 将自己的域内余额取回签名钱包。所有操作均受声明 gas、原生手续费和状态账户权限检查。
