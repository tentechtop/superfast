# 模块地图与按需阅读

2026-10-15 原生恢复材料在 `native/wallet-custody/payload`，复用旧vault metadata，公开消费者/独立字节资料在 `tests/native/recovery-payload`。AI完整接收见 `ChunkedUtf8Reader.java` 与 `textPages.ts`/`PagedText.tsx`，新增JDK检查入口 `test:ai:chunk-reader`。节点基础设施精确恢复/HALT源码与版本在 `native/node-runtime` 及 `docs/progress/collaboration/node-infra/batches`，Linux集成门禁 `scripts/check-node-infra.mjs`，root check只在Linux调用，foundation以真实race模式执行。各批证据与未完成边界以当前进度引用为准。

2026-10-15 新增 `native/wallet-custody/store`：复用 SFVAULT1 codec 与原生任务日志的只创建/读取密文容器前置；公开消费检查在 `tests/native/vault-store`，实际真机 shell 范围见 `progress/evidence/vault-store-2026-10-15.md`。无 JNI/秘密恢复/认证或资金权限。钱包输入及供应商设置见 `packages/wallet-ui/src/holdToTalk.ts`、`VoiceHold.tsx`、`aiProviders.ts`、`agentTheme.ts` 和 `native/ai-access/android/.../WalletSpeechModule.kt`；实际覆盖见 `progress/evidence/agent-input-2026-10-15.md`。

2026-10-11。本表用于定位，进度以 `progress/current.json` 和证据为准；修改前读所属 AGENTS，新增/迁移模块时更新本表。

## 现存实现

2026-10-15 真机钱包首页在 `packages/wallet-ui/src/AgentWalletApp.tsx`，复用 `AiChatPanel`；统一图标由 `assets/icons/geometry.json` 经 `superfast-wallet/scripts/generate-ui-icons.ps1` 生成 SVG/4x 蒙版和 `iconImages.ts`。`ProxySettings` 与 `native/ai-access/.../WalletHttpProxy.kt`、`WalletNetworkModule.kt` 提供钱包 Android 应用级 HTTP 代理，原生 AI 与 RN 请求复用；实际覆盖及 HTTPS 未通过见 `progress/evidence/agent-wallet-home-2026-10-15.md`。这不是资金或完整 Agent 闭环。

2026-10-15 `native/node-storage` 是独立 Go/Pebble KV 基座，参考 sol 已有工程模式，整批校验、同步 batch、读取复制及未知提交停止。Linux/真实 ARM64 手机 shell 运行证据见 `progress/evidence/android-real-phone-2026-10-15.md`；生产节点入口、账本与共识尚未接入。

2026-10-13 原生签名 provider 前置：`tests/native/secp256k1-provider/` 为内部 C opaque signer、固定公开资料消费者及 Android 双 ABI 构建；锁定官方 libsecp256k1，`interop.cjs` 将新原生签名用既有共享封装送入旧 Linux 验证器的新输入。未被产品或 JS 导入，无设备认证/安全包装、真实秘密或资金授权；provider 工程评估不等于完整钱包。契约见 `docs/protocol-freeze/native-signature-provider-candidate.md`。

2026-10-13 签名与记账接线前置：`tests/protocol/account-execution-candidate` 组合旧accountproof和owned accountledger，完整封装准备/再核对/内存发布及候选ID、给定上下文/费用/序列的开发回执；`account-execution-client/run.cjs` 输出实际共享TS封装输入。旧节点包保持只读，未接生产RPC或可信最终确认。边界见 `docs/protocol-freeze/signed-account-execution-candidate.md`。

2026-10-13 恢复算法前置：`tests/protocol/wallet-recovery-candidate` 是独立 Go 公开资料消费者，严格 BIP39 英文校验/NFKD、BIP32 固定候选路径与20byte公开地址；独立 Python 与官方资料在 `tests/vectors/wallet/`。只返回公开值，不是设备密钥宿主、APP 创建/导入或签名模块。契约见 `docs/protocol-freeze/wallet-recovery-profile-candidate.md`，实际范围以本批 evidence 为准。

2026-10-13 完整账户封装衔接：`packages/wallet-ui/src/accountEnvelope.ts` 为候选 SFTXSEN1 的严格共享组装/解码，`tests/protocol/account-envelope-client/run.cjs` 输出实际客户端处理包，`account-envelope-interop` 在隔离 Linux 进程复用已有 Go accountproof 恢复器，`check-go.cjs` 核对公开独立事实。无设备签名、生产 RPC 或账户应用；不把语法成功当恢复成功。见 [记录](progress/evidence/account-envelope-client-2026-10-13.md)。

2026-10-13 AI 产品入口：`packages/wallet-ui/src/AiChatPanel.tsx` 为两端共享的实际设置/文本对话；`aiClient.ts` 管理明示 HTTP/模型/思考和文本边界，`aiNative.ts` 适配 Android library `native/ai-access/android` 的系统 API 凭据存储及禁止重定向 HTTP。两端 `MainApplication.kt` 注册同一包。它们不读取钱包签名秘密或提供交易工具；实际平台覆盖见 [联调记录](progress/evidence/wallet-ai-chat-2026-10-13.md)。

