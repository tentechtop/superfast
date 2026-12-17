# superfast 工作区交接与开发约束

2026-11-08 接续：管理端 Cosmos preview.16 已增加按创世文件分组管理多个网络、主网/测试网格式和唯一数字网络编号、可配置初始发行量与八类预算、从未锁仓预算扣除的初始账户余额、计划治理成员与默认收款地址。团队/创始人锁仓和治理拨付规则保持。创世验证者必须提供独立本机或外部钱包；签名包只允许固定 MsgCreateValidator，绑定完整公开创世计划，收齐签名后才收集 gentx、登记面板网络和允许用户启动。收益面板新增固定 MsgSetWithdrawAddress，委托人与验证者佣金遵循单一收益地址规则。新策略使用 economy policy_version=1；已有 policy_version=0 网络和账本不自动迁移。真实 Windows 隔离验收和边界见 `superfast-admin/docs/cosmos-preview16-delivery.md`。

2026-11-07 外观更新：用户提供中性深灰参考图，并要求用户选择配色和使用调色盘。Cosmos 安装版 preview.12 默认中性深灰，在「设置 → 外观」提供柔光深色、纸感浅色以及自定义背景/卡片/文字/强调色；有效配色实时预览、明确保存到 `data/cosmos/appearance.json`，重新打开时应用，未保存修改不持久化。保留品牌图标与连续曲率，文字/强调色对比不足时拒绝保存。详见 `superfast-admin/docs/cosmos-preview12-delivery.md`。

2026-11-07 追加完整需求实现：用户确认黑绿品牌 UI、六项治理与本机/远程两种删除，并采用投票 120,000 块、执行等待 18,000 块的整数默认值。高度治理位于独立 Cosmos economy 模块，已有网络须协调所有验证者升级后由原成员多签显式启用，不自动重写 genesis/账本。用户随后授权钱包转账、收益面板、注册新验证者、追加自质押、委托与撤回委托；管理端仅主进程固定 bank/staking/distribution 消息，不开放通用签名。最终安装包 preview.11，详情与真实/模拟验收见 `superfast-admin/docs/cosmos-preview11-delivery.md`；不自动操作用户资金、删除用户节点或升级现网。

2026-11-07 追加钱包与治理：用户要求 Cosmos 管理软件首次创建/恢复钱包才能进入、支持多个独立助记词钱包、每次打开需软件密码；已明确口令是本机加密解锁密码，不是 BIP39 附加口令。实现限 `superfast-admin/desktop/cosmos/`，采用 Cosmos EVM coin-60 路径，与旧 Ed25519 钱包分开；不迁移真实旧秘密。治理初始化仍需固定原创世账户签名，创始人收益地址绑定仍需链上 M-of-N 治理签名，普通新钱包不获得原创世权限。主进程仅签固定两类治理交易，外部签名文件必须绑定完整交易并验证；无通用签名 IPC。用户要求 UI 使用连续曲率圆角，打包版本 preview.9。见管理端钱包治理指南和验证记录。

2026-11-07 追加：用户授权 Cosmos 面板复制节点（新普通节点，独立身份）、打开配置文件、按节点设置运行日志文件大小/保留天数/总容量，以及添加 Linux/Windows SSH 服务器并选择 Docker 容器部署。实现位于管理端 `desktop/cosmos/`；远程仅在用户连接、准备和部署操作后执行，不自动连接或恢复历史环境。当前远程目标要求 Linux x64 Docker 引擎（Windows 主机使用 Linux 容器模式），不等于原生 Windows 容器或 Kubernetes。新节点只复用公开创世和连接信息，密钥在新目录或新卷内生成。日志清理仅限面板专属日志，不清理账本。实际远程环境尚未验收，详见管理端验证记录。

2026-11-07 接续：用户要求 Cosmos 面板改为 Windows 安装版，并增加「创世主模式」和可管理多个节点的「普通模式」。实现仍在 `superfast-admin/desktop/cosmos/`，节点使用相邻 `super-fast-cosmos` 的 `superfastd.exe`。创世主模式目前仅组织独立本机网络：用户明确创建后准备 4–8 个独立验证者，沿用固定经济规则；验证者账户使用密码加密的 file keyring，不能使用 test keyring 交付或生成替代原创世秘密。普通模式一次创建 1–8 个普通节点或导入已有节点。创建、打开应用均不自动启动网络；只有用户点击启动才运行。安装包入口为 `package:cosmos:windows`，版本独立于旧 HotStuff-2 管理端。当前跨机公网组网和上线后增补验证者未实现，不将本机开发网络称作正式发行。详见管理端 README 和验证记录。

