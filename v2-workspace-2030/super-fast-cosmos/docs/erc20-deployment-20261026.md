# ERC20 实际部署记录：2026-10-26

已在 Windows 原生 superfast 开发链上部署并验证 OpenZeppelin ERC20。合约源文件为 [SuperfastTestToken.sol](../contracts/SuperfastTestToken.sol)，完整运行证据为 [windows-erc20-verification-20261026.json](windows-erc20-verification-20261026.json)。

| 项目 | 实际值 |
| --- | --- |
| 链 | `superfast-local-1793024857586` |
| EVM Chain ID | `1793024857586` |
| 名称 / 符号 | Superfast Test Token / SFTT |
| 精度 / 固定供应 | 18 位 / 1,000,000 SFTT |
| 合约地址 | `0xD2F3C0fDC66DF2c65920BFF04F92E75B72de935a` |
| 部署区块 | 10 |
| 部署交易 | `0x189c90bd513434f00177b00f8bc658f8a953ecc0e0c06e6a122f986c8b5cc9ad` |
| 合约库 / 编译器 | OpenZeppelin Contracts 5.4.0 / solc 0.8.30，Prague target |
| 部署代码 Keccak256 | `0xc6b150fb7600f37c88d38a3898b7555735fa733023947b5fd7d8c787a5dae77e` |

这是独立测试 ERC20，原生币仍是 18 位 SFAST；手续费和验证者质押使用 SFAST，SFTT 不替代原生币。合约在构造时一次性分配供应，不开放 owner、代理升级、外部 mint 或其他管理入口。

## 实测结果

`tools/smoke-evm-windows.ps1 -SkipBuild` 返回 PASS，退出码 0。使用真实 `bin/superfastd.exe`、ethers 6.15.0 和新隔离账户：

- 部署后 `eth_getCode` 与 solc 生成的运行时代码逐字节一致；name、symbol、decimals、totalSupply、初始余额及 mint Transfer 事件正确。
- 直接转账 `123.456789012345678901` SFTT，18 位小数全部精确保留；发送者原生 SFAST 扣款等于回执中的 gas 使用量乘 gas 价格。
- 独立 spender 在没有授权时发出的实际 transferFrom 交易 status=0，ERC20 余额及 allowance 保持不变。
- approve 授权 `50.25` SFTT；spender 自行签名 transferFrom `20.125` SFTT，剩余额度 `30.125`；Transfer/Approval 事件正确。
- 撤销授权后 allowance=0；超额授权支出、撤销后的支出、代币余额不足、向零地址转账均在调用校验中被拒绝。
- 收款方最终余额 `143.581789012345678901` SFTT；初始持有人最终余额 `999856.418210987654321099` SFTT；总供应始终为 1,000,000 SFTT。
- 节点正常停止并重启至高度 17，合约代码、余额、总供应、授权、历史回执和日志均保持。
- 原有 EVM 交易、签名/重放拒绝、out-of-gas、Cosmos/EVM 共享余额和 nonce、持久化 genesis 绑定、启动失败清理均在同一轮回归通过。
- 所有测试节点已停止，四个端口全部释放。没有部署到公网，也没有修改节点 Go 代码或验证者经济规则。

本轮节点 EXE SHA256：`49065C88DAAD02F747CAFF56BBCDDADB9B4E84BA8FB7A72952908729A3095931`，与前一轮通过质量检查的构建相同。

源验收目录：`../../superfast-node/tmp/superfast-stage-cosmos-evm-1793024857586-ae88ff/`。该目录保留 genesis、账本、日志、`SuperfastTestToken.json` ABI/字节码构建产物和公开结果；测试 Ethereum 钱包只存在于验收进程内存，结束后不保留私钥。地址只对这条测试链有效。

## 重跑

```powershell
Set-Location 'F:\workSpace2030\superfast\super-fast-cosmos'
.\tools\smoke-evm-windows.ps1 -SkipBuild
```

每次运行创建新链、新临时账户和新合约地址。npm 依赖由 package-lock.json 固定；运行节点本身不依赖 Node.js。

实现基于 [OpenZeppelin ERC20](https://docs.openzeppelin.com/contracts/5.x/erc20)，许可证见 `licenses/OPENZEPPELIN-CONTRACTS-MIT.txt`。当前验证者条件另见 [validator-conditions.md](validator-conditions.md)；本轮报告同时包含从运行链查询到的 staking/slashing 参数及 bonded 验证者状态。
