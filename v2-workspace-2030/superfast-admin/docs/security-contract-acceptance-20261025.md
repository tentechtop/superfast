# 本地安全检查、合约部署与钱包补充验收

日期：2026-10-25；管理端目标版本 `0.2.0-preview.17`，Snap 保持 `0.1.1`。只使用当前工作区、新建回环链、随机合成钱包及独立无头浏览器。本记录不是主网部署、第三方安全审计或系统无漏洞的证明。未推送、注册 npm、公开发布、提交允许列表或启动云端扫描。

## 实际部署结果

隔离目录：`superfast-node/tmp/superfast-stage-contract-security-20261025-203451-2e2b11a7`。链 ID：`superfast-stage-20261025-123452-e0ee20c0`。复用现有 `tools/stagenet` 的 `erc20` / `contracts` 模式，进程由管理端既有 `Processes({managed:true})` 持有，通过私有 stdin EOF 正常关闭。

核心 SHA-256：`b437c8a07f91f77b3ffdc1331eb990b82d1da75e649e054095a6e64fdb0532ec`，与 preview.16 的已交付核心一致。本轮没有修改 Go 生产代码、依赖、经济参数或原生签名协议。

| 实际流程 | 结果 |
| --- | --- |
| 独立 ERC20 | 13 笔签名交易、1 个业务合约；四节点最终确认 |
| 其他模板流程 | 34 笔签名交易、10 个业务合约；四节点最终确认 |
| 代码和回执 | 工具逐笔验证成功回执、签名交易字节、区块包含/回执证明；所有模板实际 runtime code 在四节点与固定产物匹配 |
| 全部四节点正常关闭、原账本重开 | 47 笔交易的 canonical 回执、区块状态根、回执根和交易根逐节点与重开前一致 |
| 收尾 | 仅本轮四个节点关闭，8 个 RPC/P2P 端口重新绑定检查通过；保留隔离账本 |

独立 ERC20 为 `superfast Stage Token / SFT`，18 位小数，初始和上限均为 1,000,000 枚，地址 `0xD128B6f167858073dE380f3afFddC40f64b0bD91`。其原生 program 为 `GuDoSCkjTjW5FF2LBC4LaxqKATcQ5MsV5tEYpbuErxrd`，realm 为 `JJi9nBCDZtMGx4LoD2ZLr6ymwUyfr3HdhyPrXLKFQKA`。识别合约必须同时携带链、program、realm 和 EVM 地址；不同 realm 的 CREATE 地址可能相同。

| ERC20 操作 | 发行人余额 | 收款人余额 | 剩余授权 | 总供应 |
| --- | ---: | ---: | ---: | ---: |
| 发行 | 1,000,000 | 0 | 0 | 1,000,000 |
| 转账 125.5 | 999,874.5 | 125.5 | 0 | 1,000,000 |
| 授权 50、代转 20 | 999,854.5 | 145.5 | 30 | 1,000,000 |
| 撤销授权 | 999,854.5 | 145.5 | 0 | 1,000,000 |
| 销毁 10 | 999,844.5 | 145.5 | 0 | 999,990 |
| owner 再增发 10 | 999,854.5 | 145.5 | 0 | 1,000,000 |

零额转账、自转账、零额 transferFrom 也通过。余额不足、无授权、非 owner 增发、超 cap、超 allowance、撤销授权后代转这六项在四节点真实 RPC 的签名交易模拟中失败，realm 字节保持不变，**没有广播这些失败交易**；不把模拟拒绝写成链上失败回执。

其他实际部署覆盖 token、NFT、捐赠众筹、声明储备的稳定币、RWA share、RWA NFT、授权奖励、市场整单资产/原生币交付、测试到期锁仓和原生空投。空投验证链/合约/活动/收款人域绑定、真实 backing 提取及费用守恒。锁仓采用已成熟测试日程，未等待真实长期期限；稳定币声明储备不是线下法币储备证明。全部地址、交易 ID 和检查项见白名单 [部署证据](security-contract-acceptance-20261025/contracts-report.json) 和 [ERC20 证据](security-contract-acceptance-20261025/erc20-report.json)。

