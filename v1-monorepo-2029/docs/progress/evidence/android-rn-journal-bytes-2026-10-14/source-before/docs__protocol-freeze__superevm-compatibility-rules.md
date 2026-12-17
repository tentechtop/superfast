# SuperEVM 兼容与跨层执行规则候选

版本 0.1.0，draft，2026-10-12，M0.04 / F6。本文集中编制 SuperEVM 的兼容清单、账户差异、确定执行和验收边界；它没有选择执行器、fork 或依赖，也不是 EVM 已实现、完整冻结或真实资金批准。Windows 构建、打包和工具链安装继续按用户取消决定停止。

## 1. 权威与范围

用户已确认第一版兼容 EVM / Solidity、开放合约部署与调用，并由 SuperEVM 承载通用合约及后续 RWA / 稳定币发行协议。SuperCore 原生现货与永续仍在第一版范围内；两层共用本链高度、状态承诺与质押加权 HotStuff-2，不能从 EVM 引入 Ethereum 共识或另一条结算链。

[protocol-v1 §§3、7、8、13](../protocol-v1.md) 的 20 字节 EVM 地址、secp256k1 交易签名、唯一 chainID 和成熟 EVM 核心加适配器是既有开发者细则。账户最低余额 `M`、安全关闭、永久反重放记录及关联权益保留是已确认约束。[F3 账户候选](accounts-transactions-v1.md)、[F3–F5 衔接](ledger-domain-integration.md) 与本文共同列明其未冻结部分；不把开发者细则改称新的用户选择。

**候选 `F6-EV-I-ADAPTER`：** 节点使用成熟 Go EVM 核心，适配本链账户、总状态、区块上下文、交易入口与资源计量。执行器名称、精确版本/源码摘要、许可证与传递依赖、fork 和逐 EIP 列表须在实施前一并登记。节点软件升级不能自行开启该引擎支持的最新 fork；高度 H 采用该高度生效的协议，已通过的升级默认 H+1 生效，历史重放使用历史规则。未知新规则的软件停止相关验证/执行，不用旧规则继续产生业务结果。

能力逐项标为“拟兼容、明确差异、待选、未支持”并绑定向量和工具结果。现在这些均未验收；能编译 Solidity 或调用一个字节码样例不证明 Ethereum 全兼容。主网发行、真实资产背书和稳定币赎回另行定义，本篇不授予任意账户增发他人资产的权利。

## 2. 执行器与 fork 兼容矩阵

下表是实施必须填写的候选清单，不是支持声明。每项须有精确选择、历史生效高度、官方向量、适配差异和独立负例。

| 项目                             | 拟冻结内容                                                                                        | 当前状态及拒绝边界                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Go 执行器                        | 版本、源码摘要、许可证、无隐含本地状态或非确定主机调用的适配面                                    | 待选；不安装/导入依赖来暗示已选                                                         |
| fork / EIP 集                    | 指令、Gas 表、预编译、状态清理、内存/存储、交易规则的完整闭包                                     | 待选；未知 EIP 不自动启用，fork 名称不能代替实际启用列表                                |
| legacy 交易                      | canonical RLP、chainID 保护、恢复、低 s / v 规则、intrinsic Gas                                   | 拟评估；无 chainID 的旧签名不符合本链跨网络要求                                         |
| typed 交易                       | EIP-2718 类型及签入类型字节，每类型字段、哈希、回执与价格规则                                     | 类型清单待选；未知类型收费前拒绝，不能按 legacy 解码兜底                                |
| access list / dynamic fee        | 是否支持及精确规则；费率、上限与 GasPrice / BaseFee 上下文                                        | 待选；不因支持 envelope 推定 EIP-1559 的燃烧与经济规则已确认                            |
| blob / delegated code / 账户抽象 | 每项协议、费用、证明/权限与钱包解释                                                               | 未纳入已支持清单；不能从库版本推定支持，也不把它们作为第一版已承诺能力                  |
| 合约上下文                       | NUMBER、TIMESTAMP、BLOCKHASH、CHAINID、COINBASE、GASLIMIT、BASEFEE、PREVRANDAO 等的来源和缺失处理 | 待选；不得填本地墙钟、节点随机数、网络 HTTP 或 Ethereum PoW / beacon 字段来伪造本链事实 |
| 状态与承诺                       | 账户/代码/存储的精确布局、适配器 journal、状态/回执/日志承诺及历史证明                            | 待选；不因使用同一个数据库就声称统一原子提交                                            |
| 工具接口                         | solc 版本/目标、ABI、常用库与部署/调用工具逐项兼容结果                                            | 未运行；任何不兼容都在矩阵中保留                                                        |

