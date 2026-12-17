# MANAGER-NODE-027：Agent 钱包动作源码审阅

结论：needs_changes，发现 1 项 P2（027-Q1）。这是固定 014 的独立工程源码审阅，没有执行程序或界面复现，不构成专业安全、真机或资金批准。固定 closure raw SHA-256：b5afcf3d91b5381ac26e3b3df3bed516bfe3c61c3d34957ff1cbe26166ea1f41。

## 027-Q1 / P2：前台取消动作保存后持续忙碌

位置为 packages/wallet-ui/src/AiChatPanel.tsx:705–707，固定 SHA-256 110a37ce853b28ef2b100f1efda3d0b681a4bac3ab49817a72357c5d3762fc1a。精确副本见 FIX014-2-AiChatPanel.tsx.read.snapshot。

具体触发：文字模式、前台不切页，对已有钱包动作点取消/重新检查；新 changeWalletAction 在 680 设置 storageBusy=true，688 等待 CAS。等待时 AgentWalletApp:325–329 的“取消请求”仍可点击，进入 AiChatPanel:1091–1098/209–226，增加 epoch 并让 pending 缓存失效，却未清 storageBusy。CAS 后续 resolve 或 reject 后，旧 token 已不是 current，705–707 的 finally 跳过忙碌清理。workWriteBusy 会释放，但 chat.busy（1076）仍为 true。

因此动作卡、发送和设置入口（399–400）继续禁用；AgentWorkPanel:57、102–110 连“重新读取”也受 chat.busy 禁用。必须经过离页/后台返回的 deactivate/reload 路径才能恢复。本项是本批新增动作保存路径的可达控制流缺陷，没有资金授权绕过结论；当前纯函数/写栅栏夹具不覆盖 React storageBusy 状态。changeWork:659–661 有同型清理，应在同一个有界修复中核对。

请钱包所有者按操作所有权释放取消后的旧 UI busy，继续保留 pending 写栅栏、未知 ACK 缓存失效以及完成后的真实 readAgentData。迟到旧 finally 不能无条件清掉新 owner 的 busy/cache。定向检查应覆盖前台 pending 保存取消后的 resolve/reject、同页重读可用、旧缓存不可重用、无迟到导航；本审阅没有代写该补丁或运行验证。

## 其余有限源码结论

5 个 wallet 工具通过未信任参数与严格字段/任务/步骤匹配进入公开协调器；多工具同响应、重复调用 ID 被拒绝，顺序多笔保留独立步骤。完整地址、正十进制保留原串，缺字段 needs_input、缺真实身份/可信账户/模拟等服务时 blocked，不伪造余额、费用、来源或 raw。协调器唯一宿主端口是导航，没有确认许可、签名、封装或提交端口；现有 accountIntent/authorization/transactionDelivery 未被本批赋权。

runWork 先保存模型调用和动作结果，wallet_open 的实际宿主跳转排在保存/current 成功之后。写栅栏首个 await 前预约，迟到旧 owner 不能清新缓存；未知 ACK/取消后要求真实重读。后台、切页、配置失效及 restore 的 ready_to_open/opened→paused 防止自动复活。027-Q1 会阻断前台取消后的恢复入口，因此不能接受该路径为完整可用。

独立钱包传入 setTab 导航宿主，管理端的 WalletHome 没有宿主时返回 UI_UNAVAILABLE/blocked，不冒充打开成功。动作/任务卡把“回复已结束”“打开请求”“意图保留”“资金执行未完成”分开，没有把聊天 completed 当转账成功。这里仍只是公开未验证意图、任务和页面衔接；真实身份、可信账户、模拟、逐笔确认/签名、提交和最终回执尚缺。

秘密过滤沿用明示当前 key、既有模式及连续 BIP39 识别，不能从本次有限源码检查推定能识别任意无标签秘密。本批没有读取应用数据、配置值或真实凭据，也没有研究认证/JNI 宿主。

## 来源与未执行边界

锁定 9 新源码快照、5 原像、43 直接证据记录（5 diff/21 raw/6 最终 RN 产物/4 编译模块/7 单项引用）；另记 8 个必要接口与 8 项最小历史来源。两个最终 source map 各 7 个产品源逐字符及 UTF8 hash 全部匹配固定源码，14 项一致。这只证明静态产物对应性。

首次 domain 原始输出是 12 项中 10 通过、2 失败；对应失败测试源和修正后 12/12 通过均保留，协调器实现未因该断言修正改变。更早首次 12 PASS 只有工具历史。初轮 integration 是 8 新+12 受影响旧=20 通过；加 fence 后最终 10 新 integration 通过，旧 12 未复跑，不把它们算最终新增覆盖。

早期 bundle 命名编辑失败后被后来成功运行覆盖的限制，以及 3 次 patch 失败/PowerShell node-e 错误的事后说明保持原样；不能制造初轮独立 raw/产物。最终 6 RN 产物、compiled 模块与最终元数据均按固定记录核对。脚本模型、公开 ports、内存 save/可控 Promise 不代表真实模型能力、原生 CAS、React/Android 生命周期或耗时验证。

本批没有运行任何 JS、测试、bundle、编译、模型/API、网络、ADB/设备、Go/C/JNI、原 015/F001 或 026。原平台拦截和 F001 保持，不换环境重试。只写本目录和 node-infra/status.json、handoff.md；不改钱包源码/测试、014 原闭包/前像、root/current/manifest/版本/标签或旧026。资金、专业/真机、全冻结与里程碑均不提升。
