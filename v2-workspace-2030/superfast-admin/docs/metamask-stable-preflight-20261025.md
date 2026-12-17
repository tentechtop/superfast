# 普通 MetaMask 接入：本地发布前验收，preview.16

2026-10-25，管理端 0.2.0-preview.16、Snap 0.1.1。已完成本地实现和分层验收，**普通 MetaMask 仍不能安装本候选**。没有注册 npm 组织、公开源码、发布 npm、提交目录表单或修改允许列表；本轮不公开发布。

## 实现与交付范围

- 普通入口使用 `npm:@superfast/native-wallet-snap` 精确版本 0.1.1；Flask 使用 local:http://localhost:8080，由用户显式选择。普通入口失败不会回退开发来源。未将“接入实现”写成“普通用户已可用”。
- EIP-6963 按普通 MetaMask/Flask 区分提供者，检查 clientVersion；连接、签名与事件监听使用同一个提供者。版本、禁用/阻断、账户、链身份或连接发生变化时拒绝签名/丢弃迟到结果；保留用户拒绝语义。
- 固定原生 Ed25519、派生、费用、整数和 HTTP/IPC 边界保持。Snap 不增加网络或任意签名权限。资产在本机伴随页面显示，未提供 MetaMask 资产主页/Keyring 多账户，也未增加 Ethereum RPC。
- Snap 新增有效 SVG、可读源码、说明与审核范围。npm tgz 包含自包含构建/测试输入和 npm-shrinkwrap；共享 codec 从唯一工作区实现生成并比对哈希，不维护第二套编码逻辑。工作区 private:true 保留，只有隔离的审核归档为 private:false；这不表示已获发布授权。
- 新增 snap:prepare / snap:preflight：严格核对版本、固定路径/来源、权限、清单/图标/bundle 聚合哈希和 npm 文件白名单；拒绝额外网络权限、来源、其他派生或注册表。公开发布门禁目前必须失败，不能把本地构建通过当成允许列表通过。

## 实际验证，不能互相替代

| 层级 | 已验证事实 |
| --- | --- |
| 普通适配器/界面 | 50 项 Node、39 项 DOM 通过，含 npm 固定版本、EIP-6963 选中提供者、错误钱包类型/重复提供者、禁用/版本错、拒绝无 local 回退、迟到签名丢弃，以及默认普通候选/显式 Flask 的界面检查。这些是替身回归 |
| npm 归档本地重建 | 最终 r2 tgz 解包后 npm ci --ignore-scripts、构建、官方 Snaps Jest 运行时通过，bundle 字节哈希与归档相同。固定 SDK 12.1.0 / CLI 8.4.1 / Jest 10.2.2，未换工具链 |
| 真实普通扩展 | 未修改官方 MetaMask 13.53.0 ZIP，独立随机合成钱包、正常沙箱 CFT 156.0.8078.47；真实隐私/连接界面后取到候选 npm tgz，明确返回 `The snap is not on the allowlist.`，wallet_getSnaps 没有本候选。这是预期阻塞，不是成功连接/签名 |
| 同归档 Flask 安装对照 | 未修改官方 Flask 13.50.0 在另一新 profile 中，经真实权限确认安装相同 npm tgz，返回 enabled=true、version=0.1.1。验证归档可安装，不声称普通版已获准 |
| 真实新链回归 | preview.16 前端及包内核心，Flask 本地模式 Snap 0.1.1：连接、1 lamport 转账最终确认、Reject、Lock/Unlock、实际站点撤权、重新授权全部通过；提交接口恰 1 次，付款 -5001、收款 +1、权威费用 5000 lamports；负面场景无额外提交或余额变化 |
| 分发 | Windows Setup/Portable、Linux x64/arm64 分别提取验包；两次统一门禁在 Windows 上执行 check/test/build，Linux 为跨平台构建和验包，不是本轮 Linux GUI/原生运行 |

npm 尚未公开发布。扩展测试仅拦截**候选包本身**的 npm HTTP 响应，返回本地精确 tgz；不是公共注册表已上线的证据。普通版策略及其独立签名从官方 `https://acl.execution.metamask.io/latest/` 原样下载，先由官方验证器按扩展原公钥校验，再回放相同字节，扩展自身校验保持。没有编辑允许列表、伪造批准或调用私有控制器。直接浏览器抓取策略曾不可用，失败记录保留；补齐原样签名回放后才把明确 allowlist 拒绝算为通过。

