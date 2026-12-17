# 节点日志配置与维护

fullnode、rpc、bootstrap 模式统一由 `utils.Logging` 管理日志及文件生命周期。嵌入式 `RunContext` 使用调用方传入的 logger，其日志生命周期由调用方负责。

## 等级、位置、大小和保存时间

| JSON logging 字段 | 环境变量覆盖 | 默认值 / 含义 |
| --- | --- | --- |
| level | LOG_LEVEL | info；支持 debug、info、warn、error，输出该级别及以上记录 |
| format | LOG_FORMAT | json；也支持 text |
| directory | LOG_DIR | 全节点独立账本目录下的 logs；相对路径以该账本目录为基准 |
| filename | LOG_FILE | node.log；只接受文件名，目录单独设置 |
| max_size_mb | LOG_MAX_SIZE_MB | 100 MiB；范围 1–1024 |
| max_backups | LOG_MAX_BACKUPS | 最多 10 个归档；范围 1–1000 |
| retention_days | LOG_RETENTION_DAYS | 7 天；范围 1–3650 |
| console | LOG_CONSOLE | true；可关闭控制台镜像，独立文件仍保存 |
| add_source | LOG_ADD_SOURCE | false；启用时记录 Go 来源位置 |

网关/发现节点没有账本，默认位置为 `<配置目录>/data/<node_name>/logs/node.log`。最终位置均解析为绝对路径。有效环境变量优先于 JSON；无效等级、格式、数值、布尔值或文件名令启动失败。JSON 中的 0 值表示默认值，环境变量不接受 0 或负数。

```json
"logging": {
  "level": "info",
  "format": "json",
  "directory": "F:/superfast-data/node1/logs",
  "filename": "node.log",
  "max_size_mb": 100,
  "max_backups": 10,
  "retention_days": 7,
  "console": false,
  "add_source": false
}
```

写入下一条完整记录会超过上限时先轮转，不拆开单条 JSON。单条记录自身超过文件限制会报告输出故障。归档命名为 `node.log.<UTC时间>.<序号>`，重启不覆盖已有归档。正常新文件总量约受 `(归档数量 + 1) × 单文件限制` 约束，默认约 1100 MiB；启动遇到既有超大文件时先归档，可能暂时超过新文件预算。

超过归档数量或保存天数即清理。保存天数按文件最后修改时间计算，是文件的保留上限；不是逐条日志的 TTL，也不保证高日志量时一定保存满 7 天。启动、轮转、写入和每小时后台维护检查保留策略；活跃旧文件也按时间轮转，闲置清理可能有约一小时延迟。只清理符合本程序归档命名的普通文件，保留无关文件和符号链接。每个进程必须配置独立文件，不支持多个进程共写同一路径。

`console=true` 时外部 stdout 重定向文件由宿主服务管理，不在本程序轮转范围。隔离 stage 显式设为 false，每个节点写入 stage 根目录 `logs/node1` 至 `logs/node4`。启动前失败信息仍可能进入对应 `*.err.log`。

## 事件与排障

INFO 用于启动、关闭、交易接纳、区块与最终确认，DEBUG 用于成功 RPC 方法细节，WARN 用于 RPC 方法错误等可恢复情况，ERROR 用于存储、服务及提交失败。现有共识、P2P 与交易上下文字段保留。

全节点在 context 对象中绑定 node、chain_id、component，网关/发现节点使用 network_id。事件字段与固定进程上下文分开，避免重复 JSON key。配置的级别记录为 configured_level，不覆盖标准 level；业务 source 字段记录为 event_source，不覆盖启用来源信息时的 source。

HTTP 请求使用服务端生成的 request_id，放入响应头 X-Request-ID、HTTP 完成日志、方法日志和交易提交日志；批量方法共享该 HTTP 追踪号。客户端同名头不成为服务端追踪号。JSON-RPC 业务 id 与此不同。方法日志包含 rpc_method、error_code、耗时；访问日志读取最终 HTTP 状态，不记录 params 或请求体。

结构化敏感字段按名称脱敏，覆盖 private_key、seed、mnemonic、password、authorization、token，以及分组和字典中的相同字段。这不是任意自由文本和自定义对象的秘密扫描器；不能把密钥或原始配置拼进日志消息。新文件请求 0600、目录请求 0700；Windows 实际权限由 NTFS ACL 决定。

写入、轮转、清理或同步失败会发出一次 stderr 错误并取消节点运行，关闭时返回错误给进程监督者。正常关闭同步并关闭文件。操作日志不作为链上执行事实：合约事件另存于经过区块回执根认证的执行回执，不受操作日志保留时间影响。

正式 CLI 关闭 gnark 独立默认控制台输出，避免绕过节点级别和保存策略；证明失败仍通过调用错误返回。配置加载前的启动失败写入 stderr，尚无法使用未解析的文件配置。标准库日志在设置全局 slog 后进入相同处理器。

回归覆盖等级、并发轮转、文件数量和大小、过期/闲置清理、无关文件保护、关闭后写入、敏感字段、失败取消、请求追踪与停机排空。四节点结果见当次验证记录。
