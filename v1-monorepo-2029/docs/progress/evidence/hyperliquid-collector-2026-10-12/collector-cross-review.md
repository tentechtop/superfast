# Hyperliquid 采集客户端交叉静态审查

批次 `F6-HYPERLIQUID-COLLECTOR-20261012`，M0.04 / F6 草案。审查者 `/root/price_quantum_owner`；时间 2026-10-12T07:40:58.437Z。结论：当前所绑定的采集客户端、测试和 README 交叉静态审查通过，未留下此范围内的阻断发现。

本审查者未实现被审查的 Hyperliquid 客户端。审查者实现了独立目录的 pricequantum，因此本记录不自审该目录，也不在此认证其算术实现。没有重跑任何测试；首次正式 Go/Linux 运行由根 Agent 单独执行并记录真实结果。

## 绑定版本

UTF-8 文本统一 LF 后 SHA-256：

| 文件                                                        | SHA-256 LF                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `superfas-node/internal/sources/hyperliquid/client.go`      | `174022f2b5be05dbe00f05ddd2e6bcaac1d5b704454ab63b4d04d6dd0b6c85bd` |
| `superfas-node/internal/sources/hyperliquid/client_test.go` | `74758f3bae770278139eeeca3afa05ea7ea339eaf98f0c86c2bb6ebb1773a8f5` |
| `superfas-node/internal/sources/hyperliquid/README.md`      | `861ef7e9c5c44ff6ff4f9eae1130950dd17775c265b1cfbab06dae410fc844fd` |

## 要求与静态证据

| 要求                 | 核对结果                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 来源采集与链执行分离 | 仅返回 UnverifiedObservation；没有账本、签名、加权聚合、风险引擎或运行 worker 调用。来源文本、调用者精度和 endpoint Origin 均不代表链上市场、资格、时效或生效权限。                        |
| 请求与来源字段明确   | 一次应用层 Client.Do 发送精确 POST `{"type":"metaAndAssetCtxs"}`；本次响应重新建立名称/平行数组配对，仅选择 oraclePx 字符串，不使用 mark/mid/历史价格回退。                                |
| 本地非法输入先拒绝   | 预算、nil context、请求与 endpoint 校验发生在网络调用之前；PriceDecimals 使用 converter 的 MaxDecimals=18。                                                                                |
| HTTP/TLS 与资源边界  | 检查独立 nil-client transport、普通 TLS 证书与 hostname 校验、拒绝 insecure/custom TLS dial/错误 ServerName、禁重定向/代理/cookie jar/解压、header/body/资产/请求/深度/超时预算。          |
| 整体 JSON 与原子结果 | 全响应 UTF-8、surrogate、decoded duplicate key（含未使用字段）、容器深度、语法与尾值均先检查；universe/context 长度与对象检查通过后选价；任何错误返回 nil，不暴露部分价格。                |
| 测试覆盖真实通信     | 已静态阅读 9 个顶层测试：真实 loopback HTTP/TLS 服务、精确请求 capture、合成可信/不可信证书、redirect 第二请求零计数、取消/截止、非法整响应与 all-or-nothing。静态阅读不等于测试运行通过。 |

## 已解决发现

`F6-HL-CROSS-001 / P2`：早期 validateRequests 接受 19–77 位精度，与转换器的 18 位预算不一致，可能先发 HTTP 后返回 ErrPrice。当前改用 pricequantum.MaxDecimals，在 HTTP 构造/发送前拒绝；TestInvalidLocalArgumentsNeverRequest 包含 precision19 并最终断言请求计数为零。该修复已在上表绑定源码中核对。

## 实际取消测试 fixture 修复历史

根 Agent 的首次正式 Linux 运行记录在 `completed-native.json`，Hyperliquid runtime 的实际退出码为 2；测试超时发生在 httptest.Server.Close 等待 fixture handler，原 handler 只等待 request context，未先排空 POST body。失败源码原始快照 `failed-runtime-client-test.go.snapshot` 保留，raw SHA-256 为 `9ec965fc55edfb428e817af8c4ce4f9f75023f3e03c84ce7a72e09bff7a33032`，未覆盖失败历史。

