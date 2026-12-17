> 这是源工程的历史记录副本。其二进制、账本和测试结果不属于 superfast-node 本轮验收；本项目实际结果见 [新工程验证记录](../docs/verification.md)。

# superfast 本地四进程 stage 验收（2026-10-16）

本次在新建隔离网络中运行了四个真实节点进程，通过安全 TCP 回环连接、Pebble 账本和同步落盘完成共识、合约、转账、经济账户及故障恢复验收。正常运行的五分钟观察窗口内，1410 个最终确认区块均在观察指标的 1 秒目标以内；冷启动和故障恢复存在超过 1 秒的记录，不能据此宣称全生命周期、广域网或手机环境均达到 1 秒。

本报告将 A（五分钟及故障验收）和 B（RPC 展示修正后的独立复测）分别绑定各自二进制与链身份。此前开发 baseline 使用不同二进制，不并入本报告统计。协议和经济规则分别见 [HotStuff-2 升级说明](hotstuff2-upgrade.md)、[发行、用途预算、质押与空投政策](superfast-token-policy-20261016.md)；Solidity 模板接口见 [模板说明](../contracts/templates/README.md)。

## 环境与 A stage 产物身份

| 项目 | 本次实际配置 |
| --- | --- |
| CPU | Intel Core i9-13900HX，24 核、32 个逻辑处理器 |
| 内存 | 66,912,120 KiB，约 63.81 GiB |
| 系统 | Windows 11 Home，版本 10.0.22621 |
| 构建 | Go 1.25.12，CGO_ENABLED=0；本次性能二进制未启用 race |
| 拓扑 | 同一电脑四个独立验证进程，全连接安全 TCP；全部 P2P/RPC 绑定 127.0.0.1 |
| 端口 | RPC 36551–36554；P2P TCP 36651–36654 |
| 数据库 | 各节点独立 Pebble 账本，WAL 与 SyncWrites/fsync；非内存账本 |
| 共识 | hotstuff2_v1，四个等额权益验证者，证书要求严格超过总权益 2/3 |
| Stage 根目录 | `F:\workSpace2029\sol\superfast-core\tmp\superfast-stage-20261016-193831-a96e1e` |
| Chain ID | `superfast-stage-20261016-113834-b0e581b4` |
| 网络身份 | `GAgZ3NBMC7RRWXwvXyASXBohR3rLvAbXGpreAo9JYgTY` |
| 创世哈希 | `2SjKZL7pzseQS7585C1y41aNVtMQZqH7Tpg3bERw9S9k` |

[manifest.json](../tmp/superfast-stage-20261016-193831-a96e1e/manifest.json) 记录节点二进制 `bin/superfast-node.exe` 的 SHA-256：

```text
4611A6E148A25F55F4FFD8A4EB0B187B3112CB558A752C947B0C760224A4574C
```

这是一条使用独立链 ID、节点身份、端口和数据目录的新网络，没有覆盖旧账本，没有恢复手机节点、旧电脑链或 FRP。原创世 raw 公钥仍为 `9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP`；测试不读取该钱包的私钥。

## 五分钟正常运行窗口

原始报告：[monitor-20261016-113905.json](../tmp/superfast-stage-20261016-193831-a96e1e/monitor-20261016-113905.json)。观察器于北京时间 **19:39:05.115** 开始，实际运行 **300.0104022 秒**，记录最终高度 **62–1471**，共 **1410 块、1058 笔交易**；1058 笔由本次 34 笔合约流程和 1024 笔转账组成。

| 指标 | 结果 |
| --- | ---: |
| p50 | 252 ms |
| p95 | 329 ms |
| p99 | 519 ms |
| 最大值 | 598 ms |
| 超过 1000 ms | 0 / 1410 |
| 四节点规范历史 | 观察范围内区块哈希、高度、状态根一致 |

