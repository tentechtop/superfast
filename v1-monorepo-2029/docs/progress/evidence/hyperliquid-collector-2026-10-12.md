# Hyperliquid oraclePx 采集与精确价格换算

批次 F6-HYPERLIQUID-COLLECTOR-20261012，M0.04，2026-10-12。按 AGENTS.md、AI_HANDOFF.md、current/NEXT_TASK 和实际 handoff:status/check 接续；起点356源，摘要 `8315fc74b6a34c226228bf566e0a2156836474a2295c84d61cd9c42b66faba64`，候选0.18.0 / 154 draft。保留其他开发者改动及 Windows 取消决定，没有实际资金、真实密钥、AI API 凭据或旧 sol 网络操作。

## 本批代码

`superfas-node/internal/sources/hyperliquid/client.go` 实现指定端点的公共 POST `{"type":"metaAndAssetCtxs"}`，将 universe 与 context 等长配对后只读取选定 coin 的字符串 `oraclePx`。不从 markPx 补值。支持默认第一 perpetual DEX；HIP-3、链 marketID、真实更新时间和源证明另待实现。

客户端检查完整 JSON 的 UTF8、配对 surrogate、解码后重复 key、深度、尾部与数组/object 结构；限制响应字节、资产/请求数量和超时。HTTPS 使用正常验证，HTTP 仅显式开启的 loopback 开发路径；拒绝不安全 TLS、自定义 TLS dialing、错误 hostname、重定向和压缩，复制标准 transport，去掉 proxy/cookie jar。全部失败、取消和超时返回 nil，不返回部分结果或旧缓存。

标准 transport 和其 TCP/证书回调属于可信本机程序配置，URL 检查不证明实际网络隔离。Clone 可能初始化原标准库内部配置；Fetch 没有应用重试循环，但标准库内部 attempt 仍可能发生。正常 TLS 不认证链上行情资格或新鲜性。

`internal/sources/pricequantum/decimal.go` 实现严格 ASCII 十进制到正 uint256 工具整数的精确换算。256 bytes / 18 decimals 为本地工具预算；尾零裁剪后不得丢失非零精度，拒绝符号、空白、前导零、科学计数、零和溢出。不使用 float 或舍入，不选择协议价格单位。旧 quotemedian/go.mod 与154已登记 artifact 不变。

## 独立事实与实际运行

独立 Python 作者依据文本换算契约生成22案例，未读取 Go：8 accepted、2 zero、8 syntax、1 precision、1 overflow、2 limits。初生成 UTC07:14:16，actual exit=0，在 Go 正式运行前；[generation-command.json](hyperliquid-collector-2026-10-12/generation-command.json) 保存真实命令、raw stdout/stderr 和完整源/原 corpus snapshots。原语料仅被 Prettier 格式化，Node 深比较确认语义对象没有改变；原与格式前 snapshots 仍保留。

[completed-python.json](hyperliquid-collector-2026-10-12/completed-python.json) 为最终22案例 replay，[completed-python-runtime.json](hyperliquid-collector-2026-10-12/completed-python-runtime.json) 绑定同次 CPython3.12.14 executable、实际加载模块路径/文件摘要。包装器只设置 argv/runpy、处理成功 SystemExit 并采集来源，不构造数学期望；内建无文件模块不伪造文件摘要。

Go1.24.6 Windows宿主明确目标 Linux/amd64/CGO0、offline/local/readonly 与隔离缓存；两包 vet 和 ELF 构建后在 WSL Ubuntu-22.04 实际执行。当前通过范围为 **pricequantum 6 顶层 / 67 PASS，Hyperliquid 9 顶层 / 41 PASS，共15顶层 / 108 PASS**。它们是新包实际测试计数，包含子测试，不代表业务或模型覆盖。没有 FAIL/SKIP 的当前两包结果来自保留的首次 pricequantum 与修复后 Hyperliquid，不重复运行已过且未改的 Python/pricequantum/旧组件。

Hyperliquid 使用真实本机 HTTP/TLS socket 与合成测试 CA，覆盖正确 POST/无认证头、oracle 与 mark 区别、选定/未选定价格、字段配对/重复/非法响应、正好与超限 body、正常/不可信 TLS、自定义不安全 client、19位精度在 HTTP 前拒绝、重定向不发第二请求、取消/超时与 fresh/all-or-nothing。这里没有 live API 或真实行情互通。

