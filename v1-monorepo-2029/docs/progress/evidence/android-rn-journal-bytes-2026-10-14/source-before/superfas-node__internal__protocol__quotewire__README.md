# 未认证报价声明字节候选

版本 `0.1.0`，draft，2026-10-12，M0.04 / F6。`wire.go` 只提供完整 unsigned 报价声明的有界 Borsh 字节和声明 ID，便于集中冻结、独立字节向量及后续认证设计。此组件版本不是节点或钱包软件发行版本。

依据是根 AGENTS、[集中市场规则第 5–6 节](../../../../docs/protocol-freeze/supercore-market-rules.md)、[市场目录](../../../../docs/protocol-freeze/market-rules.inventory.json)、[统一编码原语](../../../../docs/protocol-freeze/encoding-primitives.md) 和既有 `contextwire` / `keyidentity` 网络载体。本包仅新增隔离候选，不修改旧注册 artifact，不接节点运行入口、P2P 收发、HTTP 采集器、签名、账本、钱包或管理端。

## API 与结果边界

`EncodeReport(UnverifiedReport, Limits)` 返回新 `[]byte`；`DecodeReport([]byte, Limits)` 返回复制的 `UnverifiedReport`；`ReportID(UnverifiedReport, Limits)` 返回单次 `SHA256(EncodeReport 完整 raw bytes)`。失败分别返回 nil bytes、结构零值或全零 ID 和 error，没有部分成功、旧缓存、JSON 回退或截断后继续。

`ReportID` 只是新候选声明的精确名称，不选择未来签名使用 raw bytes、预哈希或哪种算法，也不证明报告人/nonce/密钥/市场/快照/资格/价格有效。签名 suite、signed envelope、外部完整证明和数据可用性仍未定义。本包不签名，不验签，不从现有 BLS keyID 推断报价权限，不将声明 ID 替代来源、ObservationCommitment、StakeSnapshotDigest 或已接受报告集合承诺。

网络字段复用 `keyidentity.NetworkContext` 的三个固定载体，不调用声明验签或 keyID 计算。调用方输入的 networkID、chainID 和 genesisHash 不是可信网络锚；全部 rules、market/source epoch、validator/key、round/nonce、snapshot 与 observation 字段仍是待认证声明。没有高度历史、反重放状态、资格数据库、报价重复处理、阈值或区块确认。

## 精确布局

头部为 ASCII `SFQUOTE1` 的 8 个字节、`u16LE formatVersion=1`、`u8 purpose=1`。这些域/版本/用途固定于本候选；未知值拒绝，不能协商降级。字段按下表顺序，固定 `[32]byte` 不带长度前缀，u64/u16 采用 Borsh 小端。没有 implicit NUL、JSON、hex 文本、native struct padding 或签名后缀。

| 字段                               | 编码                           | 零基偏移            |
| ---------------------------------- | ------------------------------ | ------------------- |
| magic / formatVersion / purpose    | fixed8 / u16 / u8              | 0 / 8 / 10          |
| Network.NetworkID                  | fixed32                        | 11                  |
| Network.ChainIDLE                  | fixed32，小端全 256 位整数载体 | 43                  |
| Network.GenesisHash                | fixed32                        | 75                  |
| RulesDigest                        | fixed32                        | 107                 |
| MarketID                           | fixed32                        | 139                 |
| MarketEpoch                        | u64                            | 171                 |
| Round                              | u64                            | 179                 |
| ReportNonce                        | u64                            | 187                 |
| StakeSnapshotHeight                | u64                            | 195                 |
| StakeSnapshotDigest                | fixed32                        | 203                 |
| ValidatorID                        | fixed32                        | 235                 |
| ReporterKeyID                      | fixed32                        | 267                 |
| ReporterKeyVersion                 | u64                            | 299                 |
| SourceID                           | fixed32                        | 307                 |
| SourceEpoch                        | u64                            | 339                 |
| SourceInstrumentID                 | fixed32                        | 347                 |
| PriceUnitID                        | fixed32                        | 379                 |
| PriceDecimals                      | u8                             | 411                 |
| PriceLE                            | fixed32，小端全 256 位整数载体 | 412                 |
| ObservationScopeID                 | fixed32                        | 444                 |
| ObservationCommitment              | fixed32                        | 476                 |
| SourcePublishTime tag              | u8，0=None / 1=Some            | 508                 |
| SourcePublishTime.Value（仅 Some） | u64，声明 Unix 毫秒            | 509                 |
| DeclaredCollectedAtUnixMillis      | u64                            | None 509 / Some 517 |
| DeclaredValidFromHeight            | u64                            | None 517 / Some 525 |
| DeclaredValidThroughHeight         | u64                            | None 525 / Some 533 |