指标由 [monitor.go](../tools/stagenet/monitor.go) 计算：观察器通过四个 RPC 读取到同一规范区块的本机时刻，减去区块头的 `block_time_unix_milli`；包含 RPC 和约 50 ms 轮询开销。报告没有逐块保存原始时间戳，不能反推或补造首块构建时刻。该值也不是客户端签名、提交至交易入块的端到端交易延迟。

区块按协议事件推进，未插入固定一秒等待。五分钟窗口只说明本机、四验证者、此次负载下的实测结果，不代表跨运营商 WAN、手机、长时间运行、大委员会或饱和负载验收。

### 冷启动记录必须单列

[load-status.json](../tmp/superfast-stage-20261016-193831-a96e1e/load-status.json) 保存各节点驱动从启动以来的内部延迟计数。启动器串行拉起进程时，先启动的节点等待后续节点可用，出现以下慢样本：

| 节点 | 当时累计样本 | 超过目标次数 | 内部最大延迟 |
| --- | ---: | ---: | ---: |
| node1 | 856 | 1 | 6606 ms |
| node2 | 856 | 1 | 3852 ms |
| node3 | 856 | 0 | 846 ms |
| node4 | 856 | 0 | 823 ms |

这些是不同起点和定义的内部指标，不能与五分钟观察器样本混为一组，也不能删除它们后宣称所有启动与恢复过程都在一秒内完成。

## 真实合约和原生转账

[contracts-report.json](../tmp/superfast-stage-20261016-193831-a96e1e/contracts-report.json) 的 `complete=true`：**34 笔真实原生签名交易、10 个 Factory 子合约部署**，全部在四节点最终确认。合约流程耗时 **16.9387572 秒**，使用 EVM1 Factory 和新建 128 KiB realm。

| 范围 | 实际通过的功能 |
| --- | --- |
| Token / NFT | Token 转账与供应查询；NFT 铸造、转移及持有人查询 |
| 募资 | 捐赠模式真实原生 value 入域并支付给固定受益地址 |
| 稳定币 | 声明准备金、授权发行、转账；声明准备金不是外部法币储备证明 |
| RWA 份额 / NFT | 临时测试身份白名单、铸造及获批准地址间转移 |
| 奖励 | 授权 grant、用户 claim、余额查询 |
| Market | Token 授权托管、整单买入、Token 交付与原生 value 卖家收款原子完成 |
| 原生空投 | 活动、链、合约、接收人绑定的单叶 Merkle 领取；领取位图及总额；真实 backing 提回原生钱包，余额变化严格等于提现额减手续费 |
| 原生 Vesting 示例 | 已成熟的 1 秒测试计划释放；这项示例不替代创世团队的 365 天等待及 1095 天线性锁仓测试 |

实际入口：

```text
program: AdfE9P4ypDzCdTc7BHyyvo9ZRA63fLNJmRjWfanschiC
realm:   4bdohXk9qNhJGBeDdjprjAbatWf4aASR4X1Zfi51iTrP
factory: 0xabAE62F22EDa7F69192B92F3D0165E544D9b429A
airdrop: 0x9a30C9b5a10E821EDD775f1f3F1036952837b3Cb
```

[验收驱动](../tools/stagenet/contracts.go) 从已确认的 `Factory.deploymentAt` 读取实际子合约地址，核验创建人、类型与 initcode 哈希，并在四节点对 runtime bytecode 的非 immutable 部分逐字节匹配固定编译产物。空投的预期地址只用于 `deployTemplateAt` 失败即回滚的域保护，成功地址仍经真实登记和代码查询确认。各笔交易还核对已签 wire、所在规范块、状态根、回执根和交易根。

[transfers-report.json](../tmp/superfast-stage-20261016-193831-a96e1e/transfers-report.json) 另记录 **1024 笔原生转账全部四节点最终确认**，总工具耗时 **176.1068885 秒**。该时间包含顺序 RPC 提交与 1024×4 次最终回执检查；不能把它换算成峰值 TPS，亦未测出链的吞吐饱和点。