| 模块         | 入口                                                                                                                                                          | 当前边界                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 节点进程     | `superfas-node/cmd/superfast-node/main.go`                                                                                                                    | 回环监听/生命周期，无链                                                                       |
| 运行事实     | `superfas-node/internal/runtime/service.go`                                                                                                                   | PID/时间/平台；实例 ID 不是持久身份                                                           |
| 只读 HTTP    | `superfas-node/internal/api/server.go`                                                                                                                        | runtime/live/ready 和 Host/方法检查，无管理授权                                               |
| 唯一运行契约 | `contracts/runtime.v1.schema.json`、`scripts/generate-contracts.mjs`                                                                                          | Go/TS 生成与漂移；后续业务按冻结契约另增                                                      |
| 共享 SDK     | `packages/node-client/src/index.ts`、`packages/node-client/src/schema.ts`                                                                                     | 地址/格式/超时/取消；无链身份和证明。response.text 后大小检查不是流式硬内存上限               |
| 共享 UI      | `packages/wallet-ui/src/index.ts`、`packages/wallet-ui/src/ConnectionPanel.tsx`、`packages/wallet-ui/src/WalletHome.tsx`、`packages/wallet-ui/src/Button.tsx` | 原生壳/连接/实底/按压；无钱包领域或完整玻璃                                                   |
| 设计令牌     | `design-system/studio-material.ts`、`packages/wallet-ui/src/theme.ts`                                                                                         | Studio 基线；历史稿不混用                                                                     |
| 钱包         | `superfast-wallet/App.tsx`、`superfast-wallet/AGENTS.md`、`superfast-wallet/DESIGN.md`                                                                        | RN Android/iOS 壳；Android preview 安装与模拟器只读交互有分项证据，无密钥/资金业务            |
| 管理端       | `superfast-admin/App.tsx`、`superfast-admin/AGENTS.md`、`superfast-admin/DESIGN.md`                                                                           | RN Windows/Android/iOS 壳和两个工作区，无管理权限                                             |
| 门禁         | `scripts/check.mjs`、`scripts/source-check.mjs`、`scripts/dependency-check.mjs`、`.github/workflows/foundation.yml`                                           | 本机基础检查，安全独立；秘密模式不是完整审计                                                  |
| 行为测试     | `tests/node-client.test.cjs`、`tests/runtime-integration.test.cjs`、`superfas-node/internal/api/server_test.go`                                               | API/SDK 真实进程，不是 UI/链验收                                                              |
| 交接         | `AI_HANDOFF.md`、`docs/progress/current.json`、`scripts/handoff.mjs`                                                                                          | 定位与一致性，不证明业务正确                                                                  |
| F1 离线模型  | `tests/models/consensus/core.mjs`、`tests/models/consensus/recovery/core.mjs`、`tests/models/consensus/handoff/core.mjs`                                      | SafetyCore/Recovery/Handoff 有限状态工具，真实结果与中断分开；不是生产共识代码                |
| F2 离线编码  | `tests/protocol/encoding/codec.mjs`、`reference.py`、`interop.mjs`                                                                                            | 有界 Borsh 原语 Node 参考、Python 独立字节与差分核对；未接入客户端/真实通信                   |
| F2 Go 原语   | `superfas-node/internal/protocol/borsh/codec.go`、`fixture/`、`cmd/check/`、`scripts/verify-go-encoding.mjs`                                                  | Go 原生类型与有界字节候选，fixture 仅离线适配；Linux 分项见本批证据，未接入节点运行入口或 P2P |

## 目标职责（尚未实现，不是可导入路径）

冻结候选入口：`docs/protocol-freeze/manifest.json`（域/版本/摘要/未决/审查），F1 的 `consensus-state-machine.md`、`consensus-model-spec.md` 与 ADR 0003；F2 的 `docs/protocol-freeze/encoding-primitives.md` 限定原语子集。F1 有三类离线模型分项，F2 有参考代码与独立字节向量，完整冻结、生产共识及资金实现尚未完成。

F2 完整格式前置从 `docs/protocol-freeze/encoding-and-identity.md` 和 `encoding-and-identity.inventory.json` 接续：仅语义/来源/缺口目录，30 个 P2P 名称、F1 九行与全部未定义 wire 状态。不要把它作为生产 schema 或因文件存在跳过独立/专业审查。

`superfas-node/internal/protocol/contextwire/` 与 `docs/protocol-freeze/encoding-layouts-v1.md` 是随后提出的固定上下文/三个 preimage 候选；`tests/vectors/encoding/` 有独立 stdlib 字节资料。仅离线语法编码，没有 hash/签名/证书或运行入口，独立/专业审查未完成。

`superfas-node/internal/protocol/contextid/` 与 `docs/protocol-freeze/consensus-identity-v1.md` 另提出三命题 SHA256 ID 和 COMMIT→PREPARE 精确关联候选；它复用固定 contextwire，不改变该包或旧 F1。对应 10 hash/4 link 固定资料与 Python 事实位于 `tests/vectors/encoding/context-ids-v0.1.json`、`context_ids_reference.py`。ID/关联不认证签名、证书或资金，独立/专业审查未完成。

