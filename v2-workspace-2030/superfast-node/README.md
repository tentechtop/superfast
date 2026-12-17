# superfast-node

2026-10-26 当前稳定候选 preview.18：用户接受当前性能并停止追赶 TPS 门槛，先日志/故障恢复收尾，再推进主流钱包。当前核心完整质量 48 包/1871 项通过，四节点原生/混合账本证明、九项故障、合约/钱包回归及 Windows/Linux 包分别验收；没有八节点、WAN、生产长稳或当前版实际安装结论。普通 MetaMask 仍需审计、npm 发布及允许列表。原 preview.13 稳定性进程和数据保留。见 [验证记录](docs/verification.md)、[本轮交付](../superfast-admin/docs/delivery-preview18-stability-20261026.md)。下文旧日期为历史版本。

2026-10-25 钱包阶段对应管理端 preview.14：新增严格只读 `getNativeWalletState` / `estimateNativeTransfer`，复用核心费用和租金检查，不改变签名准入、账户、共识、经济或链身份。最终完整质量门禁 47 包/1803 项通过；原生钱包和开发 Snap 的真实新链转账、分页与重开证据见 [钱包 RPC](docs/native-wallet-rpc.md)、[验证记录](docs/verification.md) 及 [管理端交付](../superfast-admin/docs/delivery-preview14-wallet-20261025.md)。既有未提交重构保留，下面 preview.13 段落属于该版本历史范围。

2026-10-25 当前交付对应管理端 0.2.0-preview.13：完整质量门禁 46 包/1790 功能项、Windows/Linux 新链、手机 Termux 全节点、旧预览账本升级及收益领取复验通过。新增归属钱包签名的固定领取指令，保留全部质押本金与租金；委员会应协调升级后使用，未改变 preview.12 的链身份或发行规则。详见 [领取规则](docs/validator-reward-withdrawal.md)、[当前验证](docs/verification.md)、[交付矩阵](../superfast-admin/docs/delivery-preview13-20261025.md)。下述隐私删除引起的新链边界仍保留原历史范围，不能用于覆盖真实旧链。

superfast 链的独立 Go 重构工程。原生币 SFAST，合约执行为 EVM1 / Solidity，节点入口仅允许 HotStuff-2。

2026-10-17 起，本项目的链上能力范围为公开 SFAST 转账与公开付费的 EVM 执行。隐私交易、隐私池、隐私 Gas、相关 RPC、证明参数与节点仓库中的证明桥接已删除；交易必须由账户签名并支付手续费。这会改变创世状态及绑定网络身份的内置程序策略，新版本只用于新的隔离链，不覆盖既有账本。钱包项目另行开发，本轮未修改。

来源为 `../solana_golang` 的 `043751821d446bfc53d76a9d8aaf04a57ddfb092`。原项目未被修改，新工程不依赖原项目目录或 Go replace。完整来源与文件 SHA-256 见 [source-provenance.json](docs/source-provenance.json)。

**交付边界：这是持续进行组件替换的重构，不是全部代码从零重写，也不声称已经消除全部缺点。** 生命周期、持久交易池、严格配置、RPC 边界、认证执行回执和日志治理已有独立实现。最新一轮把共识状态移入独立应用，通过类型化端口接入设施；节点仅发布只读委员会视图，账本和 peerstore 改用窄存储接口，旧节点共识运行路径与非 EVM 解释器/CPI 桥接已删除。历史追赶、重放交接和出站重试独立有界，当前账户表使用差分写入。底层共识、密码学、原生交易、账本和经济算法仍有保留实现，具体变化可通过 AST 和删除哈希清单追溯。

## 先看问题与效果