### 钱包 SDK 后续真实领取

同一条 A stage 在正常五分钟性能窗口结束后，又通过钱包 SDK 完成独立的新活动。证据为 [wallet-airdrop-sdk-report.json](../tmp/superfast-stage-20261016-193831-a96e1e/wallet-airdrop-sdk-report.json)，`complete=true`；[公开领取资料](../tmp/superfast-stage-20261016-193831-a96e1e/wallet-airdrop-public-claim.json) 与 [领取二维码 PNG](../tmp/superfast-stage-20261016-193831-a96e1e/wallet-airdrop-public-claim.png) 不含 seed。

北京时间 **19:48:33–19:48:37** 的 SDK 流程包含 bootstrap、initialize、campaign、领取并提现四笔真实交易。四节点均确认领取完成、bitmap 已置位、累计领取 `1,000,000,000,000,000 wei`，且接收人的域余额为零；领取与原生提现使用同一原生交易，净原生余额增加 **994,874 lamports = 1,000,000 − 5,126 手续费**，重复领取被拒绝。这些四笔交易单独记录，不增加前述 1058 笔监控窗口交易数。

SDK 活动的 program 为 `7Tye1LoybyVX2ZQGzBh83eJBFX8nRQsxDq5SPNo3UAzN`、realm 为 `3ocEf8sWo9fyjdQKJpSsqskS2v9EXJKftfa9s4pFoJZd`，完整活动域见 SDK 报告。子合约地址必须和 program/realm/chain 一起使用，不能只凭 20 字节地址跨 realm 判断同一资产。本轮证明 SDK 和真实 RPC 的领取、提现路径；没有安装 Android APK 或进行手机摄像头实测。

## 创世用途与发行账户核验

[economics-audit.json](../tmp/superfast-stage-20261016-193831-a96e1e/economics-audit.json) 在四节点读取真实链上账户，确认八个用途账户的 owner、名义分配、余额、数据哈希及政策一致；治理尚未配置，预算 nonce 为零。社区、开发者、团队、创始人、流动性与官方空投储备均未拨款。具体分配与释放条件以 [经济政策](superfast-token-policy-20261016.md) 为准。

- 初始供应仍为 **100 亿 SFAST**，创始人份额包含在团队额度内。
- 八个临时用户各获 **100 万 SFAST**，合计 **800 万 SFAST**，记入 Operations 已使用预算；合约示例使用这些临时测试资金。
- 官方首轮 **100 万 SFAST** 空投储备仍未支出，不能把示例活动视为该储备已经分发。
- 四个初始验证者及账户缓冲合计从 Network 预算使用 **440,000,000 lamports**。
- 原创世钱包获 **10 SFAST** 冷启动手续费，加账户预付租金后余额为 **10,000,890,880 lamports**；从 Operations 内部计账，不增加创世总额。

发行审计在 A stage 停机前最后重跑并冻结。最新 JSON 各节点记录包含 `issuance_height`、`genesis_unix_milli`、`last_unix_milli`、`actual_gross_minted_lamports` 与 `elapsed_time_upper_bound_lamports`；实际 gross mint 均不超过所采链时间对应的上界。顺序读取期间链继续推进，因此不声称发行时钟账户取自同一高度；精确高度和金额以该最终 JSON 为准，不复制此前已被覆盖的中途采样。

这是创世首年数分钟的账户抽查。滚动 365 天、跨年、销毁、重启和容量边界依靠对应生产规则与离线回归验证，不能把数分钟实测表述成已经运行满一年。

## 停节点与持久化恢复

最终 [faults-report.json](../tmp/superfast-stage-20261016-193831-a96e1e/faults-report.json) 的 `complete=true`，执行时间为北京时间 **19:44:55.912–19:45:15.429**。首版 `faults-report-pre-disconnect-baseline.json` 在断开前取了基线，已保留作历史记录，排除出下面的单节点故障结论。

