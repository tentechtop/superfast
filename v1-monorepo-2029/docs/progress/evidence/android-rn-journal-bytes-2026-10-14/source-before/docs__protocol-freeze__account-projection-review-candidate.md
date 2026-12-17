# 账户计算结果与原生核对绑定候选

版本 `0.1.0`，draft，F8/M0.04，2026-10-13。复用现有 accountProjection、accountIntent 与 accountReviewLifecycle，不修改旧候选语义或已确认资金权利。共同序列采用已确认 A；当前没有真实链状态、资金签名或完整冻结批准。

## 输入、输出与职责

新内部 `accountProjectionReview.ts` 提供 `createAccountProjectionReviewController(limits,runtime)`，仅平台适配/测试使用，不从共享 index 导出。新固定 RN 入口 `accountProjectionReviewNative.ts` 导出 `createNativeAccountProjectionReviewController(limits)`，只接受一个参数，使用 RN AppState/change/Android blur-focus 与一次捕获的 JSI nativePerformanceNow，不接受 caller 时钟、前台开关或绝对过期时间。

控制器恰好四方法：review、inspect、invalidate、dispose。review input 恰好 unsignedBytes、given、parameters、sourceID、revision、validForMs 六项 own enumerable data 的 plain/null-prototype record；given/parameters 由现有精确计算器严格复制，sourceID 固定32字节且仅标识本地选择的来源，revision/TTL 沿用现有原生核对验证。没有 caller projection 或 trusted 字段，也没有 confirm/consume/Sign/广播。

任何 review 尝试先失效旧句柄，再检查输入。先严格解码并拥有原始字节，按相同 decoded scope 创建私有原生声明核对，再从其拥有的字节和给定状态调用已有精确计算器。完成 carrier 构造后再次 inspect 原生句柄并检查自己的 epoch：在 descriptor trap、计算、时钟或事件中重入/后台/blur/focus，不得让外层产生或恢复句柄。失败不留下可用计算核对；回到前台仅允许全新 review。

inspect 仅接受本实例的活动 opaque handle，先检查原生句柄的前台/TTL/时钟，再返回完整17项声明详情、精确冻结 projection、owned unsignedBytes/sourceID、revision/expiresAtMs及三个新 carrier。simulationBindingBytes 仍为原 SFDNSIM1 未提供模拟标记。固定 trust=unverified_given_state、simulation=not_provided、signing=unavailable；不提供真实账户/模拟成功、资金权限或链上回执。数组每次 inspect 复制，冻结的 projection 是不含数组的完整值树，不能修改私有状态。

## 本地完整字节绑定

三种 carrier 仅是本地核对输入，既不是 P2P/RPC schema，也不是生产签名格式。格式：ASCII8(domain) || u16LE(1) || u32LE(raw length) || full raw || sourceID32 || projection592。domain 依次 SFPVIEW1、SFPACCT1、SFPCALC1，彼此分离。转账955字节，关闭923字节；分配前分别检查 maxEvidenceBytes 与 maxAccountContextBytes，不用截断、hash 或 JSON 代替完整数据。

projection592 按以下固定顺序编码：

1. scope：networkIDHex、chainIDLEHex、genesisHashHex、rulesDigestHex 各32字节，以及 height u64LE，共136字节。
2. parameters：minimumBalanceLEHex 32；maxValidSpan/maxTxUnits/transferUnits/closeUnits 各u64LE；unitPriceLEHex32，共96字节。
3. senderBefore、senderAfter、recipientBefore、recipientAfter，每项 address20 || category u8 || presence u8 || balance32 || nextNonce u64LE || generation u64LE，共280字节。
4. 四项 class 依次 senderBefore/After、recipientBefore/After，编码 nonexistent=0、active=1、closed=2、insufficient=3，共4字节。
5. unitsCharged u64LE、feeDebitLEHex32、transferredLEHex32，共72字节。
6. meaning=candidate_plan、trust=unverified_given_state、applied=false、signatureVerified=false，固定各u8(0)，共4字节。

rawHex 与 carrier 中完整raw对应；任何不同高度、参数、前后账户、费用/转出额、状态或来源导致绑定变化。revision/expiry 同时保留在私有原生核对及返回快照，不能由 carrier 独立生成许可。整数编码复用既有精确字节算术或有界逐位运算，不将完整u64转为Number；无新经济参数。

## 错误、验证与未完成

AccountProjectionReviewError 固定 code/message：HOST_LIMITS、HOST_INPUT、BINDING_LIMIT、DISPOSED、REENTRANT、REVIEW_INVALIDATED、RAW_旧codec固定码、PLAN_旧calculator固定码、NATIVE_旧原生固定码。外来异常或被修改的getter/未知code只产生固定拒绝，不拼接 caller/provider 文本。

组合入口的拒绝顺序为宿主形状 → 完整原始字节 → 固定完整carrier长度预算 → 私有原生核对（来源/revision/TTL/前台）→ 给定账户计算 → carrier构造 → 最终原生inspect/epoch。固定长度可在任何carrier分配前按 ownedraw.length+638 判断。旧计算器内部仍按原参数优先顺序运行；旧资料中的 order-parameters-before-raw 同时提供非法raw和参数时，组合入口先报 RAW_TRUNCATED，而直接计算器仍按其原语义报 PARAMETERS。旧向量不改，新的消费者差异明确核对；两条路径都拒绝，不改变链上规则或放宽验收。

只检查新组合路径的固定资料/完整 carrier 字节、原始/给定/参数/来源变化、预算、失效和别名边界；同版本旧 codec、计算器、密码学、生命周期套件直接引用。Node 与实际 Android/Hermes、独立源码/证据审查各自记录。产品真实RPC/可信状态/逐笔UI与设备签名、ARM/iOS和专业批准仍未完成；未认证数据不因计算一致被升级为可信。