`superfas-node/internal/protocol/quorumbitmap/` 与 `docs/protocol-freeze/complete-message-layouts.md` 仅提出证书签名者位图/完整集合分母与精确权重算术子集；该文档尚无完整消息布局。固定 byte/integer 资料与 Python 参考位于 `tests/vectors/encoding/quorum-bitmap-v0.1.json`、`quorum_bitmap_reference.py`。Snapshot 不认证历史集合/权益来源，权重条件不验证 BLS/QC/最终性，独立/专业审查未完成。

`docs/protocol-freeze/bls-suite-v1.md`、`complete-certificates.md` 与 `certificate-validation-contract.json` 是套件/证书布局和验证前置的集中工作稿；`scripts/check-certificate-contract.mjs`、`tests/protocol/certificate-contract.test.mjs` 仅核对材料与拒绝遗漏/伪造批准。全部真实 BLS/点/PoP/证书 byte/native 案例仍 not_run，没有实现密码学或生产证书入口。

后续 `tests/protocol/bls-point-candidate/` 是单独 Go 测试模块，使用锁定的 gnark-crypto 评估严格 G1/G2 压缩点解析；28 固定点资料、独立 Python 曲线/阶事实及 Linux 原生运行已通过。此项不执行 PoP/验签/证书，不改变节点依赖。完整验证契约的 48 案例和专业审查仍未通过。入口见 `docs/protocol-freeze/bls-native-validation.md`。

`superfas-node/internal/protocol/contextstream/` 将既有三个 contextwire 对象用于有界流收发，参考 sol 的长度检查、完整读写和双向操作隔离。已验证真实 net.Pipe 字节、并发写入、半包/取消与终止连接；尚未接入节点监听器，没有网络认证、加密或共识票权。候选规则见 `docs/protocol-freeze/context-stream-v1.md`。此包随节点 `go vet/test ./...` 检查，点模块由根 check 的 Linux 分支独立检查；CI 配置不代表远程运行结果。

`tests/protocol/bls-point-candidate/verify/` 后续提供真实标准 PoP 与同消息聚合验签，必须先得到私有 PoP 已核验的 key；不含签名或 KeyGen API。`superfas-node/internal/protocol/certwire/` 提供完整 QC1/QC2/TC 字节编解码和 QC2 关联，返回类型均为 Unverified。`tests/protocol/certificate-interop/` 是隔离本地替换模块，组合字节、完整分母、选中 key PoP 与两个阶段的原始消息验签，输入的测试快照仍不具历史权威。独立 py_ecc 固定资料见 `tests/vectors/cryptography/bls/verify-v0.1.json`、`certificate-v0.1.json`，范围与实际平台见 `docs/protocol-freeze/bls-certificate-native.md` 和本批证据；不构成完整冻结或可运行链。

| 模块                     | 起点                   | 权威和依赖边界                         |
| ------------------------ | ---------------------- | -------------------------------------- |
| 编码/协议类型/签名域     | M0.04 规范，M1/M2 实现 | 不依赖 UI/网络/库，规范与向量决定      |
| KV/持久化/恢复           | M1.02                  | 独占库/窄读批次接口，不定票权与有效性  |
| transport/host/会话/P2P  | M1.03                  | 有界协议通信，不直接改余额             |
| 共识/安全投票            | M2.01                  | 纯状态机和持久化/签名边界，不读 UI/AI  |
| 执行编排/同步/承诺       | M2.01/M2.02            | 确定顺序/统一提交                      |
| 管理身份/服务控制        | M2.03                  | 公共 RPC/管理/资金分别授权             |
| 钱包密钥/安全存储        | M2.03                  | 共用领域/平台适配，秘密不出安全模块    |
| 交易准备/确认/任务       | M3.01                  | admin 复用，确认绑定内容摘要           |
| APP Agent/API            | M3.02 随业务扩展       | 工具和参数有界，无直接签名权限         |
| 账户/费用/PoS/治理       | M3/M4/M5               | 节点确定整数账本，单一权威             |
| SuperEVM                 | M6                     | 统一资源提交，不直写 Core 内账         |
| SuperCore 现货/跨层/永续 | M7/M8                  | 统一资产/原子边界，不在执行中联网取价  |
| 聊天/记忆/备份           | M3 任务基础，M9 收口   | 来源/版本/删除；秘密另管，恢复不自动签 |

正式路径按对应 ADR 落定后回填，不一次创建全部空框架。

## 最小阅读路线

- 冻结：NEXT_TASK 指定冻结域 + protocol-v1 相关章节 + 对应基线；无需扫描全部代码。
- 服务修复：runtime schema → service/server/main → API/SDK 测试。
- 连接：SDK schema/index → ConnectionPanel → 两端 App；平台问题再读构建配置。
- UI：子目录 AGENTS/DESIGN → Studio/按钮规范 → 共用 UI/该端 App；旧稿仅追溯时读。
- sol：迁移清单/存储和 P2P 基线 → 核对参考摘要 → 对应代码/必要调用链，旧网不启动。
- 业务：工作包/规范/schema → 目标领域与测试。变化/故障按依赖扩大阅读，不默认全仓扫描。

## 2026-10-12 身份、唯一权益与钱包确认候选

