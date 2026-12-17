# 第三方来源

应用装配、模块顺序和 CLI 接入参考 Cosmos SDK v0.53.8 的 `simapp/app_config.go`、`simapp/app_di.go`、`simapp/simd/cmd/root_di.go`、`simapp/simd/cmd/commands.go` 及 `server/start.go`，以本工程实际模块和 Windows 生命周期重新组合。

- 来源：https://github.com/cosmos/cosmos-sdk/tree/v0.53.8
- Cosmos SDK 版权所有：Cosmos SDK Contributors。
- 许可证：Apache License 2.0，见 `licenses/COSMOS-SDK-APACHE-2.0.txt`。
- 本工程没有复制 SimApp 测试模块、默认通胀政策或旧工作区节点实现。

其余依赖及其精确版本见 `go.mod` 和 `go.sum`；各自许可证以依赖源码为准。正式制作对外分发包前还需汇总二进制依赖的完整许可证清单。

## Cosmos EVM 集成（0.2.0-dev）

- Cosmos EVM v0.6.3：[官方源码](https://github.com/cosmos/evm/tree/v0.6.3)。EVM/feemarket 模块、MonoDecorator、RPC 与签名类型直接作为模块依赖使用；模块装配、排序、Ethereum keyring 和原生签名 gas 计费参考该版本 evmd/ante 实现。许可证副本见 `licenses/COSMOS-EVM-APACHE-2.0.txt`。
- Ethereum 引擎按照该版本上游要求，替换为 [cosmos/go-ethereum v1.16.2-cosmos-1](https://github.com/cosmos/go-ethereum/tree/v1.16.2-cosmos-1)，库许可证见 `licenses/GO-ETHEREUM-LGPL-3.0.txt`。未修改模块缓存或引入本地源码 fork。
- Windows 生命周期、RPC 方法/Host/Origin 边界、Comet 订阅关闭适配和 superfast 的 18 位原生配置在本工程实现。上游 CGO 依赖的旧式 Cosmos EIP-712 ante 未启用。
- 仅验收工具使用 ethers 6.15.0 与 solc 0.8.30；版本和完整性校验由 `tools/evm-client/package-lock.json` 固定，运行节点不需要这些 npm 包。

## ERC20 验收合约

`contracts/SuperfastTestToken.sol` 继承 [OpenZeppelin Contracts v5.4.0 ERC20](https://github.com/OpenZeppelin/openzeppelin-contracts/tree/v5.4.0/contracts/token/ERC20)。依赖通过 npm 精确版本和锁文件安装；许可证为 MIT，副本见 `licenses/OPENZEPPELIN-CONTRACTS-MIT.txt`。该合约只用于独立开发链测试，不代表原生 SFAST 发行或已完成 Cosmos/ERC20 资产桥。

## 0.3.0-dev 组网、经济和钱包

- `cosmossdk.io/x/evidence v0.2.0` 属于 Cosmos SDK，按其 Apache-2.0 许可使用；CometBFT 验证证据与状态同步，SDK 执行 slashing。没有自行实现替代共识算法。
- `x/economy`、协议定义与对应创世/测试代码在本工程维护，实现用户确认的经济政策。`tx.pb.go` 由 protoc 31.1 与锁定 gogoproto v1.7.2 的 gocosmos 插件生成。
- `wallets/package-lock.json` 固定 CosmJS、cosmjs-types、ethers 和 Vite 依赖。钱包连接页与节点独立构建；页面没有复制钱包扩展实现。其第三方许可证以锁定 npm 包内的 LICENSE 为准，对外分发前与 Go 依赖一起汇总完整许可清单。