`ReportWithoutTimeBytes=533`，`ReportWithTimeBytes=541`，`SourcePublishTimeTagOffset=508`，`MaxBytes=541`。Option 值由共同 `borsh` 原语规范编码/解码；None 只有 `00`，Some 是 `01` 后跟 u64。宿主类型是 `OptionalUnixMillis{Present bool, Value uint64}`：None 必须同时 `Value=0`，否则编码拒绝，防止隐藏值没有进入字节。Some(0) 和 None 是不同值、不同长度、不同声明 ID。

`PriceLE` 与旧 `quotemedian.Uint256` / 采集量化结果的 big-endian 32 字节工具载体不同。同一整数必须通过明确的 endian 转换，不能直接 copy 作为同值。本包不提供隐式转换、采集结果到链 market 的映射、舍入或价格单位选择。`PriceDecimals` 的 0–255 全部是语法值；采集器 18 decimals 的工具限制不成为此 wire 的有效市场规则。

零标识、零价格、零 round/nonce、全部 u64 位模式及 `DeclaredValidFromHeight > DeclaredValidThroughHeight` 都可以规范编码。这只覆盖字节表示，不产生 `AcceptedReport` 或 `ValidPrice`。来源采集时间与来源 publish time 分别声明：None 不被本机收到响应的时间填补。收集时间是签署者声明的本地时钟值，没有真实性或可接受偏差证明。源 instrument/scope/commitment 也只是固定载体，不选 hash 算法，不将 API 数组下标视为资产身份，不验证来源证明或材料可恢复性。

## 资源、复制与错误顺序

`DefaultLimits()` 的 `MaxInputBytes` 和 `MaxOutputBytes` 均为 541；两项必须为正值，只能逐项收紧，零配置无效。此硬帽仅是单一对象工具预算，不限制验证者数量、市场数量或生产网络消息。输入预算在读取任何字段前检查；字段布局只含固定数组、整数和一个固定宽度 Option，没有来自 payload 的动态集合分配。

Encode 顺序：`LIMIT_CONFIG` → 按 Present 选择完整 533/541 字节后检查 `LIMIT_OUTPUT` → `VERSION` → None 隐藏非零值的 `OPTION_VALUE` → 各共同 Borsh 原语 → 精确输出断言 `LAYOUT`。ReportID 完整复用此顺序，失败不产生 ID。

Decode 顺序：`LIMIT_CONFIG` → `LIMIT_INPUT` → 少于 11 字节 `TRUNCATED` → `DOMAIN` → `VERSION` → `PURPOSE` → 少于 533 字节 `TRUNCATED` → 长度既非 533 也非 541 时 `LENGTH` → Option tag 必须 0/1，否则 `TAG` → None/541 为 `TRAILING`，Some/533 为 `TRUNCATED` → 原语读取 → 完整消费断言 `LAYOUT`。因此 534–540 字节的对象首先返回 LENGTH，即使 tag 同时未知；不足最小完整宽时截断优先；默认预算下大于 541 字节首先 LIMIT_INPUT。共同原语错误以 `%w` 保留，错误消息不输出声明或秘密内容。

Encode 不修改调用方值，Decode 的所有数组是复制值，输出没有可变切片指向输入。只读并发调用没有共享可变状态；调用过程中并发修改输入 byte slice 不属于约定，不声称隔离任意调用方的数据竞争。没有网络、时间读取、文件、密钥或账本副作用。

## 验收与未完成

独立作者应按本布局生成合法/非法固定字节与 SHA256 事实，覆盖 None/Some(0)/Some(max)、全 u64 和 256 位高位、每字段绑定、全部短前缀、宽度与 Option 不匹配、未知域/版本/用途/tag、各预算边界和复制。正式 Go 验证、独立工程审查及证据关联由本批集成者记录；本 README 不把代码写入或格式化当作测试通过。

完整报价签名/proof schema、资格与历史轮换、唯一报告/本金计权、认证快照、覆盖门槛/轮次关闭、恰好半数唯一价格、时效/来源恢复、链确认后有效价格及风险使用时序仍是 F6 集中阻断。真实收发、链运行、账本与钱包资金签名、Android/iOS/race、具名专业审查和完整 F1–F8 冻结均未通过。Windows 构建/打包/工具链安装继续取消。未完成 M0 不创建完成标签。
