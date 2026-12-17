# super-fast-cosmos 开发约束

2026-11-08 接续：新增 economy `policy_version=1` 仅供新创世使用，支持精确初始发行量、八类预算和从未锁仓预算扣除的 `genesis_grants`；固定 policy_version=0 创世序列化与 100 亿规则不变。管理端 preview.16 的验证者签名包绑定完整公开创世计划和每个独立节点身份，收齐后才收集 gentx；外部签名只允许固定 MsgCreateValidator。收益地址交易使用 Cosmos distribution MsgSetWithdrawAddress。新主网格式仍不等于公网部署，不能自动迁移或操作已有网络。

本项目由用户于 2026-10-26 明确授权新建 Cosmos SDK 区块链；用户随后追加现在集成 Cosmos EVM、链名 superfast、原生 SFAST 为 18 位精度。必须原生运行于 Windows。

- 2026-11-07 用户确认实现完整高度治理：economy 的固定消息增加可配置期限、成员投票、执行及成员版本；默认投票 120000 块/等待 18000 块，既有金额/时间锁/原创世权限不变。旧网不能只升级一个验证者后启用，须全部协调升级再多签显式激活；不自动启动/升级现网。管理端另增加固定 Cosmos 钱包交易与新验证者注册，原生隔离 5 节点上已确认七类交易，不代表真实用户治理成功或公网验收。见 `docs/verification.md` 与相邻管理端 preview.11 交付记录。

- 本目录使用 Cosmos SDK + CometBFT。这是本项目对根目录 HotStuff-2 / EVM1 运行入口约束的明确例外，不改动相邻旧链和管理端。
- Go 固定 1.25.12。SDK、CometBFT 和传递依赖以 go.mod / go.sum 为准，禁止跟随 latest 自动升级。
- 用户已追加“标准公链”、沿用既定经济规则、完成后测试并对接 Keplr 和主流钱包。0.3.0-dev 增加多验证者、evidence、固定经济模块、REST 和钱包连接页；尚未正式上线。链 ID 接受 `superfast-local-<ID>`、`superfast-testnet-<ID>`、`superfast-<ID>`；ID 为 1 至 15 位正整数，不接受前导零。无 local/testnet 前缀时必须启用固定经济政策。app.toml、genesis 和数据库链身份必须一致，不能编辑配置切换已有网络。
- `1 SFAST = 10^18 asfast`，金额使用 SDK 精确整数/客户端 bigint。0.2 及更早账本不能用新模块版本原地启动；使用新目录或另行实现明确的升级。固定初始供应为 100 亿 SFAST，八用途预算、受限发行、原创世授权、M-of-N 与团队/创始人时间锁见 `docs/economy-policy.md`；不能用默认 mint/gov 替代。测试资产不构成正式发行或旧链迁移。
- 不读取旧钱包、私钥、助记词、凭据或旧节点数据。不自动初始化 Git 仓库。
- 本轮节点验收数据遵循根约束，放在相邻 `superfast-node/tmp/superfast-stage-cosmos-*` 全新目录；只用临时身份、独立链 ID 和回环监听。脚本禁止覆盖已有目录。
- Windows 验收必须运行 Windows EXE，不能用交叉编译、WSL、Linux 或 Docker 的结果代替。后台进程使用重定向私有 stdin 的 `--managed`，发送 `shutdown` 优雅退出；失败应明确报告。
- `tools/quality.ps1` 检查格式、模块校验、Go 测试、vet 和 Windows 构建；`tools/smoke-windows.ps1` 验证真实出块、签名交易、费用、质押和重启持久化。`tools/smoke-evm-windows.ps1` 使用固定 ethers/solc 依赖验证 EVM 交易、合约和持久化，要求 Node.js 24+。修改行为后更新 `docs/verification.md`。
- Cosmos EVM 固定 0.6.3，匹配 SDK 0.53.8 / CometBFT 0.38.23；geth 使用上游指定 Cosmos fork。保持 CGO=0，不导入依赖 CGO 的旧式 Cosmos EIP-712 ante；Ethereum 原始交易使用官方 EVM MonoDecorator。
- 默认回环监听；公网 P2P、Ethereum RPC、REST 必须分别显式开启，HTTP 需要精确 Host/Origin 白名单和有限资源预算。Comet RPC/gRPC 仍为本机入口，外部接入需受控网关。禁止节点 RPC 托管密钥、解锁、通用签名和未保护交易。浏览器注入钱包的 `eth_sendTransaction` 不等于节点开放该方法。
- `tools/smoke-public-windows.ps1` 验收四验证者、两全节点、状态同步、离线与双签罚没；`tools/smoke-wallets-windows.ps1` 验收固定经济与钱包协议真实链上交易。钱包协议适配器使用临时内存签名，不代表实际浏览器扩展弹窗验收。正式原创世治理的成功签名未执行；只能用不含原秘密的单元环境验证成功路径。
- 不自动公开部署、启动历史网络、生成替代原创世钱包或发布安装器。跨机公网运维、真实浏览器扩展验收、链升级机制、IBC/资产桥、安全审计及桌面接入仍待完成。具体结果按 `docs/verification.md` 的版本/哈希区分。