- [缺点、影响、修复和剩余工作](docs/refactor-audit.md)
- [代码规模和函数变更证据](docs/audit-current.json)，[原工程基线](docs/audit-baseline.json)
- [本轮验证记录](docs/verification.md)
- [8 核 / 16 GB 目标、局部基准与资源口径](docs/performance-8c16g.md)
- [当前账户差分写入与历史快照边界](docs/account-persistence.md)
- [日志等级、保存位置、大小和时间](docs/logging.md)
- [正式命令及运行模式](cmd/README.md)
- [独立 React 管理面板](../superfast-admin/README.md)
- [既有经济政策](doc/superfast-token-policy-20261016.md)

## 当前工程

| 目录 | 职责 |
| --- | --- |
| `cmd/superfast-node` | 新节点入口；提供不启动服务的 `-check-config` |
| `internal/posnode` | 节点装配、交易准入、共识设施适配器、网络与 RPC 接线 |
| `internal/consensusapp` / `internal/committeeview` | 独立 HotStuff-2 应用状态所有者 / 单份当前委员会的只读发布 |
| `consensus` / `blockchain` | 共识规则、奖励发行 / 原子账本、最终确认与历史查询 |
| `runtime` / `programs` / `vm` | 原生事务、内置程序、EVM 执行及历史格式离线工具 |
| `rpc` / `rpc/client` | 原生 RPC 服务 / 有界、带请求 ID 校验的客户端 |
| `internal/strictjson` | 有界配置、重复字段、未知字段和深度检查 |
| `database` / `p2p` | 持久化、WAL/fsync / 安全 TCP、QUIC、发现和中继 |
| `structure` / `codec` | 原生公开交易格式、账户签名与序列化 |
| `contracts` | 固定 Solidity 模板、ABI、字节码哈希与空投证明工具 |
| `internal/txpool` / `internal/lifecycle` / `utils` | 独立持久交易池 / 任务与资源所有权 / 日志治理 |
| `internal/chainsync` / `internal/replayqueue` / `internal/outbound` | 有界历史追赶调度 / 共识所有者重放交接 / 有界出站重试 |
| `cmd/wallet` | 节点仓库中的原生签名交易 CLI |
| `tools/stagenet` / `tools/stage_*.ps1` | 只针对新隔离网络的验收工具 |

旧 `legacy_` 节点运行文件及其投票、同步、恢复入口已经删除；内部构造器同样强制 HotStuff-2。历史状态/字节包与协议 codec 保留离线向量，不再挂接旧执行 handler。早期 [123 文件清单](docs/cleanup-20261017.json)、最新 [节点清理](docs/node-architecture-cleanup-20261017.json)、[测试迁移](docs/node-test-cleanup-20261017.json)及 [解释器/CPI 清理](docs/architecture-cleanup-20261017.json)分别记录实际删除范围。

本项目不包含 HTML 页面或内嵌网页字符串。原钱包绑定的本地 HTML 已删除，保留受限 PNG 和签名协议；临时配对令牌不打印到控制台。管理页面使用相邻的独立 React 项目 `superfast-admin`，前端构建产物不进入节点工程。`architecture` 回归禁止重新加入页面文件或内嵌页面标签。

## 检查和构建

工具链固定为 Go 1.25.12，依赖继续使用已有锁定版本。

```powershell
Set-Location 'F:\workSpace2029\sol\superfast-node'
.\tools\quality.ps1
go build -trimpath -o tmp/build/superfast-node.exe ./cmd/superfast-node
# 配置检查可能读取配置声明的本地节点 keystore 来核验所有权；不签名、不启动服务。
tmp/build/superfast-node.exe -config '<新隔离节点配置>' -check-config
```

质量门禁包括格式、依赖完整性、AST 规模约束、go vet、全部活动包功能回归及新入口构建。离线延迟 profile 从并行功能测试中单独排除；真实延迟使用隔离 stage 报告。Linux CI 配置增加了变更边界的 race 检查，本地是否实际运行见验证记录。

`tmp/go.mod` 把临时 Go 源码隔离出主模块，防止旧测试工具污染 `go test ./...`。`data/`、`tmp/`、日志、身份与密钥不进入版本控制。

## 8 核 / 16 GB 目标

