# Hyperliquid 公共价格采集候选

版本0.1.0，draft，M0.04 / F6，2026-10-12。兑现已选开发/测试 `oraclePx` 路线的只读取数前置，与链上报告、聚合和风险引擎分开。原154artifact保持；完整冻结和资金/签名/原生门槛不改变。

`hyperliquid.Fetch` 对调用方明确端点发 POST `{"type":"metaAndAssetCtxs"}`，只支持缺省第一 perpetual DEX。HTTPS使用正常验证；HTTP默认禁止，只有明确启用的loopback URL开发路径可用。端点不带用户信息/query/fragment，重定向、cookies、额外认证头、代理和压缩不引入采集请求。标准 transport 属可信本地程序配置，其 TCP回调可影响路由，URL检查不提供网络隔离或来源价格真实性；Clone也可能初始化标准库内部配置。适配没有应用重试循环，不声称标准库永无内部attempt。

按官方[perpetuals info 文档](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals)的两槽数据形状解析 metadata universe 与 context array。等长/合法且唯一coin name、完整位置对应是该适配器检查，API数据仍未认证。只读取明确requested coin的 `oraclePx`，不从 `markPx`替补；未选coin的暂停/缺price不污染选定coin，但所有context必须是object。未知字段可兼容，完整响应仍核查UTF8、surrogate、解码后重复key、深度和单JSON尾部。请求支持ASCII名称、无大小写折叠；HIP-3 dex与链marketID映射未实现。

`pricequantum.Parse` 用ASCII十进制文本和显式decimal quantum做精确正整数转换；先限256 bytes/18 decimals工具预算，再语法、裁剪分数尾零后检查精度、正值和uint256范围。无float/舍入，科学计数、不合法前导零、符号、空间、丢失非零精度、零或溢出拒绝。预算/载体不选择协议单位；旧quotemedian可接受零作为语法事实，此采集器要求正价格。

单Fetch返回fresh UnverifiedObservation数组，含source coin、raworacle文本、显式精度、exact工具整数与endpoint Origin。没有可信source更新时间、market/round/nonce、签名、资格或ValidPrice。任何选定coin失败都返回nil，未知HTTP/解析/取消结果不返回部分或旧缓存。MaxResponseBytes4MiB/Assets4096/Requested256/Depth32/Timeout15s为可收紧本地硬预算，不是网络共识或验证者人数上限。

验证由独立Python固定量化事实与Linux实际本机HTTP/TLS sockets组成：正确POST和无敏感头、正常验证/拒不可信CA、无mark替补、配对/重复/非法响应、正好与超限body、精度19本地零请求拒绝、重定向不发第二请求、ctx取消/超时、输入/输出隔离。官方资料仅抓文档，不访问liveapi或真实行情。stdout/stderr/源码/ELF/provider与独立工程审查记录本批证据；fixture transport不是真实来源验证。

完整报告签名与资格/快照/coverage/half/时效、采集来源允许规则、更新生效和risk顺序、Pyth接收器、可信历史/恢复、新鲜性/fencing、链上状态与钱包/管理端真实资金流程仍未完成。Android/iOS/race/专业审查与实时来源互通保留not_run；Windows交付继续取消，node运行API未接价格/资金业务。