| 操作 | 最终报告结果 |
| --- | --- |
| 停 node4 后才取基线，剩三个等额验证者 | 最终高度 1641 → 1645，用时 3.8616749 秒，仍能推进 |
| 再停 node3，剩两个验证者 | 排空 3 秒后，以高度 1646 为基线，再观察 4 秒仍为 1646，哈希不变 |
| 启动 node3 与 node4，复用各自原账本 | 两次 Start 命令完成后 1.6314385 秒，四节点共同确认高度 1647、slot 1653，规范块与状态根一致 |
| 持久化抽查 | 转账批次首笔、中间笔和末笔三条样本在四节点仍能查到同一已最终确认区块 |

恢复共同区块哈希为 `FWyXLA2chSAJKV3UEGbQrmGP5uaoNSrkjzF1i4WqeqNq`，状态根为 `HSzAZYxBSbLe4AAUYUB8ASh9XL5DenYh3Y1BX3YN1EhB`。停两台时等待在途状态排空，再验证缺少严格超过 2/3 权益时不继续最终确认；没有把停机和恢复区间混入正常窗口的延迟分位数。

故障测试只覆盖这些短时断开和恢复动作。三节点推进的总耗时不是每个区块的延迟分布；恢复测量也没有覆盖此前控制器检查和启动命令全部耗时。

## 复用方法与数据保留

以下为复用命令，文档生成本身没有运行这些命令。现有报告可直接读取；新的验收应创建新的根目录并记录自己的 manifest/hash，不覆盖旧数据或混用统计。

```powershell
Set-Location 'F:\workSpace2029\sol\superfast-core'
$stageRoot = 'F:\workSpace2029\sol\superfast-core\tmp\superfast-stage-20261016-193831-a96e1e'
Get-Content -LiteralPath (Join-Path $stageRoot 'manifest.json')
.\tools\stage_hotstuff2.ps1 -Action Status -Root $stageRoot
```

新建和执行隔离验收：

```powershell
$env:GOTOOLCHAIN = 'go1.25.12'
$env:CGO_ENABLED = '0'
.\tools\test_offline_upgrade.ps1 -SkipLatencyProfile
$activePackages = @(go list -e ./... | Where-Object { $_ -notmatch '/tmp(?:/|$)' })
go vet @activePackages

$stageRoot = Join-Path (Get-Location) ('tmp\superfast-stage-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,6))
.\tools\stage_hotstuff2.ps1 -Action Prepare -Root $stageRoot
.\tools\stage_hotstuff2.ps1 -Action Start -Root $stageRoot
$stageTool = Join-Path (Get-Location) 'tmp\hotstuff2-offline-build\stagenet.exe'

# 终端 A：观察正常运行窗口。
& $stageTool -mode monitor -root $stageRoot -duration 300s
# 终端 B：在同一观察窗口内执行真实交易负载。
& $stageTool -mode contracts -root $stageRoot
& $stageTool -mode transfers -root $stageRoot -count 1024
.\tools\stage_economics_audit.ps1 -Root $stageRoot

# 正常性能窗口结束后，单独执行会停启该 stage 节点的故障测试。
.\tools\stage_faults.ps1 -Root $stageRoot
.\tools\stage_hotstuff2.ps1 -Action Status -Root $stageRoot

# 测试结束：只停止该 root 记录且身份匹配的 stage 进程，保留账本。
.\tools\stage_hotstuff2.ps1 -Action Stop -Root $stageRoot
```

每个终端需设置相同的 `$stageRoot` 和 `$stageTool`。启动器核对二进制哈希、回环绑定、端口、配置及账本目录；停止器核对 PID 当前对应的二进制与配置，避免误停复用 PID。**本报告 A stage 的四个进程已于北京时间 19:49 收尾停止**，停止时核验进程身份；旧节点和手机未操作。账本与公共报告保留。