[completed-native.json](hyperliquid-collector-2026-10-12/completed-native.json) 保留首次11命令与原失败；[repaired-native.json](hyperliquid-collector-2026-10-12/repaired-native.json) 为变更 HTTP 测试后的实际4命令全0，UTC07:42:10–14。11份当前源码/配置绑定稳定，旧10份未变；原/新 ELF64-LE-x86_64 机器62、字节与SHA均可核对。全部 stdout/stderr 直接 Buffer 保存，WSL UTF16LE 警告原字节保留。

## 真实失败及修复

1. 原 [final-native.json](hyperliquid-collector-2026-10-12/final-native.json) 在第一条格式命令 exit=1：新增 corpus 尚未格式化。没有 Python/Go 运行；随后仅格式化 corpus，保留原 snapshot 并核对22语义未变。
2. [revised-native.json](hyperliquid-collector-2026-10-12/revised-native.json) 的格式与 Python 命令均0、22案例通过，但独立脚本末尾的成功 SystemExit 使包装器提前结束，缺同次 provider JSON，编排 ENOENT。没有 Go 运行。原 final-python/report/raw 均保留，捕获仅零码 SystemExit 后改用 distinct completed 输出重做受影响 Python 步骤。
3. 首次 [completed-native.json](hyperliquid-collector-2026-10-12/completed-native.json) 的 pricequantum 全通过；HTTP 包前七顶层通过，取消场景已返回预期 deadline/nil，但测试 handler 未读 POST body、只等 request context，httptest.Close 卡住，90秒 timeout 实际 exit=2。栈和完整失败 test snapshot 保留。仅修测试 handler：先读 body，等待 context 或测试 release，清理先释放再 Close；原取消/deadline/nil 断言不变，生产 client 未改。只重建/重跑受影响 HTTP 包，修复后9顶层/41PASS。

预运行交叉静态审查另发现请求精度允许超过换算器18位预算，已改为使用 MaxDecimals 在 HTTP 前拒绝19；首次 Go 前补正好字节预算、合法 surrogate 与不安全 client 负例，没有捏造先前运行失败。

## 来源、审查与接续

官方 [perpetuals info 文档](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) 支持 request/两槽响应/独立 oraclePx 字段与缺省 DEX。实际07:18:39–40单次文档抓取 status200、32182bytes 的原文与命令见 [primary-sources.json](hyperliquid-collector-2026-10-12/primary-sources.json)。位置对应是适配器解释；文档抓取不证明 source 更新时间、真实行情或链有效价格。

独立工程范围见 [decimal-cross-review.md](hyperliquid-collector-2026-10-12/decimal-cross-review.md)、[collector-cross-review.md](hyperliquid-collector-2026-10-12/collector-cross-review.md) 与 [engineering-review.md](hyperliquid-collector-2026-10-12/engineering-review.md)。分别绑定他人源码、未自审组件与实际 raw/ELF/Python/provider/失败历史，不重复运行测试；具名专业审查仍 not_run。

新增9 draft 至候选0.19.0 / 163，旧154元数据/版本/LF摘要保持。完整 F1–F8 ready=false / 41 pending，M0.04 in_progress / not_release_ready；节点运行入口仍只读。报告签名/market-round-nonce/资格与历史快照/coverage/half/时效/更新确认与 risk 顺序、生产 Pyth 接收器、完整共识恢复和经济账户、钱包 Android/iOS 安全密钥与逐笔签名及 Agent 实际提交尚未完成。remote CI、race、手机和专业验证未运行，Windows 交付不恢复。

接续集中完整报价 wire/域与确认前置及 F2/F3 交易/钱包签名领域，协调重要本金/升级冲突和全规则开发参数，不再重跑同源前置或预览打包。状态/模块地图/日志、旧artifact保护、raw/source/ELF/provider关联、格式/冻结严格拒绝与 handoff:sync/check 收尾保存于本目录 final-closing.json；源码摘要不批准业务。

用户在收尾新增“每完成一个里程碑都进行版本管理”：已写入 AGENTS、开发计划、[版本规则](../../milestone-versioning.md) 和 CHANGELOG Unreleased，并将规则纳入交接源码摘要。完整验收后保存本地提交、软件版本、不可覆盖 annotated tag、验收记录；当前 M0 尚未完成，不生成完成标签或夹带未知 dirty 改动，远程推送/发布单独处理。

版本规则追加后首收尾 final-closing.json 实际前两条进度格式0、第三条 config 格式检查因开发计划新段 exit1，尚未执行 source/freeze/handoff。保留原报告/raw与格式前完整计划 snapshot；仅格式化实际修改的计划文件。新/旧冻结 artifact、Go/Python 来源不变，不重跑功能测试。最终关联/交接另存 revised-closing.json。独立审查者另只读核对版本规则、Unreleased 与 handoff仅摘要覆盖通过，未扩大远程授权或改完成门槛。
