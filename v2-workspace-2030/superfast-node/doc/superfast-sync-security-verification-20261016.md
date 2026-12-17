> 这是源工程的历史记录副本。其二进制、账本和测试结果不属于 superfast-node 本轮验收；本项目实际结果见 [新工程验证记录](../docs/verification.md)。

# superfast 新节点同步与对抗验证记录（2026-10-16）

本次已经测过新节点从创世开始同步，但**没有实测 100 万区块**。修复同步缺陷后的一个本机样本：从高度 0 同步至已冻结的 1,136 块，耗时 **90.8791994 秒**，平均 **12.5001101 块/秒**。将这个小样本作简单线性算术，100 万块约为 **22 小时 13 分钟**；这不是百万块验收成绩，也不是同步时间承诺。

本记录同时保留失败样本、同步验证边界与新增供应/不诚信节点测试数量。所有网络操作限于本轮隔离 stage：临时测试身份、新的 stage 链标识、独立目录和回环端口。没有恢复旧电脑链、手机节点或 FRP，没有向公网部署。

## 1. 实际同步样本

### 拓扑和计时

- 原始测试网络为本轮新建的四验证者 stage，源测试报告记录了 1,024 笔原生转账和 13 笔 ERC-20 交易。
- 同步计时时，保留一个具有完整历史的源进程，冻结目标高度；另起一个从高度 0 开始、没有验证者或共识权的新观察进程。不是把源账本直接复制给观察节点。
- 修复重测将本轮 stage 的源账本复制到另一个隔离目录，保留同一链、创世和临时源身份；原失败目录与原始账本不覆盖。记录中的 17 个原账本文件 SHA-256 清单复核未变。
- 传输为本机经过认证的 TCP 回环连接，数据库为实际 Pebble。没有跨主机、跨 NAT 或 WAN 延迟。
- 计时起点是启动观察节点前记录的 UTC 时间，包含进程启动及 RPC 轮询；结束点是追平目标时刻。

| 项目 | 结果 |
| --- | --- |
| 初始高度 | 0 |
| 冻结最终确认高度 | 1,136 |
| 冻结最终确认 slot | 1,140（slot 不等于区块数量） |
| 开始时间（UTC） | 2026-10-16 13:12:22.2902024 |
| 追平时间（UTC） | 2026-10-16 13:13:53.1694018 |
| 总耗时 | 90.8791994 秒 |
| 平均速度 | 12.5001101187 块/秒 |
| 百万块是否真实测量 | 否 |
| 百万块简单线性算术 | 79,999.2952 秒，约 22 小时 13 分钟 |

成功条件包含最终确认高度、hash 和目标状态根一致，抽样历史区块一致；不是仅看到 RPC 返回一个更大的高度。额外对比了 5 笔已最终确认交易，并核对 ERC-20 realm 的全部 131,072 字节数据和原生 backing 余额一致。源业务报告中的 ERC-20 总供应与账户余额守恒。

实际采样使用的修复后二进制 SHA-256：

```text
2F25DB094283B0E284B1ED93F4626A79D918463EF72DF987D0D45DE4EB8B3220
```

该摘要限定本次同步采样版本，不把其后的面板/钱包登录改动自动当成已经重新完成实网测速。完成后保留了 `sync-stopped.json` 停止时间记录及账本、日志；该历史记录不能代替当前进程和端口检查。

### 失败记录和修复

| 尝试 | 观测 | 原因与处理 |
| --- | --- | --- |
| 原始实现 | 等待 301.0745057 秒，仍为 0 / 1,136，超时 | H2 启动分支没有启动旧 `blockSyncLoop`，也没有独立的主动历史拉取。冻结源位于纪元边界，不能依赖随后广播来触发新观察节点追赶。 |
| 首次修复重测 | 观察节点仍为 0，主动中止并保留报告 | HTTP 身份看起来正确，但 P2P status 的 Borsh 编码漏掉 `Consensus.Protocol`。严格协议门禁拒绝空协议，没有为跑通测试而注入协议值或放松校验。 |
| 修正 status wire 后 | 1,136 / 1,136，90.8791994 秒 | 启用完整 H2 冷同步链路；对照状态、历史与 EVM 数据通过。 |

源代码修复增加独立 H2 同步 worker 和专用低优先级 `0x5303` 消息。status 只用于发现可能存在的历史；本机从自己的 head + 1 拉取原始区块 packet 与最终确认证明。每次只有一个在途请求，driver 的工作队列长度为 1；必须等验签、执行重放及持久化提交完成后，才返回 ACK 并继续。每轮至多 32 个请求；有进展即继续下一轮，无进展时才退避 1 秒。

同步过程不导入远端声称的状态快照或委员会：先用本地已认证委员会验证 BLS/祖先/leader/justify，再执行原生及 EVM 交易重放并比较根，通过后以 `SyncWrites` 落盘；跨纪元委员会从本地已提交状态派生。