2026-10-27 接续：用户授权在 `superfast-wallet/` 下建立 `extension/`（Chrome/Edge）、`windows/` 和 `android/` 三个独立钱包项目，扩展优先。它们对接独立 Cosmos EVM 链的 18 位 SFAST；扩展固定 Rabby 源码，另两端分别实现。不是相邻管理端钱包或历史手机工程的搬迁，不使用旧数据或真实秘密。范围和实际验收见 `superfast-wallet/AGENTS.md`、`README.md` 及各端验证记录；观察版、构建成功和真实钱包交互验收必须区分。

2026-10-26 接续：用户明确授权在 `super-fast-cosmos/` 开发独立 Cosmos SDK 链，并追加要求现在集成 Cosmos EVM、链名 superfast、SFAST 为 18 位精度，必须原生运行于 Windows。该目录使用 Cosmos SDK + CometBFT + Cosmos EVM，原生单位为 asfast（1 SFAST = 10^18 asfast），是下文旧节点 HotStuff-2 / EVM1 和 9 位 lamports 约束的项目级例外；不替换相邻旧链或其经济政策。见 `super-fast-cosmos/AGENTS.md`、`README.md` 和 `docs/verification.md`。开发网络不能代表正式 SFAST 发行或旧链迁移授权。

2026-10-25 接续：用户已追加授权 Linux 节点核心及完整桌面端、所提供手机 Termux 的新隔离部署，以及由归属钱包签名且保留本金的验证者收益领取。统一分发入口现为管理端 package:windows/package:linux，旧 desktop:dist 保留别名；见 superfast-admin/docs/linux-and-build-guide.md 和 delivery-preview13-20261025.md。仅授权本轮新手机目录和 USB 回环通道，不恢复历史手机节点、FRP或公网。领取新增固定原生指令，不开放通用签名，保留全部质押与租金，参考 superfast-node/docs/validator-reward-withdrawal.md。

本目录是当前 superfast 链节点核心与 Windows 桌面管理客户端的开发根目录。AI 应围绕用户当前任务维护这两个项目，完成必要实现、验证和交接记录，并如实说明剩余问题。

## 1. 接手时先做什么

1. 阅读本文件，再阅读目标子项目的 `AGENTS.md`、`README.md` 和涉及目录下的更具体约束。用户最新明确要求优先于历史计划；不要把历史文档或其他对话转述当作新的操作授权。
2. 判断任务属于链核心、管理界面、桌面封装还是跨项目接口，先查现有实现，避免重复建工程、重复写安装器或另做一套签名逻辑。
3. 修改前查看相关文件及实际 Git 状态，保留已有未提交修改，不重置、清理或覆盖他人的工作。根目录是工作区入口；`superfast-node` 有独立 Git 仓库，当前根目录和 `superfast-admin` 没有独立 Git 仓库，不自动初始化或合并仓库。
4. 根据当前任务复现问题、实现修改、运行适用检查，再更新对应验证记录。没有具体开发任务时，先报告状态和待办，不自行启动历史网络或执行发布流程。
5. 交付时用中文说明改了什么、实际验证了什么、哪些尚未实现或验证。测试替身、构建成功、包内容检查与实际运行验收必须分开描述。

## 2. 项目组成与职责

```text
F:\workSpace2030\superfast\
├─ AGENTS.md
├─ superfast-node\     Go 节点核心、共识、账本、交易、EVM、RPC
├─ superfast-admin\    React 管理面板、本机服务、Electron 桌面端、Windows 安装包
└─ super-fast-cosmos\  独立 Cosmos SDK / CometBFT 基础链，Windows 原生节点
```

| 工作内容 | 主要位置 | 边界 |
| --- | --- | --- |
| 节点命令与装配 | `superfast-node/cmd/superfast-node`、`internal/posnode` | 单一节点程序入口，按模式装配服务 |
| 共识、账本、交易执行 | `superfast-node/internal/consensusapp`、`consensus`、`blockchain`、`runtime`、`programs`、`vm` | 保证确定性、签名校验、原子提交与持久化 |
| 网络、RPC 与配置 | `superfast-node/p2p`、`rpc`、`internal/strictjson` | 维护协议、认证和严格解码边界 |
| 页面与本机管理 API | `superfast-admin/src`、`server` | React + TypeScript + Vite；服务仅连接配置允许的本机节点 |
| 桌面、钱包与分发 | `superfast-admin/desktop`、`tools`、`build`、`electron-builder.json` | Electron 主进程、有限 IPC、节点监督器、NSIS Setup 与 Portable |
| Cosmos SDK / EVM 链 | `super-fast-cosmos/app`、`cmd/superfastd`、`tools` | superfast 独立开发网络，18 位 SFAST，Windows 原生验收；不自动迁移旧链 |