- `superfas-node/internal/protocol/keyidentity/`：网络域分离指纹/keyID、固定声明与严格Ed25519公开点/签名；不批准注册/历史。
- `superfas-node/internal/protocol/stakeview/`：唯一positionID及共识/治理分别聚合、完整分母和未经认证的快照候选。
- `tests/protocol/identity-stake-interop/`：隔离PoP/声明/keyID/权益及两阶段完整证书组合，无运行链权限。
- `packages/wallet-ui/src/authorization.ts`：共享逐笔确认前置，原始字节绑定/单次消费/后台过期失效；未接UI或真实签名。
- `docs/protocol-freeze/identity-stake-wallet-integration.md`、各新候选规范及`docs/progress/evidence/identity-wallet-2026-10-12.md`：准确接受与剩余范围。

## 2026-10-12 同步文件日志候选

- `superfas-node/internal/protocol/durablelog/`：本机Linux同步append-only/file+directory Sync/同inode flock/严格重放/私有receipt；复制handle共用状态，Android及其他目标Unsupported。
- `tests/vectors/storage/durable-log-v0.1.json` / `durable_log_reference.py`：独立固定Borsh/hash/资源与完整prefix盲点。
- `docs/protocol-freeze/durable-log-candidate.md` / `docs/progress/evidence/f7-durable-2026-10-12.md`：实际rootfs进程恢复/字节及I/O注入边界，未实现生产DB/antirollback/HALTED/签名器。

## 2026-10-12 完整安全记录候选

- `superfas-node/internal/protocol/safetyrecord/`：严格Bind/完整原始Intent/Halt；全零字段仅语法，不认证网络/权益。
- `superfas-node/internal/protocol/safetylog/`：固定key/完整Context、真实同步append、独立phase/view唯一、EXIT记录floor、显式Halt重开保留；无Safe1/锁/outbox/签名许可。
- `tests/vectors/storage/safety-record-v0.1.json` / `safety_record_reference.py`：独立记录字节、semantic transcript、精确文件frame与prefix约束；nil/stale完整回滚为已知检测盲点。
- `docs/protocol-freeze/safety-log-candidate.md` / `docs/progress/evidence/f7-safetylog-2026-10-12.md`：Linux24功能+1helper/145PASS与3实际ACK后SIGKILL，完整恢复/可信新鲜性/fencing/mobile/资金/专业仍未完成。

## 2026-10-12 F3–F5 集中规则候选

- `docs/protocol-freeze/accounts-transactions-v1.md` / `accounts-transactions.inventory.json`：账户/关闭/nonce/费用分层、交易准备及真实原生签名前置；wire与金额/签名/EVM差异未冻结。
- `pos-lifecycle-v1.md` / `pos-lifecycle.inventory.json`：唯一本金、owner治理/validator共识分离、注册/生效/退出/责任/准入/经济；实质资格/比例/函数与历史尚未定案。
- `governance-upgrades-v1.md` / `governance-upgrades.inventory.json`：固定快照/一次票/结束全退款/高度计划；释放后快照本金锁与并行冲突resolver保持阻断。
- `ledger-domain-integration.md`：LD01–06资金权利与原子应用/高度衔接，RefundCredit单份与安全自动入账，非真实执行器。
- `scripts/check-ledger-rule-candidates.mjs` / `tests/protocol/ledger-rule-candidates.test.mjs`：严格资料/同域路径/ID/状态引用/显式not_run门禁，ready/businessAllowed false；不解析wire/执行账本。
- `docs/progress/evidence/f3-f5-rules-2026-10-12.md`：首28/修订30材料负例与三份交叉工程审查，所有业务/模型/原生/专业未完成。

## 2026-10-12 F6/F8 与报价算术候选

- `superfas-node/internal/protocol/quotemedian/`：纯unverified stakeweighted median区间、position/report去重、委托合并、精确大整数和仅工具budget；没有链上行情或资格认证。
- `tests/vectors/oracle/weighted-median-v0.1.json` / `weighted_median_reference.py`：独立stdlib19固定事实与8手工锚点，实际source/runtime来源及Linux7top32PASS见证据。
- `docs/protocol-freeze/supercore-market-rules.md` / `market-rules.inventory.json`、`superevm-compatibility-rules.md` / `evm-rules.inventory.json`：市场/现货永续/Oracle/EVM兼容集中draft，风险/经济/全部wire未闭合。
- `wallet-admin-agent-rules.md` / `client-rules.inventory.json`、`execution-wallet-integration.md`：设备签名/逐笔权限/任务未知恢复/admin与AI/备份边界，真实原生尚未实现。
- `scripts/check-execution-client-candidates.mjs`：分组材料/固定规范引用/全部not_run+blocking门禁，无资金权限；根check/Ubuntu配置纳入新包和材料。
- `docs/progress/evidence/f6-f8-2026-10-12.md`：原格式范围失败保留、修订actual10cmd0、独立跨作者审查及26blocking/27业务not_run，非完整冻结。

## 2026-10-12 Hyperliquid 公共行情前置