本轮离线升级回归、全部活动包编译和 `go vet` 已通过，证据分别保留在 [final-offline-regression.log](../tmp/hotstuff2-offline-build/final-offline-regression.log) 与 [final-vet.log](../tmp/hotstuff2-offline-build/final-vet.log)。离线验收的范围与历史记录见 [离线验证说明](hotstuff2-offline-verification-20261016.md)。性能阶段没有同时运行编译和重测试。

保留 stage 的 `bin/`、`data/`、`logs/`、公共 JSON 报告和 manifest 供追溯。目录还包含临时节点和测试用户的秘密材料，`private-plan.json`、`keys/`、带 seed 的配置不得提交或作为公共报告发布。公开报告不包含 seed、私钥或原创世钱包秘密。本文未安装钱包 APK、未把 stage 公开到公网，也不表示正式治理或官方空投已启用。

## A stage 验收后的 RPC 展示修正

上述固定 SHA 二进制验收后，源码补充 `getValidatorSet` 的只读字段：ValidatorInfo 的 `unlock_epoch` / `unlock_unix`，以及 DelegationInfo 的 `unlock_unix`。它们直接展示已共识的自质押与各委托解锁期限，防止钱包仅看短纪元就误报可以赎回；链上提现原本已经同时检查纪元和七天时间。该补丁没有修改共识、创世、余额或解绑规则。

新增 schema/mapping 回归验证自质押与不同委托的期限独立、SUT1 恢复后映射、legacy 零时钟、本金溢出检查及读取不改变状态。实际命令 `go test ./rpc ./internal/posnode -run '^TestStakeUnlock' -count=1` 已通过。补丁属于 A stage 二进制之后的源码变化，使用以下新 B stage 复测，没有覆盖 A 的账本或合并性能样本。

## B stage：最终 RPC 字段补丁后的独立复测

B 使用同一硬件与四进程回环拓扑，重新生成临时身份、Chain ID 和独立账本。公开身份见 [B manifest.json](../tmp/superfast-stage-20261016-195006-585928/manifest.json)：

```text
root:     F:\workSpace2029\sol\superfast-core\tmp\superfast-stage-20261016-195006-585928
chain_id: superfast-stage-20261016-115010-afd9a52e
SHA-256:  46BD6B8A0531FF3AD9E54C52580B0796008AB6908326B9C8FFDA63641F7D2C58
```

[B monitor-20261016-115420.json](../tmp/superfast-stage-20261016-195006-585928/monitor-20261016-115420.json) 记录北京时间 **19:54:20.339** 开始的 **90.023203 秒**窗口：

| 指标 | B 结果 |
| --- | ---: |
| 最终确认块 | 476 |
| 交易 | 102：34 笔合约驱动 + 64 笔转账 + 4 笔钱包 SDK |
| p50 / p95 / p99 | 223 / 279 / 437 ms |
| 最大值 | 620 ms |
| 超过 1000 ms | 0 / 476 |
| 四节点规范历史 | 一致 |

完整 [B 合约报告](../tmp/superfast-stage-20261016-195006-585928/contracts-report.json) 再次通过 34 笔交易、10 个子合约部署及四节点代码与最终回执核验，工具耗时 15.8514521 秒。[B 转账报告](../tmp/superfast-stage-20261016-195006-585928/transfers-report.json) 的 64 笔均在四节点最终确认，工具总耗时 9.4948274 秒，包含提交与轮询，不作为峰值 TPS。

[B 钱包 SDK 报告](../tmp/superfast-stage-20261016-195006-585928/wallet-airdrop-sdk-report.json) 的四笔真实交易全部成功：领取 1,000,000 lamports，手续费 5,126，接收人原生净增 994,874，域余额为零，bitmap 已置位且重复领取被拒绝。B 的领取资料与二维码保留在该根目录，活动与 A 的 program/realm 分开。

