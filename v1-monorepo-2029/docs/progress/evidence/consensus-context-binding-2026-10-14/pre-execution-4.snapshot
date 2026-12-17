# F2 编码与身份：语义目录 draft 0.1.1

日期：2026-10-12。此版集中列出完整格式必须覆盖的对象、签名用途、依赖及未定义项；**不是逐字节线格式，不是完整 F2 冻结，也没有新增运行链或签名实现**。对应机器可读目录为 [encoding-and-identity.inventory.json](encoding-and-identity.inventory.json)。既有 [原语草案](encoding-primitives.md) 与 Go 原语分项继续按原固定版本使用。

2026-10-14 协调修订：当前 F1 候选 v0.1.2 明确七字段及完整 chainID；旧模型及历史固定源快照保持。此修订不选择新 hash/BLS 套件、消息编号、位宽或主网网络参数。节点、钱包及管理端必须共同采用未来完整冻结的类型和授权边界；目录中的语义字段不能直接作为生成生产 serializer 的 schema。

## 1. 权威、版本与身份

依据：[统一规范 §3](../protocol-v1.md#3-身份编码与账本不变量)、[P2P 基线](../p2p-baseline.md)、[F1 候选 §3](consensus-state-machine.md#3-上下文内容和证书)。目录的依赖摘要固定所观察文件；它们是当前约束及候选，不因被引用变成已冻结规则。

| 层次     | 必须区分的内容                                                                           | 本版状态                                  |
| -------- | ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| 网络身份 | networkID、EVM chainID、genesisHash 的规范表示与三者一致性；不同网络不能复用相同 chainID | 表示/长度/创世导出算法未定义              |
| 节点身份 | 独立 Ed25519 公钥/PeerID 与持久归属，握手双方/临时密钥/挑战/transcript                   | PeerID 编码、签名变体和完整握手布局未定义 |
| 账户身份 | 20 字节 EVM 地址、secp256k1；原生/EVM 所用账户及 nonce 关联由 F3/F6 冻结                 | 恢复/公钥/签名规范及 nonce 全规则未定义   |
| 共识身份 | 独立 BLS key、合法成员 ID、公钥/PoP、有效权益与历史集合                                  | suite、压缩点、DST、keyID/成员编码未定义  |
| 协议版本 | 外层协议族/消息类型及格式版本，与某高度的 rulesDigest/setDigest 分开                     | 枚举编号、历史兼容集合及拒绝边界未定义    |
| 软件版本 | 节点实现发行版，不决定某高度的交易/共识有效性                                            | 不能代替规则版本或网络身份                |

三个私钥角色独立，不将钱包密钥派生成 P2P 或共识密钥。应用授权、共识与 P2P 消息签名输入必须能确定用途、格式版本、网络与具体内容；未知用途/关键版本不得退回通用签名或 JSON。BLS 标准 PoP 是其套件规定的公钥持有证明，不擅自改写为应用消息；网络与权益归属另由注册交易及集合规则绑定。

F1 当前 v0.1.2 的 `C_H=(networkID,chainID,genesisHash,H,rulesDigest,setDigest,parentHash)` 与既有 F2 PREPARE/COMMIT/EXIT 候选的七字段一致，chainID 用完整 32 字节 LE256 载体。三命题给定域/关联验收见 [上下文绑定](consensus-context-binding.md)；不接受缺字段、截断高位或默认填零。**CI-01 保持开放**的剩余范围是全九类消息及真实历史/恢复路径的具体域绑定和组合审查，已不再以当前 F1 元组遗漏 chainID 描述它。给定元组相同不认证网络与历史，既有六字段抽象模型及其旧结果不因此覆盖真实七字段编码。

## 2. 字节载体与执行语义

P2P 外壳采用有界长度前缀和明确版本的 Borsh payload。具体 prefix 位宽、消息编号、字段顺序、分片和生产限额仍须冻结；不能把原语工具的 64 KiB/16 KiB/64 枚举项资源帽当作链参数或验证者人数上限。每个完整类型须记录规范字节顺序、必选/可选、长度上界、未知 tag/版本、截断、尾随和溢出拒绝。

EVM 交易的签名载荷与 P2P Borsh 外壳是不同对象。[EIP-155](https://eips.ethereum.org/EIPS/eip-155) 把 chainID 加入其交易签名输入；[EIP-2718](https://eips.ethereum.org/EIPS/eip-2718) 规定 typed envelope 的类型字节和独立 payload。未来兼容清单须选择支持的交易类型及其签名/哈希字节；Borsh 传输封装不授权把 Ethereum 已签交易改签成 Borsh，也不授权接受未绑定本网络 chainID 的交易。SuperCore 的原生签名格式仍依赖 F3–F6，不能从 EVM 地址推定原生交易 schema。

区块身份按 F1 候选不含提议 view 或 QC 证明字节；prepare 命题 ID 与证明该命题的签名者子集/聚合签名分别表示。相同命题的不同合法证明不能生成不同锁；commit 命题必须绑定对应 prepare 命题 ID、相同上下文/view/块。此处是已有语义要求，hash 算法与布局尚未选定，不能把本版字符串标签当真实 qc1ID。

## 3. P2P 全消息目录

机器目录逐条列出 [P2P §3](../p2p-baseline.md#3-消息与边界) 的 30 个消息名称。每条都为 `wireStatus=not_defined`、`byteVectors=not_run`；这些数量只用于检测漏列，不证明网络协议完整或已运行。

| 协议族      | 全部消息名称                                                                               | 必须落实的边界与依赖                                                                               |
| ----------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| identity    | HELLO、AUTH、PING、PONG、PEER_RECORD、FIND_NODE                                            | 网络与双方身份、挑战/临时 key、认证状态；签名地址记录的来源、序号和期限；列表和拨号地址边界；F2/F7 |
| routing     | RELAY_RESERVE、RELAY_OPEN、RELAY_DATA、PUNCH_COORDINATE                                    | 源/目标授权、链路会话与端到端会话分开、不可变来源签名、可变下一跳/TTL分开、有界密文/配额；F2/F7    |
| transaction | TX_ANNOUNCE、TX_GET、TX_DATA                                                               | 交易摘要/请求来源/请求 ID/完整字节一致，解封后独立验签及账本验证，不凭收到即执行；F2/F3/F6/F7      |
| chain       | STATUS、HEADER_RANGE、BLOCK_GET、BLOCK_CHUNK、SNAPSHOT_MANIFEST、SNAPSHOT_CHUNK、SET_PROOF | 已最终确认/已应用高度分开；对象根、总长、分片顺序/去重、历史规则/集合及可信起点；F1/F2/F4/F5/F7    |
| consensus   | PROPOSE、FIRST_VOTE、FIRST_QC、SECOND_VOTE、COMMIT_QC、NEW_VIEW、TIMEOUT、VIEW_PROOF       | 全高度上下文、阶段与 view、命题/证明、唯一成员计权、入口和完整最终证明；F1/F2/F4/F5/F7/F8          |
| evidence    | EVIDENCE_ANNOUNCE、EVIDENCE_GET                                                            | 原始签名事实、历史规则/key/责任权益/时效；取回证据不等于自动扣款；F2/F4/F7                         |

请求/响应须绑定协议族、格式版本、请求 ID、合法来源、对象哈希及完整对象类型，不能只靠数值请求 ID 解释回包。会话/路由的本地时间、PeerScore、自报 Stake 不进入共识或账本。分片重组必须绑定目标对象及总长，不以多个合法小帧推出总对象合法。

## 4. F1 语义与线消息的映射缺口

目录独立记录 F1 §3 的九行语义，并保留 `wireBinding=unresolved`。名称相似不能自动决定二进制 dispatch 或签名用途。

| F1 行       | 当前语义                                                     | 线消息映射仍需确定                                                |
| ----------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| PROPOSE     | leader 对 C_H/view/block/justify/entry 的承诺，附完整块/证明 | PROPOSE 内 signed 部分与附件、BASE/justify/entry 编码             |
| VOTE1       | 同一 PREPARE 命题                                            | FIRST_VOTE 的 signer/签名/域与命题布局                            |
| QC1         | PREPARE 命题的唯一成员 quorum 证明，非最终性                 | FIRST_QC 的逻辑 ID、证明与分片                                    |
| VOTE2       | COMMIT 命题绑定对应 qc1ID                                    | SECOND_VOTE 的字段一致性                                          |
| DECIDE      | 完整块、QC1、QC2、父证明或引用                               | 不能仅把 COMMIT_QC 裸证明当 DECIDE/FinalProof                     |
| ADVANCE     | EXIT(targetView)，承诺不再签低于目标轮票                     | TIMEOUT 不能被解释成本地计时事件的通用签名；EXIT域/证书绑定待定   |
| STATUS      | 某 signer 的最高锁/最终证明及 targetView                     | NEW_VIEW 与 STATUS 报告映射待定；不能与 chain.STATUS 共用裸类型   |
| TC          | 相同 EXIT 命题的 quorum 证明，另附不同人的状态               | VIEW_PROOF 可包含哪些入口尚未冻结；不同 STATUS 不用同消息快速验签 |
| FETCH/REPLY | 有界补齐块/证书/状态证明                                     | 请求族与响应类型/对象引用待定，不凭取回就投票                     |

F1 的“跨轮安全状态”、F2 的“所签规范字节”和 F7/F8 的“先耐久/独占再签发”须一起验证。编码或验签成功不证明 Safe1、入口、完整 FinalProof、质押权重或已应用状态。

## 5. 签名用途与反重放

| 用途                                    | 身份与必须核对的绑定                                              | 不得复用的权限                                       |
| --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| EVM 交易                                | 账户 key、所支持交易类型和本链 chainID、nonce、完整费用/目标/数据 | 管理登录或过去确认不能授权交易                       |
| SuperCore 写交易                        | 账户 key、网络/格式/用途、账户反重放序列、具体业务内容及费用      | Agent 不能修改已确认字段后继续签                     |
| 绑定管理钱包                            | 钱包对节点身份、局域网配对挑战/有效期/用途的确认                  | 不能变成转账签名或公共 RPC 凭据                      |
| 管理登录/撤销                           | 节点、管理地址、用途、挑战/有效期/会话权限及撤销状态              | 管理 session 不授予资金签名权限                      |
| P2P 握手/地址记录/路由                  | 独立节点 key、双方/network/genesis/transcript 或独立记录域/seq    | PeerID/连接数不产生治理或共识票权                    |
| 共识 PROPOSE/PREPARE/COMMIT/EXIT/STATUS | 独立共识 key、历史 C_H、phase/view、命题与必要 ID/证据            | phase 不能互换，PoP 不能当共识票，QC1 不能当最终证明 |
| 报价报告                                | 具资格验证者 key、市场/轮次/单位/来源约束/指定权益快照和时效      | 有效权益只计一次；报价确认不代替 HotStuff-2；F6 冻结 |

这些是用途清单，**不是已选定的域字符串、签名算法变体或 byte prefix**。管理 challenge、P2P 会话 seq、账户 nonce、共识高度/view、报价轮次分别维护，不能统一成一个未经设计的通用 nonce。账户关闭/再次激活保留反重放记录；nonce 的宽度、失败交易推进、并行提交和原生/EVM共享关系仍为 F3/F6 联合开放项。

## 6. 密码学来源与冻结前核对

[RFC 8032 §5.1/§8.3](https://www.rfc-editor.org/rfc/rfc8032.html#section-8.3) 区分 Ed25519、Ed25519ctx 与 Ed25519ph；应用 payload 的用途字段和算法 context/prehash 不可混为一层。需固定变体、规范公钥/签名接收条件和负向向量，不能仅凭库提供 Sign/Verify 就宣布节点认证完成。

已取得 [BLS draft-07 原文](https://www.ietf.org/archive/id/draft-irtf-cfrg-bls-signature-07.txt)，2026-07 文本、到期 2027-01-07，仍是 Internet-Draft。§3.3 要求 PoP 验证；FastAggregateVerify 针对相同消息，不能替代不同 STATUS 的验证；§4 区分 suite、签名/公钥尺寸变体及签名与 PoP 的 DST。本文据此保留选型/向量事项，不宣布已选具体 suite 或已通过密码学审查。

来源获取状态、精确 URL、原始字节/LF 摘要见 [sources.json](../progress/evidence/f2-catalog-2026-10-12/sources.json)。原始来源只证明此次读到的文字版本，不运行上游算法。本文没有使用真实 key、调用 AI API 或复制旧链部署数据。

## 7. 完整冻结必须填齐的目录字段

每个完整类型必须另外填入：字段顺序与宽度/枚举 tag、嵌套与数组排序、规范空值、schema/域版本、hash/prehash算法及实际输入、signed/unsigned 部分、nonce/生效/历史校验条件、来源/权限、长度和总资源/分片策略、错误边界、独立合法/非法字节、Go/客户端交叉结果、实际发送/接收入口与源码、跨域及具名专业审查。

账户/质押/治理/原生现货/永续/EVM ABI、规则/集合/状态根、管理绑定/登录和报价报告布局分别依赖 F3–F8；目录不准用未知 payload、opaque JSON 或后续临时补规则把它们记为完成。EVM 类型支持清单是显式名单，任何不支持类型/版本拒绝；未定义规则不能靠 UI 隐藏按钮解决。

[机器目录中的 CI-01–CI-12](encoding-and-identity.inventory.json) 汇总上述缺口，每项仍 open。全消息字节、F1映射、全部业务类型与参数/账本边界、nonce、套件/hash/DST、原生与真实通信、跨域/独立/专业审查未完成；`freeze:ready` 必须继续拒绝。下一批先闭合 CI-01/CI-02/CI-11 的规范上下文/消息类型/命题-ID方案，再逐消息建立独立字节向量；不能直接从本目录进入运行链或钱包资金实现。
