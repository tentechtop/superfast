# 正式命令

节点只有一个构建入口：

```powershell
go build -trimpath -o tmp/build/superfast-node.exe ./cmd/superfast-node
tmp/build/superfast-node.exe -config '<新网络配置>' -check-config
tmp/build/superfast-node.exe -config '<新网络配置>'
```

默认 `-mode fullnode`，只允许显式 HotStuff-2。可用 `-mode rpc` 运行原生 RPC 转发网关，或 `-mode bootstrap` 运行发现节点；两者不参与共识。配置由对应严格解码器校验，端口失败返回进程错误。`-check-config` 当前用于 fullnode。

| 命令 | 用途 |
| --- | --- |
| `evm-template` | 检查并打包固定 Solidity 模板及 ABI 构造参数 |
| `evmpack` | 打包 EVM1 字节码 |
| `airdrop-manifest` | 生成确定性的空投证明清单 |
| `wallet` | 本链原生账户、签名与管理 CLI |

重复入口、只输出迁移错误的 OVM 命令、探针和旧桌面部署产品已删除。[清理清单](../docs/cleanup-20261017.json)记录文件路径与哈希。[日志说明](../docs/logging.md)记录运行策略。验收仅使用 `tools/stage_hotstuff2.ps1` 的新隔离网络。