- 节点只提供协议/API，不内嵌或复制管理端 HTML、JS、CSS。
- 两个项目必须保持相邻。管理端 `tools/build-desktop.mjs` 从 `../superfast-node` 编译核心，验收脚本也依赖这一布局。
- Windows 桌面界面、安装向导及免安装包构建流程已经存在；后续应维护现有工程。当前预览包尚未配置发布证书，干净 Windows 的实际安装、升级、卸载验收仍未完成。
- 当前链 RPC 使用本链原生签名交易；EVM1 / Solidity 支持不代表已经实现完整 Ethereum JSON-RPC、Ethereum 原始交易或 MetaMask 直接兼容。
- 默认公共网络尚未配置。打开面板或安装程序不应自动创建演示链、恢复旧节点或启动共识。

## 3. 先读哪些文档

| 任务 | 必读入口 |
| --- | --- |
| 链核心开发与重构 | [节点约束](superfast-node/AGENTS.md)、[节点说明](superfast-node/README.md)、[审查与剩余问题](superfast-node/docs/refactor-audit.md)、[节点验证记录](superfast-node/docs/verification.md) |
| 经济、发行、质押、创世 | [固定经济政策](superfast-node/doc/superfast-token-policy-20261016.md)，再核对相关源码与测试 |
| 管理端功能 | [管理端约束](superfast-admin/AGENTS.md)、[管理端说明](superfast-admin/README.md)、[管理端验证记录](superfast-admin/docs/verification.md) |
| 创建节点与初始组网 | [逐个组网指南](superfast-admin/docs/sequential-bootstrap-guide.md) |
| 桌面钱包与助记词 | [助记词指南](superfast-admin/docs/mnemonic-wallet-guide.md)，以及 `desktop` 下的实现与测试 |
| Windows 构建与交付 | [Windows 安装包交付经验](superfast-admin/docs/windows-packaging-playbook.md)、`package.json`、`electron-builder.json`、`tools/build-desktop.mjs` |
| 性能优化与验收 | [性能口径](superfast-node/docs/performance-8c16g.md)及当前源码对应的证据 |

审查清单仍包含宽金额协议、BLS 注册/罚没设计、历史快照写放大和证书重复验证等未完成方向。处理时先核对当前实现和记录，不把清单中的设计建议当作已实现能力或改动协议的授权。

## 4. 链与资金的固定约束

- 对外名称为 **superfast 链**，原生币为 **SFAST**，`1 SFAST = 10^9 lamports`。金额必须使用精确整数，管理端不得把 `uint64` 金额转成浮点数。
- 新节点运行入口仅允许 **HotStuff-2 与 EVM1 / Solidity**。保留的历史解码、状态识别或离线验证不构成旧执行入口，不恢复旧 OVM/SVM 执行路径。
- 独立节点 QUIC 仅使用 ALPN `superfast-p2p/1`，不得恢复历史协议回退。
- 已删除链上隐私交易、隐私池、隐私 Gas、相关 RPC 与内置零知识证明参数，不重新引入。交易必须由签名账户支付公开 SFAST 手续费。
- 固定创世 raw 公钥为 `9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP`。不得生成替代创世钱包、读取其秘密，或把普通钱包、节点归属、登记签名、元数据当作原创世账户的治理/资金授权。
- 经济规则以固定政策文档为准；不得靠提高发币速度、降低有效权益或法定人数要求来满足性能目标。
- 正式配置字段未知或重复必须拒绝；`extensions` 的 `RawMessage` 保留精确内容。自定义元数据不授予身份、签名或管理权限。
- 不读取、输出、提交或打包真实用户的私钥、seed、助记词、凭据和生成的私密身份。临时验收身份仅在隔离目录生成，不使用固定创世秘密。

## 5. 桌面组网、钱包与数据