静态比对确认仅 TestCancellationAndDeadlineReturnNoObservations 函数变化：先排空请求 body，再等待 context 或 fixture release；同一 defer 先关闭 release，再调用 Server.Close，保证断言失败时也可释放测试服务。context.Canceled / context.DeadlineExceeded、nil observations 断言及 20 ms 截止均保留，函数以外测试源码一致，生产 client.go 未改。

上表测试绑定 `74758f3bae770278139eeeca3afa05ea7ea339eaf98f0c86c2bb6ebb1773a8f5` 已是修复后的当前版本，与 `repaired-native.json` 一致，不需要改绑。已阅读根 Agent 留存的修复运行记录和结尾原始输出：4 个命令实际退出码均为零，Hyperliquid 9 个顶层测试 / 41 个 PASS 名称，结尾 PASS；这只是读取他人的真实执行证据，本审查者没有重跑测试。静态结论接受该 fixture 清理修复，不把首次失败改成成功、不删减断言。

## 可信配置、Clone 与标准库内部 attempt 的范围

传入的普通 `*http.Transport`、证书根与允许的 TCP/TLS verification callback 是可信本地 Go 程序配置，不是来自远端 JSON，也不是恶意回调隔离边界。Clone 保留 TCP Dial/DialContext；自定义 dialer 可以改变实际路由，因此 loopback HTTP 选项检查的是 URL，不能证明实际连接目标。显式 RootCAs 及回调不能从普通 transport 类型推定为可信来源证明。

已读本机 Go 1.24.6 实际 `net/http` 源码。Transport.Clone 在复制前调用 nextProtoOnce.Do，可能初始化原 transport 的内部 HTTP 默认配置；“不主动赋值修改调用者 client 设置”不等于“原对象内部完全无活动”。TLS addTLS 在 ServerName 为空时取 endpoint host，并使用 HandshakeContext；Client 在发下一跳前执行 CheckRedirect，拒绝会关闭该响应并返回错误。

采集器没有应用层 retry loop、替代请求或旧价成功回退，只发起一个 Client.Do。标准库仍可能进行内部 attempt：HTTP/1 的 shouldRetryRequest 对特定安全条件处理重试，HTTP/2 对 REFUSED_STREAM/GOAWAY 等允许错误及可重建 body 可能重放，等待期间检查 request context。因而一次 Fetch 不能泛化为所有故障情形下恰好一次 TCP 连接或一次服务端收到请求。当前“无重试”按无应用层策略解释，不能据此制造标准库原语的严格单 attempt 保证。

实际源码版本与 raw/LF hash、核对位置写在配套 JSON：

- `F:/DependencyLibrary/golang/src/net/http/transport.go`：raw SHA-256 `8c4863bf8068514bec805d9208a7ccdc29da24f997abe06725be297586acc7fb`。
- `F:/DependencyLibrary/golang/src/net/http/client.go`：raw SHA-256 `21d268176f752335cf8597ca0a59a7d2ebb1c3d7aa143118931d6c22eeb7a1e5`。
- `F:/DependencyLibrary/golang/src/net/http/request.go`：raw SHA-256 `42ff62ba023571fff931424982e7abb050fb2de3c243bc00bf07babb52a64894`。
- `F:/DependencyLibrary/golang/src/net/http/h2_bundle.go`：raw SHA-256 `250f12341c77e8cedd242bb008be9eb8e0d15fb06310c1810c597da7fdf51790`。

## 未认证范围

本次静态结论不代表运行结果、官方服务可用性、来源发布时效/可信性、市场或报价币认证、报告资格/签名/覆盖分母、链上价格应用、完整 F1–F8 冻结、共识恢复、资金风险引擎、专业安全/密码学/金融审查或 Android/iOS 原生验收。Windows 构建、打包与工具链安装取消决定继续适用。
