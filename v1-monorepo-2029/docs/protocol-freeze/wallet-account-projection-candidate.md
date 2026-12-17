# 钱包给定账户状态的精确计算候选

版本 `0.1.0`，draft，F8/M0.04。钱包和管理端共用的纯 TypeScript 模块，在给定、未认证账户状态上独立计算转账或关闭的费用、余额、最低余额及永久序列变化。计算结果不是可信模拟、签名授权、链上余额或实际回执；不接产品首页测试数据，也不替代节点验证。

本批复用既有 accountIntent unsigned codec、Go accountplan 的固定候选语义，以及先前独立 Python 生成的75条计划/16条分类资料。只验证新的 TS 消费者，不重跑旧 Go、codec、密码学或生命周期套件；测试向量保持原版本和字节。

## API 和输入

`accountProjection.ts` 提供：

- `calculateDeclaredAccountProjection(unsignedBytes, given, parameters)`：无回调的同步纯计算，返回完整冻结的值投影，所有金额/nonce/高度均精确。没有 Apply/Commit/confirm/Sign/广播。
- `classifyDeclaredAccount(account, minimumBalanceLEHex)`：返回给定声明的 `nonexistent / active / closed / insufficient`，不是认证账户状态。
- `AccountProjectionError`：固定 code/message，不返回调用者或解码器的异常文本。

共享 index 导出上述 API/只读类型；`accountAmounts.ts` 的宽整数辅助仅内部导入，不从共享 index 导出。两个 APP 的共享类型构建包含新模块；没有真实账户来源时产品页仍保留实际空状态。

given 为恰好 `scope / sender / recipient` 三字段的 plain/null-prototype own enumerable data record。scope 恰好 `networkIDHex / chainIDLEHex / genesisHashHex / rulesDigestHex / height`；四个摘要为规范小写64字符hex，height为规范u64十进制字符串。account 恰好 `addressHex / category / presence / balanceLEHex / nextNonce / generation`；地址为小写40字符hex，余额为小写64字符LE hex，category/presence为有界整数，两个序列为规范u64字符串。

parameters 恰好 `minimumBalanceLEHex / maxValidSpan / maxTxUnits / transferUnits / closeUnits / unitPriceLEHex` 六个数据字段。两个金额采用规范LE256 hex，四个数采用规范u64字符串。无多余字段、symbol、accessor、自定义prototype或隐式字符串转换；宿主结构拒绝分别为 HOST_GIVEN、HOST_SCOPE、HOST_ACCOUNT、HOST_PARAMETERS、HOST_MINIMUM。对输入的严格检查不构成同realm执行安全沙箱。

unsignedBytes 用旧严格codec和固定317字节预算解码，限制普通当前realm Uint8Array/固定ArrayBuffer等旧宿主边界。全部原始声明字段先独立解码，再与给定状态比较；不能传一个“余额已验证”bool、部分交易字段或调用者投影取得可信结果。

## 计算和固定错误

现有候选的拒绝顺序保持：参数语义 → 原始字节 → 账户元数据 → 完整scope/sender/recipient/nonce/generation → 包含高度/最大跨度 → 不支持self/zero → sender存在/最低余额/序列耗尽 → 工作量/单价/宽费用 → 发送余额与M → 接收溢出/激活 → 宽整数守恒。具体规则沿用 [account-plan-candidate](account-plan-candidate.md)，旧75个期望码不改。

所有金额运算使用有界字节/十进制辅助，不使用 BigInt、Buffer、第三方算术库或把完整u64/LE256转为Number。小字节/位的Number中间值必须在安全整数范围内；乘法允许足够宽的中间结果，先比较再按LE256输出，借记和守恒不能做模256运算。u64检查、比较、减法和加一保持规范字符串与明确耗尽错误，不浮点舍入或回绕。

宿主格式错误为固定HOST码；语义错误与旧Go资料相同。旧codec错误只按固定白名单转换为 RAW_<code>，未知异常为 RAW_INTERNAL，不能拼接外来error.code/message或泄露地址/raw。没有成功投影的失败直接抛固定错误且不修改输入。

投影恰好采用已有资料完整字段：rawHex、scope、parameters、senderBefore/After、recipientBefore/After、四个class、unitsCharged、feeDebitLEHex、transferredLEHex，以及 `meaning=candidate_plan / trust=unverified_given_state / applied=false / signatureVerified=false`。所有层次都是冻结的plain值副本，无TypedArray或可修改嵌套alias。关闭墓碑、接收重开和永久序列保持旧语义，关联权益不作为输入，也不被删除或没收。

## 验证与适用范围

新Node消费者对75计划/16分类逐字段对照独立资料，并新增宿主/冻结副本/宽整数和错误优先级输入。实际 RN Babel、受影响类型检查与独立 Android/Hermes 诊断分别记录；原生诊断只运行新计算器，不复跑327 codec或已过生命周期。独立AppId、APK/HBC/maps/安装字节/PID/log与源码关联，不替换产品APK或操作实体手机/网络/秘密。

本批不选择正式账本宽度、经济参数、生产签名provider/EVM fork，不提供可信状态证明、持久账本、自托管安全存储或资金业务。A共同序列方向已由用户确认，但本计算器仍只覆盖已有普通转账/关闭候选。全部F1–F8冻结、安全/专业、真实链/三端资金及未测ARM/iOS保持未完成。