目标是单节点在 8 核 / 16 GB 条件下控制共识、同步、执行与存储成本。默认并行交易执行数量跟随 `GOMAXPROCS`；运行指标提供实际调度槽数、Go 软内存预算、堆、运行时内存与 Windows Working Set。`GOMEMLIMIT` 是 Go 运行时软限制，不能作为进程 RSS 或整机内存上限。

当前局部基准来自 i9-13900HX / 32 逻辑线程主机，显式使用 `GOMAXPROCS=8`。这不等价于正式 8 核硬件：四个进程各 8 个调度槽也不等于整个四节点网络共用 8 核。正式硬件、持续负载与资源峰值的验收状态见[性能记录](docs/performance-8c16g.md)，以本轮新报告填写，不能沿用上一轮延迟数值。

当前表差分减少未变账户的重复写入；每个区块的完整历史状态快照仍保留，历史存储写放大与增长尚未完成重构。最新四项架构替换、P02 的剩余原实现和其他未完成条目继续列在[审查清单](docs/refactor-audit.md)。

## 新的本地四节点验收

```powershell
.\tools\stage_hotstuff2.ps1 -Action Prepare -BaseRpcPort 37151 -BaseP2PPort 37251
# 使用 Prepare 返回的新目录，不复用原项目账本。
$stageRoot = '<本项目 tmp/superfast-stage-* 新目录>'
.\tools\stage_hotstuff2.ps1 -Action Start -Root $stageRoot
.\tools\stage_hotstuff2.ps1 -Action Status -Root $stageRoot
tmp/hotstuff2-offline-build/stagenet.exe -mode transfers -root $stageRoot -count 64
tmp/hotstuff2-offline-build/stagenet.exe -mode contracts -root $stageRoot
tmp/hotstuff2-offline-build/stagenet.exe -mode monitor -root $stageRoot -duration 60s
.\tools\stage_economics_audit.ps1 -Root $stageRoot
.\tools\stage_faults.ps1 -Root $stageRoot
python tools/verify_stage_receipts.py $stageRoot
.\tools\stage_hotstuff2.ps1 -Action Stop -Root $stageRoot
```

每次 Prepare 都产生新链 ID、新临时身份和新目录。原始创世公钥保持 `9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP`；只使用其公钥，不读取用户创世钱包秘密。原生精度仍为 1 SFAST = 10^9 lamports。

## 配置变化

新入口必须显式提供 `consensus_protocol: hotstuff2_v1`、`chain_id` 和正的 `genesis_start_unix_millis`。未知正式字段、重复 JSON key、超过 1 MiB 或嵌套过深的配置会被拒绝。

自定义元数据放在 `extensions`，使用 RawMessage 保留整数和内容；它不会授予节点身份或管理权限。例如 `{"extensions":{"deployment_note":"local stage"}}`。旧配置的自由附加字段需要显式迁入该对象，不能直接覆盖或就地重用原链配置。

RPC 仍为本链原生 Ed25519 交易和钱包地址，不代表提供 Ethereum 交易、完整 Ethereum JSON-RPC 或 MetaMask 直接部署接口。历史文档的通过记录仅属于原版本；新工程实际范围以本轮验证记录为准。

## 2026-10-17：核心独立检出与现有重构收尾

现有共识应用、委员会只读视图、存储能力接口与旧执行入口清理已完成整合，此前缺失 API 和过时引用的完整构建阻塞已消除。验证来自独立 Git 导出副本，不依赖工作区未提交文件：`go build ./...`、完整质量入口均通过；51 个包，1709 个含子测试的功能用例通过。16 个相关包实际运行 race，通过 666 个含子测试的用例。离线延迟测试在编译和重测试结束后单独运行，8 调度槽、32 块，启用一秒阈值检查并通过。

详情与 API 修复对应关系见 [独立检出验证](core-refactor-complete-20261017.json)。本节不沿用历史 stage 的性能结论；更宽金额、生产密码学发布、历史增量快照及验证缓存等独立设计继续按审查清单记录。
