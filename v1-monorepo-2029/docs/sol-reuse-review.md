# sol 数据库与 P2P 迁移清单

## 2026-10-15 现成节点主线补查

用户再次指定 `F:\workSpace2029\sol\solana_golang`。本次沿启动与交易调用链作只读源码检查；没有启动旧链、修改参考目录、读取部署凭据或运行测试。HEAD 仍为 `308eab7ea00e3cd96281760677c44673a80f449e`，工作目录有大量未提交修改，当前文件原字节绑定另存 [复用检查记录](progress/evidence/sol-node-reuse-2026-10-15/review.json)。下文 2026-10-11 记录保持历史含义。

结论：参考项目已有实际连接的节点工程主线，Superfast 应充分复用其工程模块和接口流程；不能继续把存储、网络、RPC 和质押全部视为只能从零编写。源码存在及调用链连通不证明本次实际运行或完整安全验收。

| 已核对的源码路径 | 本次实际观察 | 迁移处理 |
| --- | --- | --- |
| `cmd/posnode/main.go` → `internal/posnode/main.go` 的 `Run`、`newPosNode`、`start`、`startLedgerWorkers` | 配置 → 执行器/节点密钥 → 账本恢复 → P2P/RPC → 同步、交易池维护、活性及 slot worker 已接线 | 复用生命周期、取消/关闭及运行编排结构；以 Superfast 规则重接业务组件，不覆盖当前入口或已有候选 |
| `database/kv.go`、`factory.go`、`pebble/engine.go` | KV、batch、snapshot、iterator 与 Pebble 引擎已实现；database 内部模块引用只指向其两个引擎子包 | 优先抽取窄 KV/Pebble 适配层。`Sync:false` 默认仍存在，须闭合同步耐久契约，不能直接继承 ACK 语义 |
| `p2p/`、`internal/posnode/sync.go`、`mempool.go` | 已有网络、同步及交易池工程代码；静态扫描 p2p 还引用 codec、database、schema、utils | 复用传输、背压、发现和调度；剥离旧 schema/身份及业务消息，接本链 Borsh、网络隔离和共识消息 |
| `rpc/handlers.go`、`internal/posnode/rpc_backend.go` | 查询/模拟/已签交易提交/回执方法已注册；提交路径有 txID、已提交去重、资源检查、preflight、入池与广播 | 复用服务分层与流程，适配本链完整签名封装、永久序列、模拟及真实最终性。注册/质押旧便利 RPC 当前明确要求本地签名后走 sendTransaction，不能只凭函数名判定开放远程签名 |
| `programs/stake/program.go` | 验证者注册、自有质押、委托、撤销委托、到期本金提现、退出及佣金指令已实现 | 复用状态分桶与业务流程，按本链高度、有效质押、治理归属、追责和无固定验证者上限规则适配 |
| `consensus/rewards.go` | 自有与委托奖励分账；`distributeStakePayout` 经 `creditStakeReward` 实际计入接收账户 | 当前观察为结算时直接入账。尚不能称为 Superfast 已具备“用户点击领取质押奖励”的独立交易，领取语义仍按集中规则落实 |
| `mobile/nodemobile/bridge.go` | 同一节点控制器的 NewApp/Start/Stop/Running/Close 移动桥已存在 | 作为 Android 节点宿主生命周期参考，实际绑定、平台与资源验证另做 |

必须明确的协议差异：旧 `consensus/slot.go`、`epoch.go` 使用 slot/epoch；`blockchain/ledger.go` 有深度最终性及分叉处理路径；集合上限 4096、QC voters 上限 2048、单验证者委托条目上限 256 均不可直接变成本链票权上限。旧账户是 32 字节 Ed25519 公钥与 64 字节签名，本链已选 20 字节控制地址/secp256k1 恢复与代际封装。旧 `runtime/goovm.go`、`vm/runtime.go` 为自定义 OVM，不等同于 EVM/Solidity。旧 ledger 直接耦合共识、shielded、业务程序及 VM，不能作为独立通用数据库整包导入。

下一复用边界：从独立 KV/Pebble 和纯传输宿主开始，随后按阶段接运行编排、交易池及查询/提交接口；保留已完成的本链账户 codec/计算/签名封装/日志候选。旧共识、隐私交易、创世权益、部署配置和真实密钥不导入。完整冻结、安全、原生及适用专业前置保持，尚未实施源码迁移或启动生产资金路径。