### 纪元已成熟时仍遵守七天解绑

[wallet-unbond-sdk-report.json](../tmp/superfast-stage-20261016-195006-585928/wallet-unbond-sdk-report.json) 使用临时 user7 的 **10,000,000 lamports（0.01 SFAST）**，完成 delegate 与 undelegate 两笔真实签名交易并最终确认，各收费 5,000 lamports。解绑交易位于 slot 1008，已签名区块时间为 `1792151852051 ms`。

四节点均返回 `unlockingLamports=10000000`、`unlockEpoch=126`、`unlockUnix=1792756653`；读取时 `currentEpoch=126`，短纪元条件已经满足，UTC 解锁时间仍为 **2026-10-23 11:57:33**。钱包 SDK 据最终确认链时间明确拒绝提前提现，四个端点的 `withdrawalSimulations=0`、`withdrawalBroadcasts=0`。这验证新增 RPC 时间字段与真实钱包的冷却展示、提交前拦截。拒绝发生在钱包提交前，链上双重门槛另有离线回归覆盖；实际七天后的提款尚未验收。

[B 最终经济审计](../tmp/superfast-stage-20261016-195006-585928/economics-audit.json) 在停机前冻结：八个用途账户在四节点一致、治理尚未配置、官方空投储备未支出，实际累计新增发行不超过对应已签名链时间的上界。顺序采样高度和精确金额以 JSON 各节点记录为准。

**B 的四个节点已于北京时间 19:57:58–19:58:01 核验身份后全部停止**，独立账本和产物保留。A、B 均已结束；旧链、手机和 FRP 未操作。

## 公开空投名单与最终离线检查

[cmd/airdrop-manifest](../cmd/airdrop-manifest/main.go) 是离线公开名单工具，读取透明钱包公钥与精确 lamports 额度，输出固定 Solidity 空投和真实钱包均能验证的根、逐人 proof 与扫码 JSON。完整格式、域绑定及上线步骤见 [空投名单说明](../contracts/airdrop/README.md)。它不联网、签名或拨款；正式名单尚未发布，官方储备仍锁在用途账户中。

在 core 根目录可复用以下命令，所有占位符须来自已确认的目标活动；输出必须是尚不存在的新文件：

```powershell
go run ./cmd/airdrop-manifest -input public-owners.json -out campaign-manifest.json -chain-id '<NATIVE_CHAIN_ID>' -program '<NATIVE_PROGRAM>' -state '<REALM_STATE>' -expected-contract '0x<40_HEX_DIGITS>' -campaign '0x<64_HEX_DIGITS>' -expiry '<UNIX_SECONDS>'
go test ./contracts/airdrop ./cmd/airdrop-manifest -count=1
go vet ./contracts/airdrop ./cmd/airdrop-manifest
node tools/export_wallet_airdrop_vectors.mjs campaign-manifest.json
```

名单按原始顺序确定 index，额度总和最多首轮 1,000,000 SFAST；输出供钱包逐项核对真实链、program/realm、合约、campaign、expiry 与本人额度。实际入资仍须先经 TreasuryBudget 多签批准，再用已有原生资金注入 EVM backing，生成 manifest 不增加供应或取得拨款权限。

[跨语言回归](../contracts/airdrop/manifest_test.go) 对照真实钱包函数生成的单叶与三叶公开向量；[实际 Solidity EVM 回归](../contracts/airdrop/manifest_evm_test.go) 对三叶树的奇数节点提升、每条证明领取、篡改与重放拒绝、原生提现和总额守恒逐项验证。它们属于离线 EVM 执行，和 A/B 实网 SDK 的单叶活动分别记录。钱包最终 [459/459 测试日志](../../superfast-wallet/tmp/wallet-review-20261016/npm-final-scan.log) 显示零失败、零跳过，TypeScript 检查退出码为零；core 最终 **64 个活动包**的 `go vet` 退出码为零，[final-vet.log](../tmp/hotstuff2-offline-build/final-vet.log) 为空，表示无诊断。相关检查不与上述性能采样同时执行。