### 百万块估计的适用边界

22 小时 13 分钟来自 `1,000,000 / (1136 / 90.8791994)`，只有单次、小规模、本机、冻结目标样本。账户和合约状态增长、区块负载、磁盘同步写、跨纪元验证、网络 RTT 和重传都会改变速度。

真实网络同步期间还在增长。只有同步速度持续高于网络新增区块速度，节点才会追平；不能把对冻结历史的线性时间直接当成在线网络追平时间。还需要真实 10 万/100 万块、增长状态、不同硬件及 WAN 下的重复试验，才能给出可靠范围和资源曲线。

## 2. 同步安全验证

实际冷源单元测试从临时 Pebble 账本重放 **160 个区块，跨 20 个纪元**，逐块比较历史 hash、state/receipt/transaction 根及最终内存状态。包含：

- 19 类错误响应：请求/响应高度、祖先、委员会、外链/创世/身份、leader、proof、头状态根、交易根、justify、空 body、超大范围等；并检查拒绝后的恢复和迟到响应。
- 间接最终确认证明与中继伪造锚点：中继提供的外层锚点不能作为新的本地可信历史持久化。
- status 只是提示，空协议或外来协议、链、身份、创世不匹配均不能让节点接受历史。
- status 二进制扩展的旧格式解码、未知魔术、未知版本、截断和尾部污染。旧格式可读取不代表 H2 同步会接受缺失协议。
- `FuzzHotStuff2SyncWireRejectsMalformedMessages` 先通过 **20 个固定语料**；随后以 2 个 worker 运行 60 秒随机 fuzz 窗口，最终记录 **156,343 个输入**、7 个新增覆盖兴趣样本（总计 27，包含原 20 个基线），PASS，总耗时 63.617 秒。未把先前短测输入重复加到这个数字中。

随机 fuzz 针对请求/响应结构解码、容器与身份长度约束、非零高度及规范编码往返稳定性。结构可读不等于认证有效，因此这 156,343 个输入不能写成同等数量的伪造签名或共识攻击；QC、委员会、祖先和执行根由 driver 的独立测试验证。

间接证明当前最多 **129 个 body、4 MiB**。超过上限的分支被拒绝，尚未实现其分页导入。单元测试使用模拟传输和真实执行/持久化，不代表已经覆盖公网带宽、连接洪泛和所有网络分区时序。

## 3. 不诚信节点与伪造输入

| 测试组 | 实际数量与验证内容 |
| --- | --- |
| 一个等权不诚信节点 | 24 个固定调度 × 8 轮，共 192 轮引擎最终确认。覆盖同 view 双签、诚实票乱序/重复、重启后的持久化投票水位和旧证明重放。 |
| 权益门限 | 三组权益 `[1,1,1,1]`、`[2,1,1,2]`、`[100,1,1,1]`，各自穷举 16 个签名者子集，共 48 组。严格按大于 2/3 权益判断，包含恰好 2/3，不能用节点个数多数替代权益。 |
| 两节点离线 | 四等权节点中穷举 6 个双离线组合；384 次重复 prepare 交付未能凑出法定票数，安全停止最终确认。 |
| 伪造投票/证明 | 32 个固定变异调度，384 次伪造 vote、512 次伪造 proof 未被验证器及状态转换入口接受。 |
| 有合法 leader 签名的恶意区块 | 4 个种子 × 18 类字段变异，72 个重签 packet 各交给 3 个 follower，共 216 次接收检查；均未准入、没有投票、candidate 或最终确认副作用。未知 parent 可以进入有界 defer，因此不是声称每次都直接返回 error。 |

18 类 native 变异覆盖账户/状态/交易/收据/奖励/证据根、奖励 QC、协议、链、纪元、委员会、前一 QC、过去/未来时间、高度、签名内 parent、外层 parent/hash。攻击包由当前 fixture leader 的真实临时密钥重新签名，不能仅靠“签名坏了”来通过拒绝测试。

192 轮测试使用真实 H2 引擎、BLS、锁和持久化状态，但 payload 是预先准入的 opaque metadata；它自身不验证 EVM 或原生执行根。这部分由独立 native driver 变异测试和实际 stage 补充。192 轮不能写成 192 次真实网络出块。

单个等权不诚信节点为 1/4 权益，处于本次故障假设内；两个离线节点安全停止也不等于可以容忍两个任意作恶节点。未宣称在达到或超过 1/3 不诚信权益时仍能同时保证安全和活性。

## 4. 供应、奖励与余额守恒压力

发行测试直接调用真实 `beginHotStuff2Issuance` / `finishHotStuff2Issuance`；独立 oracle 使用精确事件时间及 `big.Int`，没有复制生产日桶算法。最终日志记录：