- `superfas-node/internal/sources/hyperliquid/`：公共metaAndAssetCtxs/只选oraclePx、严格完整JSON与HTTP/TLS预算/取消，无报告签名或链价格权限。
- `superfas-node/internal/sources/pricequantum/`：ASCII正十进制精确uint256工具换算，256byte/18decimal budget，无float/舍入/协议单位选择。
- `tests/vectors/oracle/price-quantum-v0.1.json` / `price_quantum_reference.py`：独立22case，初raw与完整snapshot/provider保存；Linux当前decimal6top67与HTTP9top41PASS。
- `docs/protocol-freeze/hyperliquid-collector-candidate.md` / `docs/progress/evidence/hyperliquid-collector-2026-10-12.md`：保留format/provenance/fixture timeout三阶段失败，修复只重跑改变的HTTP包；完整认证报价与节点钱包资金仍未完成。

## 2026-10-12 完整报价声明前置

- `superfas-node/internal/protocol/quotewire/`：严格完整unsigned Borsh preimage/ReportID，新SFQUOTE1用途域，None533/Some541，所有网络/市场/轮次/nonce/快照/key/单位/来源时间绑定；不是AcceptedReport或签名suite。
- `tests/vectors/oracle/quote-report-v0.1.json` / `quote_report_reference.py`：独立73fixed字节/ID/错误事实，初完整snapshot与同次provider来源；新Linux7top106PASS见本批证据。
- `docs/protocol-freeze/quote-report-candidate.md` / `docs/progress/evidence/quote-report-2026-10-12.md`：明确LE/BE转换、None不能冒充source时间、承诺不提供DA、完整报告资格和链生效仍blocked。

## 2026-10-12 完整报价密码学匹配候选

- `tests/protocol/quote-proof-candidate/`：独立module复用opaque PoP key/旧MinPK POP与quotewire，完整raw匹配+新SFQKEY01网络/version/key名字、私有复制Match；不是市场注册/Accept/ValidPrice。
- `tests/vectors/oracle/quote-proof-v0.1.json` / `quote_proof_reference.py`：独立2PoP/8keynames/64cases(6+/58-)及cachedpy_ecc130实际加载文件11dist；初63与只1supp历史完整。
- `docs/protocol-freeze/quote-proof-candidate.md` / `docs/progress/evidence/quote-proof-2026-10-12.md`：真实Linux5top77/20source关联，node依赖不变，生产suite/权威历史与链价格/钱包资金未完成。

## 2026-10-12 声明报价集合分析候选

- `tests/protocol/quote-set-candidate/`：独立module，opaque真实Match核scope/key/source/资格假设、全positionID唯一、三given总量及规范报告引用，复用旧median区间。不提供真实资格/快照/有效价。
- `tests/vectors/oracle/quote-set-v0.1.json` / `quote_set_reference.py`：独立60cases13+/47-/9raw2PoP/12整数anchors，实际runtime/exe/130providers11dist。
- `docs/protocol-freeze/quote-set-candidate.md` / `docs/progress/evidence/quote-set-2026-10-12.md`：Linux6top78、25source/raw/ELF关联与两原稿保存；未接节点/钱包，完整冻结和专业原生仍未完成。

## 2026-10-12 原生账户未签完整声明

- `superfas-node/internal/protocol/accountwire/`：SFTXPRE1完整原生转账317byte/关闭285byte严格codec，网络/规则/账户/nonce代际/高/费用/目标全字段；Close隐藏金额拒绝、nil/zero失败，不是签名/TxID/账本。
- `tests/vectors/transactions/account-wire-v0.1.json` / `account_wire_reference.py`：87独立分支63decode24encode/12正75拒绝，4完整16字段声明/6literalanchors；初源与pre-Go修订保留。
- `docs/protocol-freeze/account-wire-candidate.md` / `docs/progress/evidence/account-wire-2026-10-12.md`：Linux4top107/12source/raw/ELF/runtime及跨作者审查，完整签名/账户费用/原生资金专业未完成。

## 2026-10-12 钱包共用账户声明codec

- `packages/wallet-ui/src/accountIntent.ts`：共享entry导出给wallet/admin，完整317/285、16field、5u64canonicaldecimal/LE256格式与hostintrinsic复制；unsigned syntax，不authorizer/sign/hash/RPC。
- `tests/wallet-account-codec.test.cjs` / `tests/vectors/transactions/wallet-account-host-v0.1.json` / `wallet_account_host_reference.py`：旧87+4仅用于newTS，新160host29正131拒、actualJSobjects/1204prefix，RNBabelNode7top302PASS。
- `docs/protocol-freeze/wallet-account-codec-candidate.md` / `docs/progress/evidence/wallet-account-codec-2026-10-12.md`：HBC98compiler-only、15source/raw/compiled/runtime关联；无设备资金/新APK/专业。

## 2026-10-12 Android Hermes 账户codec诊断

- `tests/native/wallet-account-codec/runner.ts` / `index.js`：仅独立诊断入口，真实Android16 Hermes327PASS/251固定facts/1204prefix/24190assertions，5不支持特性不计通过；不接产品资金。
- `scripts/prepare-account-codec-diagnostic.mjs`：全新ignored overlay，独立AppId/公有debugkey/离线已有工具，Gradle/CLI/Metro根一致、原件不改。
- `docs/protocol-freeze/android-account-codec-validation.md` / `docs/progress/evidence/android-account-codec-2026-10-12.md`：实际APK/HBC/安装字节/PID日志/sourceMap及失败修订；Windows取消、专业/全协议/资金前置不降低。

## 2026-10-12–13 账户完整签名恢复候选