官方 MetaMask ZIP SHA-256：57a341a6fbb136cacbf812ddeb97a7757d39e4acb08197e49712fad44ed77ad0。策略 JSON：505f72e8d8ab726eaedb3c17ee5eb0592d706e6a4eaec8527cf200574cd7f798；签名文件：06a20b203fc7a3ffbd6816a2e26831fb7710a93c5ba1ebba207b60f41413396a。最终证据记录了对应归档哈希、公开权限响应、失败原因与清理。

## 安全预检与尚未处理的风险

官方文档列明：使用受保护权限的第三方 Snap 要进入允许列表；本包使用 snap_getBip32Entropy，还需要认可第三方审计，并提供被审代码与修复提交。公开源码、npm 发布、支持信息和逐版本批准也属外部前提。[官方允许列表要求](https://docs.metamask.io/snaps/how-to/get-allowlisted/)、[发布元数据规则](https://docs.metamask.io/snaps/how-to/publish-a-snap/)。

Snapper 0.19.1 官方仓库锁定提交 66ea3158b89039cfa2453c5021aa965985c9135c，未修改扫描器。npm 直接安装曾因上游 workspace: 依赖失败；用仓库原锁安装和 TypeScript 编译后执行静态扫描。为支持其文件匹配，将 codec .mjs 以**相同字节**复制为 .js，额外 tsconfig 只是扫描适配器。旧动态 origin 检查会假定 build/ 并启动 detached 服务，未运行；改由当前官方 SES 错误来源回归和真实扩展验证覆盖。其临时重解依赖审计另行用实际锁文件 npm audit 代替。

静态扫描剩 3 条：两条把同步地址双格式解析的预期 catch 误报为 Promise 拒绝，一条要求显式重复 strict:true 已包含的选项。已记录人工误报判断及依据，**不是独立审计方的关闭结论**。初始包含重解依赖的扫描输出也保留，不删掉失败或告警证据。

当前 Snap **生产依赖 0** 已知审计告警；完整开发/测试图仍有 **10 low / 29 moderate，0 high / 0 critical**，未宣称全图安全。仅针对 test-exclude@7.0.2 把 glob 锁至修复该 CLI 告警的 10.5.0，重装/构建/运行时/归档重建通过；没有 audit --force 或 SDK 升级。[上游修复范围](https://github.com/advisories/GHSA-5j98-mcp5-4vw2)。其余开发依赖风险、构建隔离和签名记录 512 上限的生产容量/迁移策略必须进入审计处置。CLI 的可选 Buffer 引用告警保留；处理器通过无 Buffer polyfill 的 SES 和实际扩展，不将告警隐藏为“零问题”。

## 仍需负责人/外部流程完成

| 环节 | 当前状态与下一步 |
| --- | --- |
| npm 身份 | 沿用拟名 @superfast/native-wallet-snap；查询 404 不证明可注册或归属。用户“可以”仅按同意此推进方式处理，未据此注册组织 |
| 可公开源码 | 本地 tgz 已含可读源码；公共源码 URL、Snap 仓库和冻结审核提交未确定。邻近核心仓库不能冒充 Snap 仓库，管理端未初始化 Git |
| 第三方审计 | 未委托/取得认可审计；需覆盖密钥管理、共享编码、依赖、构建和修复提交。39 条开发依赖告警及人工误报判断须正式处置 |
| 支持/材料 | 支持与保密升级联系人未确认；目录截图/视频未录制。已准备 [提交材料草稿与演示脚本](metamask-directory-submission-draft.md)，没有编造网址/审计/联系信息 |
| 公开发布 | 本轮禁止，未执行。元数据/审计修复将改变包或哈希，须重新冻结、重建、验证精确版本再获授权发布 |
| 允许列表 | 尚无批准；正式 npm 发布后提交相同版本审核，后续每版重新确认，不使用测试/替换规则绕过 |
| 批准后验收 | 重新用未修改普通 MetaMask 验证真实公共 npm 安装、成功连接/转账、拒绝、锁定、撤权、升级和重启；本轮的 Flask 成功不能替代 |

release-metadata.json 保持未确认值；`localChecksPassed=true`、`publicReleaseReady=false`。`--require-public-ready` 当前按预期拒绝。不得直接发布仍带草稿/缺失元数据的 r2；后续必须新产物、新证据和必要版本，而非手工修改本轮 tgz。

## 复跑与数据边界

现有 [扩展驱动](../external-wallet/extension-e2e/README.md) 增加 prepare-stable.ps1 / stable-gate.mjs；准备脚本 AST 检查通过，本轮逐步执行了对应下载、哈希、解包和签名校验。各次均新 profile、新随机合成钱包；链只在新的 superfast-node/tmp/superfast-stage-*，GOMAXPROCS=2。正式数据、钱包、旧浏览器、手机与 FRP 不接入。本轮结束关闭自己的浏览器/服务/节点并检查端口，保留测试目录供复核。

preview.13 稳定性测试、原四 Windows PID 与二进制保留；手机既有断连未恢复。同机编译/扫描/功能测试不作为空载性能数据。未跑 Go 全量质量：Go 行为与核心哈希未变，旧 47 包/1803 项只作对应构建证据，不称为重跑。未执行安装器、普通钱包实际资产、普通稳定版成功签名、Windows 升级卸载、Linux/arm64 GUI、浏览器重启、公网/NAT或生产审计。

Windows/Linux 新包、开发 Snap zip 和 npm r2 归档位于 `F:\workSpace2030\superfast\superfast-admin\release\0.2.0-preview.16`，均本地保存；旧版本保留。最终 stage、交易、包哈希、扫描/审计和稳定性快照见 [公开证据 JSON](metamask-stable-preflight-20261025.json)。

## 最终证据与交付文件

真实 Flask 新链：F:\workSpace2030\superfast\superfast-node\tmp\superfast-stage-snap-extension-1792928152030-418af30f；最终交易：4ADqTL1Rgf4woeDNMQL4Cz6eTEd9uy6KaS3hNG7JWxQFffKRTg4BcvcTbtdoRX151b1ycE2MxJ1P8mFnpNqor568。普通稳定版和 Flask 对照的同一 r2 归档 SHA-256：11627edcec8fc43a2a659044bdb54c02bc86cc6858da90700767369bd8328e6b；重建 bundle：f876a1794a0fbbcb1313bcaa5ae416733746a900dea8b3b16c8996c10331c9dd；清单聚合：xOi04sTw6f+jHAoVh9UOJ0/v/8xdZWZgzBnZpptlKFc=。

| 文件 | release/0.2.0-preview.16 下路径 | SHA-256 |
| --- | --- | --- |
| Setup | windows-x64/superfast-Node-0.2.0-preview.16-Setup-x64.exe | 008d0ee6ce9bebe5ffa6ab11b780bc8b9f885259e31fac8224216ce40ec91a38 |
| Portable | windows-x64/superfast-Node-0.2.0-preview.16-Portable-x64.exe | 673286c6c04216aadd5e55e5c3a3919d88bfc2adb59828ad2fbeb701f30521d1 |
| Linux arm64 | linux-all/superfast-Node-0.2.0-preview.16-Linux-arm64.tar.gz | d71bc36cc469bee422d57c7ec2e9742268d7694f00e08b162e413110dd8a8894 |
| Linux x64 | linux-all/superfast-Node-0.2.0-preview.16-Linux-x64.tar.gz | 7a652e44075d535dc6cf1123c9f39c7ac33ea19c68ba9d4edfa30a978651793c |
| Snap development | snap-development/superfast-Native-Snap-0.1.1-0.2.0-preview.16-development.zip | e9d175a557614cac95492c2168e48638353f0d6389bed748fc1f8007fc1f0b5d |
| npm review candidate r2 | snap-candidate-r2/superfast-native-wallet-snap-0.1.1.tgz | 11627edcec8fc43a2a659044bdb54c02bc86cc6858da90700767369bd8328e6b |

四个桌面包 ASAR 一致：6b7d743ce165a95379930d989539a177766741ce87da3f35ec4a008e3bb702ec；Windows 核心：b437c8a07f91f77b3ffdc1331eb990b82d1da75e649e054095a6e64fdb0532ec。两个 Linux 核心也保持对应 preview.15/14 哈希。Setup/Portable 版本资源为 0.2.0-preview.16，均未签名、未执行。旧 snap-candidate/r1 供失败/变更追踪，最终交付以 snap-candidate-r2 为准。

最后稳定性快照 2026-10-25T11:45:21.496Z（UTC）：原 PID 63668/68140/48808/16052 保持，高度 40973/40973/40973/40973；144 笔负载交易、0 负载失败。原手机断连保留。本轮浏览器/服务/验收节点均已关闭、端口释放，无推送或公开发布。
