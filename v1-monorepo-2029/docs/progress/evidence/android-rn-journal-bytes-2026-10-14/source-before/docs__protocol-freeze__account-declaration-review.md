# 共享账户声明核对与绑定候选

版本 0.1.0，draft，F8 / M0.04，2026-10-13。新 `packages/wallet-ui/src/accountReview.ts` 连接已有严格 accountIntent codec 与 authorization 的 review/inspect/失效路径。只核对未认证声明，不证明账户状态、模拟或真实用户确认；公开接口没有 confirm、consume、Sign、广播或资金许可。两 APP 复用同一模块，生产资金/完整协议/安全和专业门槛不变。

依据 [F3 独立解码及完整详情](accounts-transactions-v1.md#8-模拟逐笔展示与确认)、[F8 核对与失效](wallet-admin-agent-rules.md#3-准备独立解码模拟和本笔确认)、[既有易失模块边界](wallet-authorization-candidate.md)及 [unsigned codec](wallet-account-codec-candidate.md)。不改变旧 209 产物、签名 suite/原生EVM序列、费用或账户权利，不将声明中的余额/网络数据当真实链状态。

## API 与数据

`createAccountDeclarationReviewSession(limits: AuthorizationLimits, readMonotonicMs)` 返回 frozen session，仅四方法 `review(input)`、`inspect(handle)`、`invalidate(reason)`、`setForeground(boolean)`；复用旧 authorization，没有新的资金授权状态机。review handle 私有、不携带 prepared 数据，不能跨 session/伪造使用。

input 是恰好五个 own enumerable data 字段的普通或 null-prototype record：`unsignedBytes`、`expectation`、`sourceID`、`revision`、`expiresAtMs`。expectation 恰好七个字段：`networkID`、`chainIDLE`、`genesisHash`、`rulesDigest`、`sender`、`generation`、`nonce`。字节/规范 u64 沿用旧 codec 的严格 host 检查和宽度；sourceID 为严格固定 32 字节，仅本地选择来源标识，不认证 RPC。不可用 `trusted:true` 等字段绕过。

limits 恰好旧 AuthorizationLimits 四个 own data 字段；数字/上限由旧 factory 验证。raw 的输入预算取 `min(317,maxUnsignedBytes)`，在复制及索引枚举前复用旧 decoder 拒绝；旧 decoder 返回的完整声明重新编码形成 owned canonical raw，不再引用 caller 原字节。先独立解码，再验证 expectation/source 的 host，最后逐项比较七个期望字段。期望值只是调用方的比较输入，不证明其权威。

inspect 返回 fresh unsignedBytes、sourceID、displayBindingBytes、accountBindingBytes、simulationBindingBytes、revision、expiresAtMs，以及 frozen `details`。details 恰好 17 项：`version`、`kind`、`networkIDHex`、`chainIDLEHex`、`genesisHashHex`、`rulesDigestHex`、`senderHex`、`generation`、`nonce`、`validFromHeight`、`validThroughHeight`、`maxFeeUnits`、`resourceLimit`、`maxUnitFeeUnits`、`recipientHex`、`amountUnits`、`amountMode`。

所有 hex 为完整小写、无省略/前缀；金额/费用为精确整数最小单位字符串，不猜符号、小数、行情、可用余额或实际费用。transfer 的 amountMode=`declared`、amountUnits 为完整 LE256 数量；close 的 amountMode=`all_releasable`、amountUnits=null，不能将 decoder 的 unused zero 显示为实际关闭转出额。关闭实际可释放金额、最低余额/关联权益及模拟均未知。

每个 inspect 固定返回 `trust='unverified_declaration'`、`simulation='not_provided'`、`signing='unavailable'`。不输出 PreparedAuthorization 或旧 session/permit，不向 Agent 暴露确认能力。

## 本地 canonical carriers

三种绑定统一为 `ASCII8(domain) || u16LE(1) || u32LE(len(raw)) || raw || sourceID32`，长度为 raw+46；domain 分别是 `SFDVIEW1`、`SFDACCT1`、`SFDNSIM1`。复用 exact raw 覆盖全部声明字段，sourceID 覆盖本地选择来源；展示不是第二份可外部替换 JSON。账户 carrier 只是声明绑定，simulation carrier 只是明确未提供模拟的标记，不是状态证明或 SimulationSuccess，不选择生产签名输入。

内部 PreparedAuthorization 的三元网络/规则来自同一 decoded raw；accountContextBytes 使用 SFDACCT1 carrier，display/simulation 使用对应 carrier。全部数据复制后交给旧 review/inspect。旧 limits 的 evidence/account预算可收紧，失败按旧规则拒绝；不会以 digest、自然语言或空模拟放行资金。

## 失效与错误

每个 review 尝试先清除旧核对，即使新输入非法、raw 无效或期望不匹配。进入后台、cancel/reset、来源/账户/网络/准备改变、到期、时钟异常都使旧 handle 不可再 inspect；回到前台不恢复。调用方负责将真实生命周期和来源变化传入；本模块不假装订阅了产品 AppState 或认证了外部节点。

record 通过 descriptor 读取，不执行 caller getter；严格拒额外/symbol/继承/accessor。重入 review/inspect、输入 trap 或 clock callback 引发的失效不能让外层复活旧状态；维护私有 epoch/busy，并在返回 handle 前确认 epoch 不变，失败清除嵌套状态。任何返回数组或旧 snapshot 修改不影响私有状态。

错误为 `AccountDeclarationReviewError`，只含固定 code/message：`HOST_LIMITS`、`HOST_INPUT`、`HOST_EXPECTATION`、`HOST_SOURCE`、`SCOPE_MISMATCH`、`REENTRANT`、`REVIEW_INVALIDATED`，以及 `RAW_<AccountIntentError.code>` / `AUTH_<AuthorizationError.code>`。不泄漏 caller/provider异常文本或数据。factory 先形状后旧数字 limits；review 先失效/busy，再 input shape → raw codec → expectation/source host → 七字段比较 → 旧 authorization review/epoch；inspect 只在本实例 live handle 上返回同源完整详情。

## 验收与未完成

只验证新适配路径：旧公开 raw 资料用于新消费者，不重跑旧 codec/crypto suite；完整17字段与三carrier字节、七期望不匹配、来源/revision/raw改变、失败尝试清除、后台/到期/clock/reentrant、跨session/伪造handle、getter不触发、预算先拒及输入输出不别名。Node/类型/RN Babel/Hermes/原生运行各自记录，未运行平台不算通过。

不在产品页面挂 fixture，不改变已确认布局、不展示尚无的资金成功。设备密钥、可信当前状态/模拟、完整账户执行和原生逐笔签名仍未完成；此核对对象不是 SignPermission、AcceptedTransaction 或 AppliedState。