- `tests/protocol/account-proof-candidate`：独立mod/provider锁，完整envelope→strict raw→low-s真实恢复→sender控制匹配，opaqueMatch/失败零/复制；无Sign或生产资金入口。
- `tests/vectors/transactions/account-proof-v0.1.json` / `account_proof_reference.py`：独立py_ecc+stdlibKeccak固定70事实、4完整/16篡改/6literalanchors，初gen与正式replay分开。
- `docs/protocol-freeze/account-proof-candidate.md` / `docs/progress/evidence/account-proof-2026-10-12.md`：Linux7top85/1528prefix/13cmd0及源/provider/ELF/原始流关联；生产签名/设备/真实账户与完整专业冻结不由本项通过。

## 2026-10-13 共享账户声明核对

- `packages/wallet-ui/src/accountReview.ts`：连接严格raw解码→完整17详情/三本地carrier→七scope核对与review/inspect失效，四方法接口无资金许可；两产品共享导出，尚未接产品交易页面。
- `tests/wallet-account-review.test.cjs`、`tests/native/wallet-account-review`：只验证新消费者，RNBabelNode76/76及Android16x86_64Hermes14/14/275assertions/4fullfacts。
- `docs/protocol-freeze/account-declaration-review.md`、`docs/progress/evidence/account-declaration-review-2026-10-13.md`：新draft边界、实际源码/APK/HBC/map/PID关联和两次失败修复保留；可信账户/模拟/设备签名未完成。

## 2026-10-13 原生账户给定状态计划

- `superfas-node/internal/protocol/accountplan`：完整raw/scope/nonce代际/资源费用/M与宽守恒预计算；opaque候选/复制/失败零，无Apply/Commit/签名或可信状态。
- `tests/vectors/transactions/account-plan-v0.1.json` / `account_plan_reference.py`：独立stdlib75计划+16分类/9literal、8拒绝优先序资料，生成与固定重放分开；Linux新消费者4top111PASS。
- `docs/protocol-freeze/account-plan-candidate.md` / `docs/progress/evidence/account-plan-2026-10-13.md`：候选完整适用边界、实际源/SDK/ELF/Python阶段和静态工程审查；真实原子账本/账户证明/秘密签名仍未完成。

## 2026-10-13 EVM账户序列主要方向材料

- `docs/protocol-freeze/account-sequence-choices.md` / `.inventory.json`：A共同序列/本链代际封装与B独立序列/raw兼容的资金授权寿命与工具取舍；selected/humanDecision null，8逻辑场景not_run，不是执行器/资金规则。
- `docs/progress/evidence/account-sequence-choices-2026-10-13.md` / `source-review`：历史比较阶段6源14静态属性及两官方EIP字段核对，专业false；用户随后已选择A，最新依据为ADR0005/user-decision，相关执行入口仍未完成。

## 2026-10-13 共享原生核对生命周期

- `packages/wallet-ui/src/accountReviewLifecycle.ts` / `accountReviewNative.ts`：复用旧声明核对，连接固定RN AppState/Android blur-focus和直接JSI单调时钟；TTL/重入/清理/销毁拒绝，公开四方法，无本笔签名或资金能力。
- `tests/wallet-account-review-lifecycle.test.cjs` / `tests/native/wallet-account-review-lifecycle`：新消费者Node65/65，实际Android16x86_64/Hermes同PID原生时钟/后台/通知栏焦点/触摸销毁及返回不复活，117断言/13事件/0错误。
- `docs/protocol-freeze/native-account-review-lifecycle.md` / `docs/progress/evidence/native-review-lifecycle-2026-10-13.md`：独立APK/安装字节/maps/PID/日志同源、三次真实失败和修复/同进程接续保留；产品可信状态、设备签名/资金及完整冻结仍未完成。

`superfas-node/internal/protocol/accountledger/`复用accountplan的隔离内存事务候选，owner/core opaque准备、原始raw/revision重算、一锁一次发布账户/累计费用/永久序列/代际。节点专属交付与Windows/Linux46和Py13场景43事实经独立源码/证据关联见`docs/progress/evidence/account-ledger-integration-2026-10-13.md`。没有可信链/耐久/RPC/签名或钱包资金接线；Snapshot并发取样保证/race另待，普通并发句柄测试不代替这些项。

`packages/wallet-ui/src/accountProjection.ts`与内部`accountAmounts.ts`是未认证给定账户状态的纯精确计算器；共享index供wallet/admin复用，完整raw/费用/M/nonce代际与固定节点Plan资料一致，冻结值副本无Apply/Commit/Sign。新Node202/202和真实AndroidHermes100/100、10529断言/APK/maps/PID关联及误判纠正见`docs/progress/evidence/wallet-account-projection-2026-10-13.md`。没有真实账户RPC、可信模拟或资金UI/签名接线。

`packages/wallet-ui/src/accountProjectionReview.ts`复用严格codec/精确计算和旧native生命周期，privately绑定完整raw/source/592投影到955/923的display/account/calculation carrier；epoch和child共同失效，只有review/inspect/invalidate/dispose。固定RN入口`accountProjectionReviewNative.ts`从共享index供wallet/admin复用，不接受callerclock/前台。新Node110/actualHermes78/PID6452/精确EXPIRED及source/packagedartifact记录见`docs/progress/evidence/account-projection-review-2026-10-13.md`。无可信状态/模拟或签名许可，新组合真实HOME/blur另待。