## 提交前回归与检出复现

2026-10-16 提交前，全部 **64 个活动 Go 包**的功能回归通过，命令为 `go test <活动包列表> -count=1 -skip '^TestHotStuff2NativeLatencyProfileOffline$' -timeout 10m`；活动包排除忽略目录 `tmp/`。仅将离线延迟 profile 与并行功能测试分开，延迟验收仍使用上面的 A/B 独立 stage 数据，没有用并行编译期间的计时替代性能结果。日志为 `tmp/commit-validation-20261016/go-test-final.log`。

扩大回归发现并修复了三处旧测试夹具：Mobile 隐私合约调用改用真实 EVM1 的写入/返回及 REVERT；RPC 隐私调用使用真实部署、状态域、创世祖先和付费失败回执；注册/质押 RPC 夹具改用临时持久账本及完整链身份。没有放开 OVM 执行或删去失败收费、状态回滚、扫描与历史回执断言。

另外从 Git 暂存区导出独立源码副本，验证全部活动 Go 包可编译、钱包原始四阶段签名 wire 可实际执行、钱包 459 项测试与 TypeScript 检查通过。检出复现发现 Windows `core.autocrlf` 会改变固定 Solidity 清单的原始 SHA-256，现以 `.gitattributes` 将编译产物及相关夹具固定为 LF；清单内容、字节码与既有审核哈希没有更改。副本验证日志保留在 `tmp/commit-validation-20261016/snapshot-2/`。Android 本地构建验证另见钱包 README；未安装或发布。

## 独立 ERC-20 实际部署（20:44–20:46）

按用户“ERC20 合约部署看看”的要求，新建了第三条隔离 stage，仅部署 Factory 与一个 Solidity Token，不复用 A/B 或旧链。使用临时测试身份与预分配测试资金，原始创世公钥保持不变。RPC 为 `127.0.0.1:36751–36754`，安全 TCP P2P 为 `127.0.0.1:36851–36854`，四节点各有独立账本。

| 定位与参数 | 实际值 |
| --- | --- |
| Chain ID | `superfast-stage-20261016-124148-7892af0e` |
| 原生 program | `GBCqXX1dfzYyNAPQzqoZCP4axsqeRcdVDm33DWnWpy5f` |
| Realm state | `BsNdiTT2Rm2ZcGnAZ1rtq7KS4QH8QGiJYXmZjiUVysJ8` |
| Factory | `0x37359e12c677919Bc041aEb93022B7aa797541C4` |
| ERC-20 合约 | `0xBA3bafb11187A4C4C59ce2Cd4d604158c46dea8D` |
| 名称 / 符号 / 精度 | `superfast Stage Token` / `SFT` / `18` |
| 初始供应 / cap | 均为 1,000,000 SFT，原始整数 `1000000000000000000000000` |
| Token owner | `0x2482a643C59B4DD8707BE6B917DDFAAb3760907B`，临时 user1 原生公钥的 EVM 映射 |

完整 [ERC-20 报告](../tmp/superfast-stage-erc20-20261016-204145-5b1b10/erc20-report.json) 的 `complete=true`。UTC `12:44:53` 开始，驱动耗时 **9.1574973 秒**，共 **13 笔真实签名交易**：部署 EVM1 Factory 程序、分配 128 KiB realm、初始化 Factory、创建 Token，以及 9 笔 ERC-20 操作。这个耗时包含模拟、查询与轮询，不是单块最终确认延迟或 TPS 测量。总手续费 **95,322 lamports（0.000095322 SFAST）**，由临时测试账户支付。