EIP-155 将 chainID 纳入受保护 legacy 签名；EIP-2718 定义 typed envelope，并建议签入类型，不能用外层未签 JSON 字段改变交易意义。EIP-1559 的类型包含 fee cap / priority cap，其 Ethereum base fee 燃烧是协议经济规则，不能无审查移植为本链决定。依据：[EIP-155](https://eips.ethereum.org/EIPS/eip-155)、[EIP-2718](https://eips.ethereum.org/EIPS/eip-2718)、[EIP-1559](https://eips.ethereum.org/EIPS/eip-1559)。

## 3. 地址、签名与永久反重放

**候选 `F6-EV-I-IDENTITY`：** 明确 EVM 20 字节地址与普通原生账户、合约、预编译及系统类别之间的控制主体映射。原生地址表示、密钥派生、签名 canonical / 恢复、chainID 位宽与网络三元组映射保持 `F3-O-ACCOUNT-IDENTITY` / `F3-O-INTEGER-LAYOUT` 阻断；不能由测试载体或 UI 字符串推断最终格式。资金、管理、P2P 与共识用途分开。

原始 EVM envelope 没有本链原生 `generation`、规则摘要、有效高度和 networkID / genesisHash 字段。RPC 返回或钱包显示这些字段，不能证明它们已被该签名覆盖。**`F6-EV-O-REPLAY`** 必须同 F3/F8 一次选择：Core/EVM nonce 合并还是隔离、原生封装还是明确的 raw-transaction 兼容路径，以及跨生命周期旧签名的无效边界。采用任何额外封装须展示工具兼容差异；不得在尚未解决时开放 raw 资金提交。

不论最终选型，关闭/重新激活不能从零重置账户反重放序列，不能删除墓碑后让关闭前签名再执行。账户余额归零、合约代码为空或 RPC 找不到历史交易均不证明地址没有历史 nonce。序列、代际和中间运算不能回绕；历史快照、裁剪与恢复须保存反重放证明。CREATE 的地址推导若依赖 nonce，也须与该永久序列/账户类别设计一致，不能为地址兼容偷偷重置。

有效签名还不等于有效交易。实际纳入时按当前前序状态检查类型、规则、nonce、金额、费用预算与资源；交易池替换、重复广播和模拟不消费链上 nonce。更换费用、nonce、调用内容、接收者或原生封装任何有效字段都需新的本笔钱包确认。

## 4. 普通账户 M、合约余额与系统关闭

**已确认 `F6-EV-I-M`：** 普通钱包原生币余额为零或至少为该高度的 `M`；门槛余额保留在余额中，没有额外固定存储押金。仅普通余额计入 M，质押、治理押金、订单占用、保证金、待领取权益与合约 token 估值不补足。最低余额上升造成的原有不足账户保留查询、收款、补足和安全关闭权利。

**候选 `F6-EV-I-SETTLEMENT`：** EVM 执行过程可有暂态余额和 Gas 预留。统一在固定费用/退款及交易效果结算边界验证本次影响的全部普通账户，覆盖 sender、receiver、合约 value 调用、CREATE 资金、系统返回和 SELFDESTRUCT 强制收款；不能只检查钱包按钮或最外层 sender。合约和系统账户类别是否适用 M、收款激活成本、允许的零余额及代码/存储管理须在 `F6-EV-O-LIFECYCLE` 定案，不能把普通账户规则直接删改合约。

成功执行和合法业务失败都必须有确定可接受的最终账本状态。对可失败普通扣款，最坏收费预校验要保证仅收费的失败状态也合法；退款不等于余额可以短暂跌破门槛后再凭未来交易补足。若任意执行结果引入目标尘埃，F6 要固定为哪一层、哪一类别的确定业务失败及收费/回滚，不能各节点自行修补，不能自动扫入公共池。该判定与合约内可观察值/Gas 的兼容差异一并验收。

F3 的系统 `CloseAccount` 候选为固定有界计量、完整预检查、无用户代码回调的原子关闭：本笔授权接收者，合法费用和可释放余额一次提交，保留 nonce/代际、关联权益与责任。普通 EVM 转空、合约删除或 SELFDESTRUCT 不自动获得该路径；不自动撤单、清仓、平仓、解质押或消除治理锁。EVM 关闭入口的 ABI / 地址、允许接收类别及 Gas 需集中冻结后才可开放。

## 5. Gas、费用、业务失败与回滚

**候选 `F6-EV-T-EXECUTE`** 按下列分层执行，不由 HTTP 成功码或库 error 类型直接替代：

1. `REJECTED_INVALID`：canonical 格式、签名/网络、类型/fork、nonce、费用/余额、intrinsic 和资源等前置无效；不纳入收费失败交易，余额、nonce、费用和业务状态均不变。
2. `EXECUTED_SUCCESS`：有效纳入，消费一次序列，按固定规则收实际费用，提交业务状态、事件与回执；最终成功仍等待本链完整最终确认和耐久 applied state。
3. `EXECUTED_FAILURE`：合法纳入后明确列举的 revert、OOG 或适配业务失败；消费一次序列，保留规定费用和失败回执，回滚规定业务状态及用户日志。嵌套调用失败被合约捕获时，以 fork 语义判定局部回滚和外层结果，不能把所有内层失败变成整笔失败。
4. 执行器未知错误、panic、存储故障或未知完成：不能伪造合约 OOG、扣款失败或最终回执；停止相应应用/验证路径并按 F7 恢复，没有重签/新 nonce 权限。

Gas 计量同时冻结 intrinsic、opcode、内存、热/冷访问、预编译、创建代码、退款计数/上限、CALL 转发及系统适配的成本。未使用 Gas 预留与 fork 的 refund credit 分开，均不能当新增供应、赔偿或永久锁款。共识不使用浮点费率；金额乘法与余额累计有足够宽中间结果并确定溢出拒绝。实际费用不得超过完整签入的上限，其承担者、分配、燃烧和奖励归 F4/F6 共同规则，不从 Ethereum 默认推断。

EIP-3529 修改 Ethereum 的退款限制并取消 SELFDESTRUCT 退款，说明 Gas/退款行为随 fork 改变；选择具体 fork 后须逐向量检验，不能随便引用一个 `refund=1/5` 作为所有网络规则。依据：[EIP-3529](https://eips.ethereum.org/EIPS/eip-3529)。合法失败费用、M 约束、系统固定关闭和费用归属仍属 `F6-EV-O-FEES` 阻断。

## 6. CREATE、CREATE2、SELFDESTRUCT 与预编译

**候选 `F6-EV-I-CREATE`：** 冻结 CREATE / CREATE2 的地址推导、nonce、目标已有代码/nonce、initcode 与运行代码限制、创建成本、value 与账户类别边界、嵌套失败。EIP-1014 的 CREATE2 用 deployer、salt 与 initcode 哈希推导地址，目标非零 nonce 或非空代码有创建冲突；不能仅凭“钱包账户关闭”允许覆盖原合约或墓碑。依据：[EIP-1014](https://eips.ethereum.org/EIPS/eip-1014)。

SELFDESTRUCT 必须列为 fork 依赖差异。EIP-6780 对不在同一笔交易创建的合约保留代码/存储/账户并转移余额，而同笔创建有例外；不能将其概括为“总是删账户”或“总不删”。本链普通关闭与合约删除分开，非 native M 接收、地址自身受益、删除供应/账本原因和重建行为须逐一确定；未定前不借该 opcode 绕过普通反重放和关联权益。依据：[EIP-6780](https://eips.ethereum.org/EIPS/eip-6780)。

每个预编译登记地址、适用 fork、输入长度/canonical、Gas、返回/失败、资源上限和官方正负向量，区分 Ethereum 标准预编译与本链系统扩展。未列预编译不能被 RPC 广告为支持；启用新算法不是任选库的本地决定。预编译与本链 BLS 共识、P2P 或密钥声明不能共用未指定签名域或把 crypto 验签成功当共识证明。

**候选 `F6-EV-I-SYSTEM`：** 保留系统地址/编号与普通部署空间分离；普通 CREATE / CREATE2 不得覆盖。系统 ABI 固定版本、调用/读取权限、staticcall 语义、CALL / DELEGATECALL / CALLCODE 使用边界、Gas 和回滚。任何代理、委托调用或管理员登录都不授予直接改 Core / PoS / 治理账簿权限；状态只能通过授权的协议转换修改。具体地址、ABI、拒绝码和权限表仍是 `F6-EV-O-SYSTEM` 阻断。

## 7. SuperCore 资产、调用和统一提交

**已确认 `F6-EV-I-ASSET`：** 原生资产、合约 token、Core 市场资产都有唯一身份和发行来源；同一价值不能同时出现在 EVM 可用余额、Core 可用余额、订单占用和保证金中。资产注册/映射需要明确控制主体、发行/销毁权限、精度、整数转换、余额储存和返还目的地。事件中同名 symbol 或合约 ABI 不是资产权威；未知合约不因 Agent 认识名字就获得映射。

**候选 `F6-EV-T-CROSS-LAYER`：** 每个跨层操作单独列明：调用入口、原始授权、观察高度、读写集合、结果/费用、是否同步原子或异步指令、最多工作量以及重放键。同步范围必须证明业务效果、费用、nonce、两层账簿与回执一同提交或规定回滚；异步范围必须给出唯一任务状态、锁/占用、完成/失败/取消/退款与恢复，不假称一次 eth_call 或一笔交易自动覆盖未来撮合。

不选择“任意合约直接同步驱动撮合/清算”的默认能力；不自行降为第二条链或移除第一版现货/永续。该选择及资产权利变化在 `F6-EV-O-CROSS-LAYER` 与市场规则中集中闭合。跨层重入、用户代码回调、授权扩大、partial fill 后退款和重复重放列入负例；HTTP/进程重试不得增加资金副本或再扣一次。

固定区块顺序、系统结算位置、Core/EVM 查询可见性、价格/风险输入位置和总状态承诺。余额、永久 nonce 元数据、代码/存储、订单/仓位、费用、事件、回执与 appliedHead 的统一耐久提交需 F7 完整恢复验证；两个模块分别提交 WriteBatch、单个 safety-log Receipt 或单张 QC 都不满足。任何并行/缓存优化必须等价于既定顺序。

## 8. RPC、回执、事件与模拟

**候选 `F6-EV-I-RPC`：** 显式兼容以下方法并逐项固定参数、数量/字节编码、返回、错误、范围、取消与负载界限；现在全部为待实现待验收：

| 方法组    | 候选清单                                                                          | 必须固定的差异                                                                             |
| --------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 网络/高度 | `eth_chainId`、`eth_blockNumber`、`eth_syncing`                                   | 自报字段不能替代钱包核验完整网络身份/可信链；同步状态不代表验证者或可签名                  |
| 账户/状态 | `eth_getBalance`、`eth_getTransactionCount`、`eth_getCode`、`eth_getStorageAt`    | 普通 M、永久 nonce、关闭/不足/不存在与合约类别通过版本化本链 API 补充，不用零余额混淆      |
| 准备/模拟 | `eth_call`、`eth_estimateGas`、费用建议方法（具体清单待选）                       | 绑定 state / rules / height / 精确请求；估算不保证未来执行，不收链上费用、不消费 nonce     |
| 提交/跟踪 | `eth_sendRawTransaction`、`eth_getTransactionByHash`、`eth_getTransactionReceipt` | 仅明确支持的 raw types；ACK 只接纳；未找到/超时不等于失败；返回交易必须绑定请求的原始 hash |
| 区块/日志 | `eth_getBlockByHash`、`eth_getBlockByNumber`、`eth_getLogs`                       | 历史不可用、裁剪、区间/结果上限、固定索引与过滤明确；无结果不假称空历史                    |
| 特权/调试 | 节点持钥签名、解锁账户、debug / trace、proof 等未列项                             | 不默认暴露；不存在的方法按确定 schema 拒绝，不用管理登录开启资金代签                       |

数量与 DATA 分别定义：候选兼容 Ethereum 的最短 `0x` 整数、零 `0x0` 和每字节两位 DATA；账本整数不能经过 JS Number 丢精度。`earliest`、数值、`latest`、`pending`、`safe`、`finalized` 每一标签明确映射本链已验证、完整确认与 applied head，不照搬 Ethereum beacon 含义。无法证明该标签时返回明确 unavailable / unsupported，不把本地候选块或单 QC 当 finalized。依据：[Ethereum JSON-RPC](https://ethereum.org/developers/docs/apis/json-rpc/)。

回执固定 status、transaction hash/type/index、block hash/height、实际 gasUsed / cumulativeGasUsed / effectiveGasPrice、合约地址、日志和本链最终证明/应用状态的关联；兼容字段与扩展字段分开。用户日志按准确 transaction/log index 排序，回滚的 frame 日志不作为成功事件返回；协议费用/系统事件与合约 ABI 日志不可混淆。查询/流订阅不发送“已最终确认”直到完整证据满足，历史重放必须恢复相同承诺。

模拟在有界观察状态副本中执行同一规则，精确返回调用/ABI 可解释范围、原始 bytes、rule/state revision、费用范围、状态变更预览、失败/风险和不可解释项。`eth_call` 允许的 overrides、`estimateGas` 搜索限制/中断、未返回与 revert 数据最大长度须明确；本篇不选择开放这些 overrides。模拟不产生用户授权、不预测未知报价/后续撮合/合约外部真实资产权利，Agent 不能因模拟成功跳过逐笔确认。

## 9. 资源、升级与验收

| 候选参数                                             | 约束                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| EVM transaction / block Gas、bytes                   | 正数、有界、交易不超块；包含 intrinsic、系统调用和失败验证成本；数值与经济参数待填 |
| initcode / runtime code、depth、memory、storage work | 跟所选 fork 一致或列明有证据差异；资源滥用有确定失败，不能无限分配后再检查         |
| logs / topics / returndata / trace                   | 共识产物与本地诊断分开；固定最大长度/累计量与拒绝分类，不能本地截断后修改正式结果  |
| Core / EVM / 系统结算混合预算                        | 明确计量单位与调度；退款不能掩盖真实最坏工作或造成漏计；不由约 1 秒目标反推出容量  |
| RPC batch / page / history range / simulation        | 本地有界资源，过载明确错误；本地取消、超时和限流不能改变链上有效性                 |
| fork / schema / system ABI 激活                      | 链上高度计划与规则摘要；旧块可重放、新能力缺少实现时停止，不自动忽略               |

**全部 `F6-EV-A-*` 验收为 `not_run`：**

- 锁定官方 [Execution Spec Tests](https://github.com/ethereum/execution-spec-tests) 版本、fixture 摘要和适用 fork；逐项 opcode、Gas、预编译、状态/交易、创建/删除、日志/回执正负向量。官方 vector 通过不能代替本链 M/权限/nonce 差异向量；本文未下载或执行这些 suite。
- 独立签名与地址向量：wrong chain / type、非 canonical、低 s / 恢复、溢出、重复、关闭前预签、代际、永久 tombstone、Core/EVM 序列；任何未签上下文不得当签入事实。
- 资金守恒与失败：M−1/M/M+1、普通与合约分类、手续费最坏失败、退款/OOG/revert、nested rollback、SELFDESTRUCT/self-target、关闭和权益保留；费用/供应原因与最终结果唯一。
- Core/EVM 授权、资产精度、跨层同步/异步边界、重入、重复、partial result、崩溃和 unknown completion；统一 root / nonce / fee / receipt / appliedHead 恢复。
- 实际 solc / ABI / 常用部署与调用工具、RPC 所列方法及每个标签、history pruning、malicious RPC、未知状态按原 hash 查询；解释失败不能自动签原始不明调用。
- Android/iOS 节点及原生钱包/管理端共享签名闭环、设备密钥、挂起/重启/切网重新确认和混合负载资源观察；Linux 隔离 Go 测试或 RN 页面不替代移动验收。
- 完整 F1–F8 固定候选的独立模型/确定性/资金/密钥与具名专业审查；本批 AI 交叉工程审查只审资料一致性，不代替批准。

## 10. 冻结阻断与参考项目

以下均保持 blocking；JSON [EV inventory](evm-rules.inventory.json) 只是严格资料目录，不是 wire 或执行器：

- `F6-EV-O-ENGINE-FORK`：provider、版本/许可证、EIP/fork 闭包、上下文值、系统启用表未选定。
- `F6-EV-O-REPLAY`：Core/EVM 地址控制、序列/代际、raw 签名额外上下文与历史预签边界未定，不能由相同20字节地址推定已闭合。
- `F6-EV-O-LIFECYCLE`：普通/合约/系统类别的 M、强制收款、CREATE/SELFDESTRUCT、安全关闭入口与 tombstone 不变量未定。
- `F6-EV-O-FEES`：fee cap/有效价格、退款/OOG/适配失败、最坏收费 M、分配/销毁与整数宽度未定。
- `F6-EV-O-SYSTEM`：reserved 地址/ABI、部署冲突、调用权限、delegate/static 语义与 Gas 表未定。
- `F6-EV-O-CROSS-LAYER`：资产权威、精度/映射、同步或异步、跨层调用/系统时序、原子/回滚/恢复范围未定。
- `F6-EV-O-SCHEMA-BOUNDS`：完整交易/错误/回执/RPC wire、各标签的可信事实、创世参数和混合工作预算未定。
- `F6-EV-O-VALIDATION`：模型、官方与本链独立向量、真实链/钱包、Android/iOS 和资金/专业验收均未运行。

2026-10-12 只读定位参考项目 `F:/workSpace2029/sol/solana_golang` 的公开 LICENSE、go.mod、runtime/executor.go、runtime/goovm.go 和 runtime/fixed_executor.go。LICENSE 标为 Apache-2.0；GoOVM 源码将调用代理到 Solana 风格 fixed executor，request 带 Slot/Epoch，固定执行器仍有 shielded 策略与 legacy simulator 耦合。可参考接口分层、程序注册和观测方式；这些事实不能将它认定为 Ethereum EVM、证明 Solidity 兼容、直接导入 slot/隐私协议或确定选型。没有复制源码、读取旧配置/钱包/密钥、运行参考网络或继承其主机时间为账本输入。

实际只读命令、参考文件字节摘要、官方网页调用/失败和事实使用范围保存于 [EVM sources](../progress/evidence/f6-f8-2026-10-12/evm-sources.json)。执行器/依赖真正选定时仍需逐文件许可证与耦合复核，不能从根 LICENSE 推断所有未来传递依赖的许可。