`tests/native/vault-envelope/` 是本地 SFVAULT1 密文结构的独立 C 候选，165 字节 AAD、固定长度和拒绝顺序、自有值拷贝与完整失败零输出；`fixtures.cjs` 将独立公开资料接入 C 并核对完整实际结果。`tests/vectors/wallet/vault_envelope_reference.py` 与 `vault-envelope-v0.1.json` 提供独立 47 项结构事实，Android x86_64 实际 47/224/0，ARM64 仅构建。没有 AEAD、Keystore、秘密恢复或资金授权。集中原生保管要求见 `docs/protocol-freeze/wallet-native-custody-candidate.md`，用户已选择 ADR0006 的恢复地址方向 A，原话及限定范围见 `docs/progress/evidence/wallet-key-profile-decision-2026-10-13.md`；容器实际边界仍见 `docs/progress/evidence/wallet-native-custody-2026-10-13.md`。

`native/wallet-custody/android/` 提供包内 `AndroidVaultKeys` 候选：真实 Keyguard、固定16字节 ID/alias、每操作认证 AES256/GCM系统钥匙及 KeyInfo/CryptoObject准备。旧模拟器结果见 `docs/progress/evidence/android-vault-key-2026-10-13.md`。2026-10-15 新增 `VaultAeadOperation`/`AndroidVaultAead`，固定AAD/nonce/长度与真实Cipher，一次完成、取消/过期/时钟回退拒绝及缓冲清理；JDK和实体11785d69 shell软件Cipher各14组通过，真机安全锁缺失拒绝创建/打开。AppUID测试安装被设备拒绝，系统认证正路径仍未测，不授资金许可。新契约及证据见 `docs/protocol-freeze/android-vault-aead-candidate.md`、`docs/progress/evidence/custody-device-2026-10-15.md`。

`packages/wallet-ui/src/transactionDelivery.ts` 是共享已签交易任务步骤的提交/查询/恢复编排候选：复用已有完整 envelope/raw 解码，先耐久保存原字节与发送意图，恢复先查同 txID，ACK 不作为最终结果，原字节最多三次发送；最终 proof 每次恢复重新交可信适配器核验。`tests/wallet-transaction-delivery.test.cjs` 是独立消费场景，宿主脚本/文件验证不替代真实链与 Android journal。契约见 `docs/protocol-freeze/transaction-delivery-candidate.md`，证据见 `docs/progress/evidence/transaction-delivery-2026-10-13.md`。执行器没有签名入口，生产原生存储、认证回执适配及产品任务页面仍未接入。


## 2026-10-13 Android 原生任务日志前置

`native/wallet-task-journal/` 实现固定ID的完整文件/CAS、独立flock、UID/mode/单链接检查以及文件和目录同步；`tests/native/task-journal/`、`tests/vectors/wallet/task-journal-v0.1.json` 为独立公开消费者。Android双ABI编译；实际x86 shellUID全套126中120通过、6硬链接样本相关失败，新probe三EACCES/真实guard not_run。并发和ACK后kill重开仅为分项；APP/noBackup/JNI、严格任务记录/修订桥接、最终probe独立证据审查及资金未完成。见 `docs/progress/evidence/native-task-journal-2026-10-13.md`。


## 2026-10-14 严格任务日志与转账接线主线

`packages/wallet-ui/src/deliveryJournal.ts` 复用transactionDelivery记录校验，固定任务/步骤/原生修订和完整ASCII资料，未知ACK停止，签名原字节不可替换、取消不可解除或增加次数；两新消费者61+1、独立审查not_run。尚无JNI/APP/native实际端口或资金。见 `docs/progress/evidence/delivery-journal-adapter-2026-10-14.md`。用户再次指出钱包与节点未闭环，实际node启动与产品缺项/六步验收集中在 `docs/wallet-transfer-integration.md`，后续按转账功能接线及阶段前置推进。


## 2026-10-14 节点账户真实日志与恢复

`superfas-node/internal/protocol/accountjournal` 复用旧账户store与durablelog，固定完整给定bootstrap身份，在shadow完成预计算后实际追加，成功后一次发布；提供重复raw拒绝、完整重开恢复和本地耐久视图。实际Linux文件/竞争/child ACK后强杀恢复与独立审查见 `docs/progress/evidence/account-journal-2026-10-14.md`。该模块尚未接生产main/API、签名、可信链或共识最终性；钱包转账及验证者/质押/委托/退押/领奖仍未交付。前两日志批已补独立工程证据审查，JNI/APP与实际hardlink guard仍未完成。


## 2026-10-14 完整已签账户单日志提交

`tests/protocol/account-signed-journal-candidate` 复用旧proof/executor与原底层日志，完整signed envelope/候选TxID到账务shadow→实际单日志→一次发布、重开重新验签/严格重放。根新纯 `accountjournal.DevelopmentBootstrapID` 复用原规范身份，旧行为保持。新Linux完整query/state/竞争/guard/child41强杀恢复和独立审查见 `docs/progress/evidence/signed-account-journal-2026-10-14.md`；Foundation有新Linux CI步，远程未跑。main/RPC、可信状态/共识/PoS与设备签名仍未接，沿transfer-integration按阶段推进。