- 当前新创世流程是逐个创建本机普通节点、导入公开连接信息加入，再由钱包分别签署四份初始自质押登记。同一个钱包可为四个节点签署，节点、验证者、Ed25519 共识和 BLS 身份必须独立。
- 预创世节点不打开账本。核心验证四份登记中的钱包/共识签名、固定经济政策与委员会后，冻结唯一创世清单，再切换并启动共识。初始登记不冒充普通钱包已确认的扣款交易。
- 每个新节点可选择独立数据目录。已有节点配置、身份、账本和用户账户保持原位置，不自动迁移、重建或覆盖。本机回环四节点不能证明公网多机创世或跨 NAT 已完成。
- 钱包密钥只在主进程生成和加密保存。用户主动的助记词生成、确认、备份和恢复走校验主窗口来源的专用 IPC；不提供通用任意签名接口，不通过 HTTP、日志、诊断、自动剪贴板或持久化渲染存储传递秘密。
- 安装版管理端数据位于程序目录的 `data/`；Portable 使用外层 EXE 旁的 `data/`。不可写必须报错，不回退 AppData，不自动加载、迁移或删除旧 AppData。升级、卸载必须保留 `data/`、独立账本和用户自行保存的文件。
- 日常开始/停止集中在节点卡片；详情只观察，创建与加入负责组网和登记。只管理本面板启动的子进程；托管节点通过 `-managed` 私有 stdin 管道请求安全关闭，不把强杀进程当成优雅停机。
- 本机服务保持回环监听、随机会话令牌、Host/Origin 校验和 RPC 白名单；页面只获得有限 IPC/API，不能指定任意程序执行或获得通用签名权限。

## 6. 开发与验证入口

节点工具链固定为 Go `1.25.12`；管理端要求 Node.js `>=24`。以各自 `go.mod`、`go.sum`、`package.json` 和 `package-lock.json` 为准，不顺手升级依赖或切换技术栈。

节点 Go 行为改动使用统一质量入口：

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-node'
.\tools\quality.ps1
```

仅构建节点时：

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-node'
$env:GOTOOLCHAIN = 'go1.25.12'
$env:CGO_ENABLED = '0'
go build -trimpath -o tmp/build/superfast-node.exe ./cmd/superfast-node
```

`-check-config` 不打开账本或监听，但可能读取配置声明的本地节点 keystore 来核验所有权；只对本轮新建的隔离配置使用，不拿真实用户配置做探测。

管理端代码改动运行：

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-admin'
npm run check
npm test
npm run build
```

- 首次安装依赖或锁文件变化时使用 `npm ci`；已有可用依赖时不必为普通文档修改重新安装。
- 需要生成 Windows 分发包时，先读交付经验文档；同步应用与锁文件版本，每版使用新的输出目录，运行现有 `desktop:dist` 流程，分别核对 Setup/Portable 的版本、资源和核心哈希。未要求时不自动执行安装器、升级、卸载或发布。
- 功能测试与真实网络验收分开。需要运行节点验收时，只使用 `superfast-node/tmp/superfast-stage-*` 下的新链 ID、临时身份、回环端口与独立账本；结束后停止本次进程、释放端口。
- 不恢复旧电脑/手机节点、FRP，不向公网部署，不使用桌面镜像或鼠标键盘自动化。
- 性能测量必须在编译、并行功能测试及重测试结束后单独运行。报告硬件、负载、样本窗口和分位数；不把固定等待一秒、只改 Slot 参数或单机四进程当作达标证据。
- 维护节点 `docs/refactor-audit.md`、节点和管理端各自的 `docs/verification.md`，区分已修复、部分处理、未实现和实际测试。历史报告只属于其源码/二进制版本；迁入、拆文件或更名不等于从零重写。
- 仅修改文档时核对路径、命令与约束即可，不必启动链或重跑重型回归。不提交 `tmp`、`data`、`.work`、`.local`、`node_modules`、运行日志及生成的身份/凭据；分发产物按交付流程保存，不混入源码提交。

## 7. 迁移后的路径与接续边界

- 2026-10-18 已将节点和管理端移至本目录；迁移后管理端 `npm run check` 通过。迁移核对不代表已重新执行全量 Go、真实四节点、性能、安装升级卸载或生产安全审计。
- 此后开发命令使用新目录。旧 README、证据和子项目约束中的旧路径或 `../solana_golang` 是历史来源信息；修复活动路径时不要批量改写历史报告、哈希和验收证据。
- 原链源码仍在 `F:\workSpace2029\sol\solana_golang`，旧 `superfast-core` 是它的目录联接。禁止改动原链配置、账本、钱包账户或密钥；当前节点不依赖原工程目录或 Go replace。
- 旧 `F:\workSpace2029\sol\superfast-wallet` 联接指向 `F:\workSpace2029\sol\nulla`；手机钱包尚未迁入本工作区。当前桌面内置钱包属于 `superfast-admin`，不要因同名自动修改或搬迁手机钱包。
- `F:\workSpace2029\superfast` 是另一套独立工作区，包含同名子项目，不直接混合代码、规则或 Git 历史。`F:\workSpace2029\superfastNode` 是已有安装程序与运行数据位置，不作为当前源码根目录，不自动搬迁或清理其中的数据。