---

日期：2026-10-11。用户要求参考源码，但不能带入缺点。当前为静态初查与后续验收清单，尚未复制数据库/P2P 代码或运行参考链；不代表完整审计。

参考范围 `F:\workSpace2029\sol\solana_golang`，当前 Git HEAD `308eab7ea00e3cd96281760677c44673a80f449e`，与旧 P2P 基线检查时不同。实际复用以文件 SHA256 为准，不能只看 HEAD。旧链、网络配置、创世权益、凭据和部署授权不进入 Superfast。

## 初查结论

| 证据 | 可参考内容 | Superfast 必须处理 |
| --- | --- | --- |
| `database/kv.go`、`factory.go` | KV 引擎/批次/快照分层，已同时支持 Pebble 与 LevelDB | 首版保留一个已验证的引擎与窄接口；不自动继承迁移兼容层、业务表和缓存。 |
| `database/pebble/engine.go` 的 `pebbleNoSync`、Set/Delete/Batch.Commit | 读值复制、批次与嵌入式部署方式 | 适配器默认 Sync=false，且可 DisableWAL；共识锁/防双签/账本提交不能沿用此默认。明确 WAL、同步安全提交与先落盘后签名顺序。是否参考系统上层另有刷盘保障仍须追踪，不据适配器片段宣称 sol 整条链一定丢数据。 |
| `database/leveldb/engine.go` 的 WriteOptions | 对比引擎实现与异常处理 | 同样默认 Sync=false；如果复用必须定义持久化等级，不能把普通写成功当作安全提交证明。 |
| `p2p/message.go` | 有界 Borsh 消息与请求/响应类型 | 去掉旧业务/网络身份，冻结 Superfast 线格式、对象重组预算；大小限制不转化为验证者数量上限。 |
| `p2p/relay.go:newRelayMessage` | 路由外壳、来源签名与 TTL | Payload 当前来自业务消息 MarshalBinary，来源签名本身不加密；不能宣称中继看不到内容。迁移时建立端到端会话/密文并验证中继可见范围。 |
| Host/Transport/SecureSession | TCP/QUIC、身份与会话分层 | 审查身份 transcript、网络/创世隔离、重放/溢出、重连密钥更新和有界背压；禁用降级及 0-RTT。 |
| `p2p/pos_protocol.go` 等旧业务衔接 | 查询/同步的职责划分 | 不迁移 slot、旧共识、委员会限制、隐私交易、旧票权或按后续深度确认规则；接入完整 HotStuff-2 规范。 |

## 本次读取文件摘要

| 文件 | SHA256 |
| --- | --- |
| database/pebble/engine.go | `A5D22C3F42628100219E3CB6B1E1FCC27E79873D24AFDD81A148A39287410222` |
| database/leveldb/engine.go | `0D2D61CCFD2C5F5E42280672F3AEA3B02F4CBBB01BCDACF7A61FF1DCBE5D436D` |
| p2p/message.go | `6F5CB4D4465D3FD5817A20B33D6152E35C27A12AAB9C067ED97C7E07EDBEA7F2` |
| p2p/relay.go | `2606976B3B944DB4A173DAF82A36EA1BD5DCEE0B365D5AEEEAF62AB0168AA51D` |

## 移植前后门槛

每个拟复用模块记录依赖、许可证、文件摘要、保留/修改/舍弃内容，以及对应测试。移植时重新核查许可证并保留必要声明。当前没有导入 sol 代码，不能伪造已完成依赖清理或审查。

存储先验证单进程独占、原子批次、同步持久化、重开、崩溃、磁盘不足/损坏、关闭时并发、快照认证与裁剪边界。P2P 先验证身份/网络隔离、错误签名、重放、有界队列、慢对端、大同步流量、重组与中继；跨运营商 NAT 和手机挂起分别测试。

缺点通过失败复现、修复与回归证据关闭，未审查项保持待验收；不通过“代码已经跑过”推断成熟度。详见 [P2P 基线](p2p-baseline.md) 和 [嵌入式存储 ADR](architecture-decisions/0001-local-embedded-storage.md)。
