# Agent 钱包动作首段接线 · 2026-10-16

MANAGER-WALLET-014。已交付可运行的 JS 协调代码和应用接线；实际模型服务、Android UI 与资金执行未验。全局登记/同步等待 node026 固定交付的必要审阅。

## 实际接通

`wallet_context / wallet_account / wallet_prepare_transfer / wallet_open / wallet_action_status` 采用严格用途参数，经现有 `runWork` 调用新公开领域协调器，保存结构化 `walletActions`，并显示独立动作卡。两个客户端共享执行、持久化和动作卡；管理端保持 Studio 主题。

- 查询能力不可用返回明确 `blocked` 与缺项，余额/钱包身份保持未知，不填零或冒称钱包不存在。
- 转账只保存未经验证的收款地址、精确十进制原字符串和资产意图。缺字段为 `needs_input`；字段齐但缺真实身份、网络、精度、账户、模拟和签名提交服务时为 `blocked`。不猜币名/精度，不拼完整 unsigned fixture。
- 独立钱包的打开钱包/记录工具调用真实宿主队列，工具结果 CAS 保存后才 `setTab` 导航；管理端尚无跨页导航 host，诚实返回 `ui_navigation` 缺项。导航请求不冒称页面已展示或转账完成。
- 动作卡默认可见，详情保留完整公开意图并分页；取消、重新检查、恢复仅处理公开意图/导航。没有资金确认、签名、提交或 permit 工具/按钮。模型回复结束与钱包执行状态分开。
- 兼容旧 v1 工作记录，严格校验新公开字段、任务绑定和唯一动作 ID。恢复旧导航只到 `paused`，不自动执行。记忆确认仍只保存记忆。

原 `accountIntent/amounts/Projection/Review/authorization/transactionDelivery/deliveryJournal` 与 native/custody 源保持。当前缺可信上下文，原声明模块仍是未认证候选；没有为了演示调用它们制造虚假可信准备结果，也没有新增假的账户 HTTP 或金融日志。后续最小真实接口见同名目录 `next-interfaces.md`。

## 修复与验证

有限源审发现工作 CAS 已开始后取消可能留下旧内存进度。新增单写屏障与 owner/epoch 核对，三类写统一进入；取消使待写旧缓存失效，写入未决时不允许读回或继续使用缓存，失败/未知 ACK 需明确重读，旧回调不能清掉新 owner。已开始的原生写仍可能落盘，不声称取消撤销保存。

- 新领域最终 12/12 通过。曾因测试补丁误改两条断言而 10/12 失败，原 raw、测试前像和修正结果均保留；最初12通过仅原工具历史，不伪造独立 raw。
- 初次组合 8 新＋12 受影响旧用例共 20 通过；写屏障修正后最终 10 新组合用例通过，含两项异步 CAS/取消丢 ACK/owner 归属检查。旧12和领域12未再重跑。公开 fixture/脚本响应不等于生产钱包或真实模型。
- 最终 TS、changed lint、两产品 Metro/Hermes 静态编译通过；两份 source map 内容与7个最终产品源精确匹配。Hermes 没有运行。
- 工程 patch/包装脚本失败及初 pass bundle 记录被中间轮覆盖的事实完整披露于 `tooling-failures.txt`；中间 write-fence 产物已留存，最终 `.final` 独立日志拒绝覆盖。失败领域 raw 未覆盖。

按 [OpenAI 官方 function calling 文档](https://developers.openai.com/api/docs/guides/function-calling) 核对 strict schema、必填/nullable 和 call-id 结果绑定，沿用现有 Responses/Chat 通道。未访问凭据或发实际模型请求，未按模型名认定工具支持。

## 未完成与交接

真实身份/资产与网络元数据、可信账户/模拟、独立逐笔完整核对、原生签名、节点提交及最终回执均未接通。没有到达资金授权状态。设备UI、按压100ms目标、实际API耗时、真实工具能力与最终钱包闭环均未验；未操作 ADB/APK/认证/原015，也未重跑 C、Go、旧 crypto/kill/race。

5个既有钱包文件及4个新源/测试的前像、diff、准确 hash、原始验证和缺项见 `closure.json`。node026 两个专属 Go 路径待审，`pending-registration.json` 保留本批登记请求；manifest `0.68.0` / 549 draft 与旧839源 snapshot 文件保持，没有刷新摘要掩盖外部变化。软件仍 `0.0.1`，无完成里程碑/提交/tag/push/发行；B-SEC、F001、完整冻结和资金门槛保持。
