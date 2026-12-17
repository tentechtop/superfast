# 当前 Cosmos 链的验证者条件

适用：super-fast-cosmos / superfast，SDK 0.53.8，18 位 SFAST。本文件说明当前实际代码和新建开发链的参数，不是旧链政策或正式主网上线规则。

## 注册条件与活跃条件不同

| 项目 | 当前条件 |
| --- | --- |
| 账户与签名 | 使用自己的账户签署创建验证者交易，余额足以支付自质押与原生手续费；operator 地址与账户对应 |
| 共识身份 | 独立且未被其他验证者使用的 Ed25519 共识公钥；正常出块需要节点持有对应共识私钥 |
| 质押资产 | 原生 `asfast`，1 SFAST = 10^18 asfast；ERC20 SFTT 不参与质押或 gas |
| 初始自质押 | 正整数，且不低于创建时声明的 `min_self_delegation` |
| 声明的最低自质押 | 必须为正整数，单位 asfast；当前 CLI 默认值是 `1`（1 asfast），并非 1 SFAST |
| 共识权重 | `floor(验证者总委托 asfast / 10^18)`，总委托包括自质押和外部委托 |
| 活跃验证者 | 非 jailed、共识权重大于 0，并进入权重排名前 100；总委托不足 1 SFAST 时权重为 0，不能进入活跃集合 |
| 实际门槛 | 至少有正数权重只是必要条件；当有超过 100 个候选者时，还需要达到活跃集合排名 |
| 手续费 | 使用公开原生 SFAST，当前最低 gas price 为 10^9 asfast；与质押本金分开预留 |
| 佣金 | 创建时声明 rate、max_rate、max_change_rate，并满足 SDK 范围约束；链参数最低佣金目前为 0 |
| 解绑 | 当前默认 7 天，项目校验要求不少于 7 天；解绑期间不能立即花费本金 |
| 最低自质押维持 | 自己解除委托使自质押低于已声明的最低值，会被 jailed |

**测试脚本自质押的 100,000 SFAST 只是验收投入量，不是协议规定的最低准入金额。当前尚未制定和实现 superfast 正式网络的固定自质押门槛。**

总委托的有效权重是整数，因此 1.1 SFAST 与 1.9 SFAST 都对应 1 个权重单位；并列权重由 SDK 的地址次序处理。增加小数余额不一定立即提高共识权重。

## 在线与惩罚参数

当前 SDK slashing 默认参数：签名窗口 100 个区块、最低签名比例 50%、离线罚没比例 1%、离线 jailed 等待 600 秒。实现会在超过初始观察窗口后，根据滚动漏签计数判断；不能把它简化为“停机固定多少分钟就处罚”。恢复还需要满足自质押等条件并由验证者提交 unjail 交易。

这些值已从真实节点查询。0.3.0-dev 已执行四验证者故意离线：被测验证者从 100,000 SFAST 罚没 1,000 SFAST，进入 jailed；等待后签署 unjail 并恢复 bonded。为了缩短验收，隔离测试 genesis 的离线 jail 等待设为 60 秒（SDK 允许的最小值），正式默认仍为 600 秒。

已装配 `x/evidence`。测试仅使用本轮新建验证者的临时共识身份，构造同高度/轮次的冲突签名；Comet 拒绝伪造签名，接受真实 DuplicateVoteEvidence。SDK 随后对剩余 99,000 SFAST 罚没 5%（4,950），设置 jailed 和永久 tombstone。重交证据不会重复扣罚，unjail 被拒绝；整体重启仍保留罚没和 tombstone。绝不能在真实网络复制共识身份做此实验。

## 当前组网限制

默认回环监听，已支持 persistent peers、显式公网 P2P、发现、普通区块同步及带可信锚的状态同步。四验证者与两全节点的 Windows 回环验收完成；公网端点和跨机部署尚未安排。没有正式 CPU、内存、磁盘准入检查或生产负载下的硬件指标。

固定经济配置已实现，见 [经济规则](economy-policy.md)；治理成员与受益人仍未配置，未操作正式资金。组网、HTTP 接口和快照见 [节点指南](public-chain-guide.md)。上线前仍需明确网络身份、独立运维、公开节点服务、升级机制及审计。

## 查询实际运行节点

对本轮生成的 node1 目录执行；把端口改为该节点的实际 Comet RPC：

```powershell
.\bin\superfastd.exe query staking params --home $nodeHome --node tcp://127.0.0.1:26657 --output json
.\bin\superfastd.exe query staking validators --home $nodeHome --node tcp://127.0.0.1:26657 --output json
.\bin\superfastd.exe query slashing params --home $nodeHome --node tcp://127.0.0.1:26657 --output json
```

本轮 ERC20 验收报告同时保存这三类公开状态，可核对默认参数及已 bonded 的测试验证者。实际链以自身 genesis 和链上状态为准，不要把文档默认值强加给其他链。

实现入口：`app/config.go` 的权重换算与模块装配、`app/genesis.go` 的解绑设置。规则依据是固定版本 SDK 的 [创建验证者校验](https://github.com/cosmos/cosmos-sdk/blob/v0.53.8/x/staking/types/msg.go)、[活跃集合选择](https://github.com/cosmos/cosmos-sdk/blob/v0.53.8/x/staking/keeper/val_state_change.go)及 [离线计数与处罚](https://github.com/cosmos/cosmos-sdk/blob/v0.53.8/x/slashing/keeper/infractions.go)。