| 检查 | 实际数量 |
| --- | ---: |
| 24 个固定种子的发行状态转换 | 49,152 |
| 16 类非法时钟/高度/纪元/链/政策/发行账户输入未被接受 | 6,144 |
| 超过授权池 1 lamport 未被接受 | 2,124 |
| burn 事件 | 2,904 |
| 同一时间继续转换 | 9,020 |
| 验证者奖励、委托和佣金结算 | 8,192 |
| 同纪元重复结算 | 8,192 |
| 实际签名交易模拟 | 16,384：8,192 成功、8,192 按预期失败 |
| 上述交易中的自转账 | 4,096 |
| 上述交易中的两指令整笔本金回滚 | 2,048 |

覆盖年度最后一毫秒、年度边界、年度第一毫秒、十年停机跳跃、销毁后不能重开额外 gross mint 额度、接近 uint64 上限及总量溢出、发行账户重置/重复/篡改、零及部分合格奖励、0%/100% 佣金、最大 vote credits 和极小金额舍入。观察到的实际 gross mint 均满足滚动 365 天 4.9% 上限；重复结算没有再发奖励，交易只扣实际手续费且失败本金回滚。

这些计数有包含关系，例如自转账属于 16,384 笔交易，burn 属于发行序列；不能相加后宣称都是独立网络交易。聚合超过 uint64 的合成账户集用于检验执行器加总不回绕，不代表合法创世可以突破原生供应容量。

发行序列输入视为共识已经验证的时间；奖励压力测试预置 credits 和授权 pool，主要验证分账守恒与重放，不能声称这 8,192 次都独立验过链上投票证明。参数与发行语义见 [代币政策](superfast-token-policy-20261016.md)。

## 5. 证据与复现范围

以下原始证据保留在本机被忽略的 `tmp`，不作为公开仓库里的密钥或节点数据分发；文档和测试源码可单独审核。

| 证据 | 本机路径 |
| --- | --- |
| 原始超时 | `tmp/superfast-stage-sync-20261016-205113-dab195/sync-report.json` |
| wire 协议缺失中止 | `tmp/superfast-stage-sync-fixed-20261016-210625-124f33/sync-report-aborted.json` |
| 成功测量与状态对照 | `tmp/superfast-stage-sync-fixed-20261016-211149-0a63ac/sync-report.json` |
| 账本保留/二进制摘要/汇总 | 同目录 `sync-retest-summary.json` |
| 停止记录 | 同目录 `sync-stopped.json` |
| 引擎对抗 | `tmp/hotstuff2-adversarial-stress-20261016.log` |
| native 重签变异 | `tmp/hotstuff2-native-mutation-stress-20261016.log` |
| 冷同步与 status wire 回归 | `tmp/hotstuff2-sync-status-wire-regression.log` |
| 固定 wire fuzz 基线 | `tmp/hotstuff2-sync-fuzz-baseline-20261016.log` |
| 60 秒随机 wire fuzz | `tmp/adversarial-validation-20261016/h2-sync-fuzz.log` |
| 最终供给压力计数 | `tmp/adversarial-validation-20261016/supply-stress-final.log` |

离线复现命令，不会恢复旧节点：

```powershell
$env:GOTOOLCHAIN='go1.25.12'
$env:CGO_ENABLED='0'
go test ./consensus -run '^TestHotStuff2AdversarialStress' -count=1 -timeout 4m
go test ./internal/posnode -run '^TestHotStuff2NativeAdversarialSignedMutationStress$' -count=1 -timeout 4m
go test ./consensus ./runtime -run '^(TestHotStuff2IssuanceStressFixedSeeds|TestHotStuff2SupplyStressDelegationPayouts|TestSupplyStressSignedTransfersAtomicRollback)$' -count=1 -timeout 4m -v
go test ./internal/posnode -run '^(TestHotStuff2ColdSourceSyncAcrossTwentyEpochs|TestHotStuff2SyncWireBounds|TestPOSBinaryStatusResponseRoundTrip|TestPOSBinaryStatusConsensusProtocolExtension)$' -count=1 -timeout 4m
go test ./internal/posnode -run '^FuzzHotStuff2SyncWireRejectsMalformedMessages$' -count=1 -timeout 2m
go test ./internal/posnode -run '^$' -fuzz '^FuzzHotStuff2SyncWireRejectsMalformedMessages$' -fuzztime 60s -parallel 2 -timeout 3m
```

真实网络脚本入口为 `tools/stage_sync.ps1` 和 `tools/stagenet/sync.go`。重新运行仍需独立 stage 目录、端口和临时身份，并且只操作目标测试进程；不能把历史结果当成机器当前在线状态。本记录不把尚未完成的全包回归、数小时以上持续 fuzz、百万块、WAN 或增长状态压测填成通过。
