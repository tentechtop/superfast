# 多验证者、节点服务与恢复

本指南对应 `0.3.0-dev`，是当前可运行能力及操作边界。已完成 Windows 本机回环验收，没有上线公共网络或提供正式 RPC 域名。

## 网络身份与创世

Cosmos ID 为 `superfast-local-<ID>`、`superfast-testnet-<ID>` 或 `superfast-<ID>`；最后一段也是 EVM Chain ID。ID 为 1–15 位正整数，无前导零。正式网络标识还需在上线前确认并避免与其他 EVM 网络冲突，不能使用本次临时测试 ID 充当主网标识。

所有参与同一网络的节点使用完全相同的 genesis；各节点 P2P 和 Ed25519 共识身份独立。初始化只接受新的空 home，app.toml 中 EVM ID 必须匹配 genesis。开始运行后数据库绑定链身份与完整创世，不能编辑配置更换链。

固定经济网络的准备顺序：

1. 在新 home 执行 `init <moniker> --chain-id <network-id> --fixed-economy`。
2. 各验证者在自己的环境生成/保管账户和共识身份，仅交换公开地址、公钥和连接信息。
3. 组织者在同一份 genesis 执行 `genesis fund-validator <账户> <质押 asfast>`，从 network 预算扣款。收集各账户签署的 gentx，执行 `genesis collect-gentxs` 和 `genesis validate-genesis`。
4. 参与者独立核对 100 亿供应、八预算、质押/佣金、创世时间、chain ID 和 genesis 哈希，然后分发同一份 genesis。当前没有自动收集签名或批准正式治理的服务。

测试账户的 `--keyring-backend test` 仅适用于隔离验收。生产身份保管及远程签名方案另行验收；不要复制一个验证者的共识身份运行两个进程。

## P2P

默认仅回环，但已允许同机多个独立节点通过 `--p2p.persistent_peers <40位hex节点ID>@127.0.0.1:<端口>` 互联。

外部网络可显式使用 `--p2p.public`，并分别设置 `--p2p.laddr tcp://<本机IP>:26656`、`--p2p.persistent_peers`、`--p2p.external_address <对外主机>:26656`。`--p2p.pex` 和 `--p2p.seeds` 控制发现。所有 peer 必须提供节点 ID 和合法主机/端口。启用 P2P 不会同时公开 RPC 或 gRPC。

四个相等权重验证者中，停止一个仍出块；停止两个应停止确认；恢复超过 2/3 权重后继续。本地验收已经执行这三条路径，但没有证明跨 NAT、跨机运维或生产性能。

## 钱包接口与网关

| 服务 | 默认地址 | 对外方式 |
| --- | --- | --- |
| Ethereum HTTP | 127.0.0.1:8545 | `--json-rpc.public` + `--json-rpc.vhosts` + 精确 `--json-rpc.cors` |
| Cosmos REST | 127.0.0.1:1317，默认关闭 | `--api.enable`，公网另加 `--api.public` / `--api.vhosts` / `--api.cors` |
| Comet RPC | 127.0.0.1:26657 | 保持本机，经限制路径的 HTTPS 网关提供钱包/同步查询 |
| gRPC | 127.0.0.1:9090 | 保持本机，REST 网关使用此服务 |

vhosts 为不带端口的精确主机名/IP；cors 支持精确的 `https://<钱包域名>`，以及 `chrome-extension://<实际扩展ID>`。扩展 ID 必须正好为 32 位小写 a–p 字符；不得有端口、路径（含尾部 `/`）、通配符、凭据、query 或 fragment。扩展 Origin 在回环和公网模式都必须逐个显式加入对应服务的白名单，没有默认放行的扩展。Chrome/Edge 自有钱包的开发/安装 ID 可能不同，应使用浏览器显示的实际 ID。详见 [扩展 CORS 兼容记录](windows-extension-cors-20261027.md)。TLS 在独立反向代理终止，代理保留已批准的 Host，拒绝其他 Host。接口仅支持 HTTP，不把钱包密钥交给节点。

HTTP 当前每个服务的全局预算为 200 请求/秒、突发 200、32 并发、128 连接；4 MiB 请求体、16 KiB 头部、30 秒读写超时，Ethereum batch 至多 100 项。公网模式要求有限 gas/filter/log/block-range/EVM-timeout。全局上限是基础保护，生产按 IP 限流、TLS、DDoS 防护、指标告警和容量设计尚需部署验证。应用不信任 X-Forwarded-* 放宽限制。

Comet 网关只开放钱包/同步需要的查询及已签名广播路径，例如 status、block、block_results、commit、validators、abci_query、tx、tx_search、broadcast_tx_sync；不要转发 unsafe 管理、拨号、profiling 或任意路径。浏览器跨域只允许实际钱包站点。网关配置与 HTTPS 域名尚未部署验收。

## 同步、快照与导出

普通全节点使用同一 genesis 和 peers 自动区块同步。快照提供者在 app.toml `[state-sync]` 设置 `snapshot-interval`、`snapshot-keep-recent`；接收节点在 Comet config.toml `[statesync]` 设置 enable、两个独立 rpc_servers、trust_height、trust_hash、trust_period。trust_period 必须为正且短于七天；当前 URL 校验要求显式端口。信任高度/哈希必须通过独立可信来源核对，不能仅信待同步提供者自身。

自动测试用两个本地独立 RPC 提供者及已确认信任锚恢复第六个新节点，并核对 ERC20 状态。此结果不代替公网提供者信任和运维审计。

停止节点后可以导出全部模块：

```powershell
.\bin\superfastd.exe export --home $nodeHome --output-document '<绝对路径>/exported-genesis.json'
```

保留当前高度 + 1、验证者、罚没、经济发行时钟及全模块状态，拒绝 zero-height、选择性模块导出和 jail 清空。已验证导出内容与原账本重启；导出到新链的完整恢复演练尚未验收。加入原网络优先区块/状态同步，不能把状态导出称为包含全部历史区块的备份。

本版增加新模块，不能直接打开 0.2 或更旧账本。x/upgrade、版本化迁移处理器、升级投票/授权与回滚演练未实现；升级需要后续明确开发，不得以手改 genesis 绕过。

## 验收入口

`tools/quality.ps1`、`tools/smoke-windows.ps1`、`tools/smoke-evm-windows.ps1`、`tools/smoke-public-windows.ps1`、`tools/smoke-wallets-windows.ps1`。完整结果见 [验证记录](verification.md)。所有 smoke 自动使用全新隔离目录并结束本次进程；不会保留可连接的演示网。