部署通过本链原生 Ed25519 EVM1 交易工具完成。当前 Snap 只开放固定 SFAST 转账，尚不签 ERC20 调用或部署合约；本轮没有实现完整 Ethereum JSON-RPC 或普通 MetaMask 直接部署。

## 钱包权限竞态修复

新增回归先在旧适配器上失败：签名确认期间撤销权限，provider 返回签名后适配器直接接受。该复现使用测试 provider，证明适配器漏检，不能单独证明官方扩展可被利用。

修复后连接返回、签名前和签名返回后均核对精确 Snap ID、版本、enabled/blocked 状态；签名返回后的会话再次核对，撤权或权限检查失败会清除连接、丢弃签名并提示重新连接。异步旧会话返回值不能进入广播。新增回归覆盖确认期间撤权以及最后权限查询期间的会话变化；适配器共 10 项通过。父级页面接收断开原因，避免子页面卸载后丢失撤权提示。

实际未修改官方 Flask 13.50.0、正常 Chromium 沙箱、新合成钱包的补充验收见 [扩展证据](security-contract-acceptance-20261025/extension-boundaries.json)。preview.17 新 profile/新链的九项均通过：既有连接、1 lamport 转账、拒绝、锁定/解锁、撤权/重授权，以及确认期间真实过期、切换节点和撤权。确认窗口保持打开时实际 Disconnect，权限列表变为空；随后仍可在旧窗口点击 Approve，页面最终提示权限已撤销，没有广播。整轮只有一次 `/api/wallet/submit`，付款减少 5001 lamports、收款增加 1、手续费 5000；所有负向场景双方余额不变，浏览器/服务器/四节点关闭及端口释放通过。

两次前置尝试在“切换节点并批准旧意图后，仍有 provider 请求在途时立即重连”超时，失败 JSON 保留；没有将它们改写为通过。最终脚本按报价完整有效期匹配确认窗口，并把节点切换放在最后验证旧意图不广播。本轮**未完成上述即时重连恢复验收**，需要等待钱包在途请求结束或另行验证恢复行为；浏览器重启也未验收。普通稳定版的 npm 未发布/允许列表阻塞保持，参考 [此前实际稳定版拒绝证据](metamask-stable-preflight-20261025.md)。

## 合约与 RPC 安全检查

本轮定向运行 7 包、455 项 Go 测试，全部通过：`vm`、`runtime`、`programs/vm`、`programs/bpfloader`、`contracts/templates`、`contracts/airdrop`、`rpc`。覆盖签名/owner/realm 身份、STATICCALL 禁写、Gas 耗尽与 revert 原子回滚、真实 backing 与提取、CREATE2 碰撞、Cancun SELFDESTRUCT、ERC1155 回调、UUPS 升级授权/失败迁移回滚、市场付款失败/重入、空投篡改及重放、10 个预编译边界。

短时 Go 模糊测试均为 `GOMAXPROCS=2`、两个 worker、各 15 秒：ERC1155 转账序列 561 次，预编译返回边界 7,485 次，未发现失败。它们是有限输入/时间的验证，没有运行完整 Ethereum execution-spec、无限期模糊测试、穷尽合约审计、race 或性能验收。DEX/借贷/UUPS 等夹具属于本地执行器测试；本轮链上部署只包含前述模板，不冒称部署了真实 Uniswap/Aave。

静态阅读确认：EVM 外层调用只接收声明的 state/caller，原生 caller 必须签名；value 只从可写普通系统钱包扣入 backing；world 身份绑定本链、program、realm；失败不返回可写账户更新；EVM RPC 为有界静态读取，不提供任意代签。本轮未复现新的合约越权执行或资产凭空增发问题，这不是不存在此类漏洞的保证。

## 依赖告警、处置和发布阻塞

管理端扫描最初为 1 high / 1 moderate：