| 实际执行与四节点最终状态核验 | 结果 |
| --- | --- |
| transfer 125.5 SFT | owner 减少、recipient 增加 125.5 |
| approve 50 / spender transferFrom 20 | recipient 再增 20，授权从 50 减为 30 |
| 零额 transfer、self transfer 10 | 正常执行，余额及总供应守恒 |
| approve 0 / 零额 transferFrom | 撤销后额度为零；零额授权转账正常执行 |
| burn 10 / owner mint 10 | 供应先减 10 再恢复至 cap；burn 后可重新 mint，不代表永久累计发行封顶 |
| 最终余额 | owner **999,854.5**，recipient **145.5**，spender **0** SFT |
| 最终 allowance / totalSupply | **0** / **1,000,000 SFT** |

6 类负例使用同样的原生签名交易编码，在四节点各执行一次 `simulateTransaction`：超余额、未授权 transferFrom、非 owner mint、超 cap mint、超授权额度 transferFrom、撤销后 transferFrom。**24 次均要求真实指令执行失败、明确的 `EVM: execution reverted` 和非零执行消耗**，任意 RPC/网络错误不会算作通过；四节点 realm 完整字节的 SHA-256 在模拟前后相同。负例没有广播，不计入 13 笔落链交易。

9 个成功操作先在四节点模拟，再提交完全相同的签名交易；标准方法的 ABI bool 返回值为 true，Transfer/Approval 的地址、topics 和 amount 逐项核验。**这里的事件证据是模拟日志**；当前 finalized 交易 RPC 不提供历史事件字段，因此不把模拟日志称为已读取的链上历史事件。实际执行通过随后四节点的 finalized 状态读取确认，10 份状态快照中三方余额之和始终等于当时 totalSupply。

独立复核重新访问四个 RPC，核对 **52 份回执（13×4）**、原始签名 wire、同一规范块内恰一次包含记录、区块哈希/高度与状态根/回执根/交易根。Factory 登记的 creator、kind 和完整 initcode hash 与部署请求相同；四节点的实际 Token runtime 均为 **2436 字节**、SHA-256 `37e5670bd3ec462337a5e0ce1b5171e83c4254d724b215c1df2aad77f0d6731f`，非 immutable 字节逐一匹配固定模板，immutable cap/decimals 另通过 getter 核验。

产物身份保存在 [erc20-evidence.json](../tmp/superfast-stage-erc20-20261016-204145-5b1b10/erc20-evidence.json)。节点基于 core `5f338d0e8218678d227bca7faf06da47045233f5`，二进制 SHA-256 为 `E07757AE8E4654DA6EA2369EAEA28CB0987D0999BCFE3AB0DACF07F144909D81`；新增验收驱动的 SHA-256 为 `292FA4D3227E748309848383B2F0DDB3AEEC0F812CE1B10284CC269F8F29BB96`。原始报告 SHA-256 为 `FCA7D2FF71335F7A660C200D7BC9E3FCBAEB6F0D938BABB6E27F3B95A0922A09`。

可复用入口为 `go run ./tools/stagenet -mode erc20 -root '<已准备并启动的独立stage目录>'`，每次创建新的 program/realm 并将该目录的最新验收写入 `erc20-report.json`。仅使用公开原生地址作为报告身份，测试密钥始终位于忽略的临时目录中。执行前 `go test ./contracts/templates ./vm ./runtime -count=1 -timeout 5m` 通过，新增驱动编译及 `go vet ./tools/stagenet` 通过，日志位于 `tmp/erc20-deployment-20261016/`。

**四个节点已于北京时间 20:46:04 核验 PID/二进制/配置后停止，相关端口已关闭，账本与报告保留**。本轮没有恢复旧链、手机或 FRP，没有公网部署。SFT 是该隔离 realm 的应用测试代币，不是原生 SFAST 增发；执行使用当前本链 Ed25519 签名及原生 RPC，尚不提供 Ethereum 交易或 MetaMask 直接部署接口。合约定位必须同时包含 Chain ID、program、realm 和 20 字节合约地址。