## 2026-10-14 F1 条件性响应窗口

`tests/models/consensus/pacemaker/window.mjs` 给定全集合/响应子集/有效leg/本地预算与进入年龄，计算规范整数deadline、两阶段及时票权和强窗口条件；第四legQC2/第五leg迟DECIDE分开。完整独立报告事实与新Node消费者、有限静态及实际关联见 `docs/progress/evidence/pacemaker-window-2026-10-14.md`。模型authority none，未验TC/Safe1/隐藏锁/增长/GST/完整活性，也没有节点签票/网络实现；旧F1与旧套件保持。


## 2026-10-14 共识七字段给定域绑定

当前F1候选v0.1.2显式包含完整chainID，与F2旧布局协调。`superfas-node/internal/protocol/contextbinding` 复用旧codec/ID，严格检查三命题给定七字段、COMMIT对应PREPARE，并提供复制的未认证数据投影。独立新事实/Linux消费者和当前规范修订关联见 `docs/progress/evidence/consensus-context-binding-2026-10-14.md`；不认证历史网络、成员、签名、QC/TC/锁或最终性，旧模型与原版本结果保持，未接入main/RPC/资金。


## 2026-10-14 TC 本地耐久 floor 组合

`tests/protocol/timeout-journal-candidate` 复用既有BLS PoP/EXIT共同签名、certwire/contextbinding/fullW与durablelog，实现完整TC密码学匹配后才实际追加/发布单调floor，重开每记录再验、完整固定bootstrap namespace及ACK后强杀恢复。见 `docs/progress/evidence/timeout-entry-journal-2026-10-14.md`。给定历史/权益仍未认证，记录收到TC不是本机EXIT拟签；没有锁/Safe1/完整viewentry/同映像恢复/签票/最终性/链或钱包资金接口，旧source/models保持。


## 2026-10-14 同文件收到的共识证明映像

`tests/protocol/timeout-journal-candidate/proof_journal.go`、`proof_codec.go` 将 received TC 的本地单调floor与最高QC1观察、已实际接受view第一proof及不同ID双proof terminal放在同一实际durablelog；完整BLS/七域/全W、精确ACK/hash后发布与全文件重放。独立资料、新Linux过滤consumer和工程关联见 `docs/progress/evidence/consensus-proof-image-2026-10-14.md`。它不是协议锁/ValidQC/Safe1或完整view-entry；无ownEXIT/签票、历史或区块认证、最终性/生产链或钱包资金。旧369候选来源/旧同版行为保持。


## 2026-10-14 Android Java/JNI 任务日志宿主

`native/wallet-task-journal/android/` 将旧 C load/CAS 接入 trusted credential Context 的 noBackup 固定0700子目录；canonical框架路径、O_PATH/NOFOLLOW、父目录sync、immutable五字段与未知写停用。`tests/native/task-journal-jni/` 提供公开无Activity probe及现有SDK构建。实际双ABI编译、独立APPUID10224新16组/真实ACK强杀重开与原审计失败关联纠正见 `docs/progress/evidence/android-journal-host-2026-10-14.md`。严格financial DeliveryRecord/5→4 RN端口、钱包/admin实际UID与产品集成、hardlink guards、秘密/认证/签名/可信链资金和专业/全冻结仍未完成；旧C/shared adapter及旧377候选源保持。


## 2026-10-14 Android RN 已签任务日志传输

`native/wallet-delivery/android/` 的共用有界异步module直接引用旧Java/JNI/C；两Android工程登记同一包。`packages/wallet-ui/src/deliveryJournalAndroid.ts` 捕获版本/方法/this并精确five→four，复用旧strict记录与未知CAS停止。新Node45仅scripted，两实际offline x86_64 APK/Hermes source map/DEX/同JNI关联见 `docs/progress/evidence/android-delivery-bridge-2026-10-14.md`。实际RNHermes/两产品UID/native金融、hardlink及创建导入/认证/签名/可信链资金未验收；nativeglobalSTOPPED恢复需要新module/runtime而非单纯新JSfactory。旧388候选与旧core保持。


## 2026-10-14 真实 RN 日志端口失败定位

`tests/native/task-journal-rn/` 的同产品公开consumer/临时-I入口与scopedCI已构建两端；钱包真实UID10222/Hermes98初9/10及受影响inputs证实NUL桥截断，完整ACK mismatch停止。完整公开CRC文件/正常APK恢复见 `docs/progress/evidence/android-rn-journal-runtime-2026-10-14.md`。下一批修安全表示；旧406不变，admin/强杀重开/原生金融/资金与完整冻结仍未通过。


## 2026-10-14 RN journal protocol2 字节修复

共享NativeModule仅loadBytes/compareAndSwapBytes，原生数值数组拒绝与ownedtuple复制后使用旧host/JNI/C，TS捕获同端口及严格完整ACK。两产品x86 UID32有限组、ACK后强杀重开、currentnormal已过；8原artifact明确升0.2/1new doc/407未改，见 `docs/progress/evidence/android-rn-journal-bytes-2026-10-14.md`。原NUL失败保留；native金融、unknown故障/其他平台/秘密可信链资金仍未完成。