- Electron `44.9.0 → 44.9.1`：仅更新同分支安全补丁。[官方公告](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9)说明失信中间证书的 TLS 风险及修复版本。虽然 npm 将 Electron 列在 devDependencies，它会进入桌面分发，不能按“仅开发依赖”忽略。
- fast-uri `3.1.8 → 3.1.9`：现有 electron-builder → app-builder-lib → ajv 路径，锁文件的定向兼容补丁；不增加生产依赖。[官方公告](https://github.com/fastify/fast-uri/security/advisories/GHSA-w74x-v6f9-j3xg)。

除应用版本外，仅上述两个依赖版本变化。锁文件变化后实际 `npm ci`；`check`、50 项 Node 测试、41 项 DOM 测试、`build` 全通过。更新后管理端完整 `npm audit` 为零告警。原 npm 镜像不提供 audit API，已通过命令级 `--registry=https://registry.npmjs.org` 查询，没有修改全局 npm 配置。

Snap `0.1.1` 运行依赖扫描为零；完整开发图仍为 39 项（10 low / 29 moderate / 0 high / 0 critical），保留为审计与发布前处置项，没有用广泛降级 SDK 消除数字。

Go 使用兼容固定 Go 1.25.12 的独立工具 `govulncheck v1.5.0`，source/symbol 扫描入口为 `./cmd/superfast-node ./vm ./runtime ./rpc`，官方数据库修改时间 `2026-10-21T00:27:29Z`。工具安装在 `tmp/security-tools-20261025`，未修改项目 go.mod/go.sum。汇总 27 个不同公告，其中 16 个有静态符号调用路径，11 个仅模块/包层面命中，见 [完整告警摘要](security-contract-acceptance-20261025/go-vulnerability-findings.json)。这些数字是扫描命中，不是已证明可利用的漏洞数量。

**Go 安全告警未清零，阻止把本版本作为已通过生产安全审计的版本发布。** 固定 Go 1.25.12 低于多个标准库修复版本；包括 ASN.1/URL/TLS/HTTP 输入处理及 [失信证书 GO-2026-6809](https://pkg.go.dev/vuln/GO-2026-6809)。官方公告对后者的修复为 Go 1.26.10 / 1.27.3。根 AGENTS.md 固定 Go 1.25.12，本轮没有擅自改变工具链、协议或稳定性节点；后续须明确调整固定工具链要求，运行完整质量、跨平台包与新链兼容验收。

其他 Go 命中包括 gnark-crypto `0.19.0` 的 [向量反序列化告警](https://pkg.go.dev/vuln/GO-2025-4087)（修复 `0.19.2`），以及 crypto/SSH、compress/s2、quic-go/http3 的模块级告警。对 gnark 的已报告路径做人工核对：geth KZG 初始化读取嵌入 trusted_setup，调用 `Decode(&G1Affine)` / `Decode(&G2Affine)`，没有证据表明 RPC 输入可选择 Vector 分支；不能由宽泛 Decoder 调用图直接认定可远程触发大向量分配。节点不运行 SSH、HTTP/3 服务，原生 QUIC 不等于 HTTP/3。仍保留依赖风险与后续安全补丁评估，没有把这些项删除或视为彻底修复，也没有在本机发起耗尽内存攻击。

本次按用户选择仅检查本地项目。安全 skill 打开了 Codex Security Cloud 入口，但没有启动云端仓库扫描、上传当前未提交源码或修改云权限；本报告结果来自本地工具、源码检查及隔离执行。

## 分发与保留边界

新版使用现有 `package:windows` / `package:linux`，独立输出 `release/0.2.0-preview.17`，保留历史包。最终包、版本、资源、依赖和核心哈希结果见 [本轮汇总](security-contract-acceptance-20261025/summary.json)。包内容验证不等于干净 Windows 安装/升级/卸载或 Linux arm64 GUI 已验收。

既有数据、源码未提交修改和 preview.13 稳定性监督器/四 Windows 节点保留。本轮只读比较前后状态；手机此前离线异常继续保留，没有重启或更换节点来补成通过。同机编译、回归和打包时段不能被视为空载性能样本。本轮未做性能承诺。
