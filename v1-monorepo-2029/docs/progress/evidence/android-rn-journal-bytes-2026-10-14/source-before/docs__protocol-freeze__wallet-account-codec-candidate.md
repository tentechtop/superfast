# 钱包共用原生账户声明编码候选

版本 0.1.0，draft，F8 / M0.04，2026-10-12。共享 `packages/wallet-ui/src/accountIntent.ts` 实现已登记 [SFTXPRE1](account-wire-candidate.md) 的钱包侧字节表达，供独立钱包与管理端复用。保持旧 Go 的全部 16 个字段、317/285 字节、用途/入口/类型、错误顺序，不修改旧 192 个产物。它不签名、哈希、生成交易 ID、确认资金许可、查询/模拟或提交，不接用户资金页面。

## 完整 host 与 API

`UnverifiedAccountIntent` 为 flat record，恰好 16 个 own enumerable data 字段：version、kind、networkID、chainIDLE、genesisHash、rulesDigest、sender、generation、nonce、validFromHeight、validThroughHeight、maxFeeLE、resourceLimit、maxUnitFeeLE、recipient、amountLE。不同于 Go 的 nested Network，三项网络字段平铺但字节及语义不变。

version 是 u16 范围内的整数 Number，kind 是 u8 范围内的整数 Number；识别的版本/类型仍是 1 与 0/1。五项 u64（generation、nonce、validFromHeight、validThroughHeight、resourceLimit）只接受 canonical ASCII 十进制字符串 `0` 或非零数字开头、最多 20 位且不超过 `18446744073709551615`，不接受 Number、BigInt、前导零、符号、空白、指数、Unicode 数字或小数。以有界小整数运算处理全部字节，金额/nonce 不经过浮点数或 BigInt。

网络三项、规则、三项 LE256（maxFeeLE、maxUnitFeeLE、amountLE）为完整 32 字节 Uint8Array，sender/recipient 为完整 20 字节 Uint8Array。CloseAccount 的 amountLE 仍须显式提供全零数组。零值与反向高度只保留语法，不等于可接受交易。

API：defaultAccountIntentLimits()；encodeAccountIntent(intent,limits)；decodeAccountIntent(bytes,limits)；formatNativeAmountLE(bytes32)。Limits 恰好 maxInputBytes / maxOutputBytes 两项，正整数且不超过 317。encode 返回 fresh Uint8Array；decode 返回 fresh record 与全部 fresh 字节数组、canonical u64 字符串；金额 formatter 返回精确 canonical 十进制最小单位字符串，不添加资产符号、小数点、币制、价格或“可用余额”。金额 formatter 可复用于费用字段，不推定实际费用。

## JS host 安全与拒绝顺序

records 只接受 Object.prototype 或 null prototype、精确 own 字段、enumerable data descriptors，不接受继承/额外字段、symbol、getter/setter。验证使用 descriptors，不执行 caller getter；异常 host/proxy trap 必须转换为本模块错误，不泄漏数据。

字节载体只接受当前 realm 的普通 Uint8Array（精确 Uint8Array.prototype）和普通固定 ArrayBuffer backing；不接受 Buffer、subclass、cross realm、Proxy、DataView、普通 Array、SharedArrayBuffer、resizable 或 detached backing。用 intrinsic typed-array/ArrayBuffer accessors 读取真实 slot，用 intrinsic copy 复制，不读 caller 的可覆盖 length/buffer/slice；own keys 仅允许正常 index，拒 shadow/accessor/symbol/extra。非零 byteOffset 的正常 subarray 可接受，但结果只含其完整视图。decode 在 intrinsic 基础类型/backing 检查后、复制及枚举索引前先检查输入预算，超限不分配整份快照。

所有错误为 AccountIntentError，只含固定 code，throw 不返回部分 bytes/对象。encode：LIMIT_CONFIG → HOST_INTENT（完整 record 与全部载体类型/宽度/u64规范）→ VERSION → KIND → LIMIT_OUTPUT → UNUSED_AMOUNT。对旧 Go 可表示 host，后五项与旧规则相同；JS 特有错误只在 HOST_INTENT。

decode：LIMIT_CONFIG → HOST_BYTES（基础 carrier/backing）→ LIMIT_INPUT → HOST_BYTES（索引/extra 与 snapshot copy）→ TRUNCATED(header) → DOMAIN → VERSION → PURPOSE → ENTRY → KIND → TRUNCATED(body) → TRAILING。formatNativeAmountLE 只接受严格 32 字节 carrier，否则 HOST_BYTES。Limits shape/descriptor/数字异常全部 LIMIT_CONFIG。旧完整 raw 字节与旧拒绝样本结果不变。

Node 运行时对 getter/proxy、SAB/resizable/detached、subarray/额外 own key 的探针必须实际执行；Python 新资料只证明 JSON 可描述的 host/canonical integer/金额事实，不假装模拟 JS 对象。复用旧 87 个独立字节样本验证新 TS，不重新运行旧 Go/Python 功能。新 reference 只使用书面契约构造新 host 资料，无真实 key/网络/API/余额。

## 接续

本模块经共享 package 入口导出，原两个 APP 仍未接实际资金操作。Node/tsc 通过不等于 Hermes/Android/iOS；原生运行、完整展示、可信模拟与上下文、逐笔权限/安全密钥、完整签名套件与链执行仍须按统一 F2/F3/F6/F8 冻结及专业验收完成。既有 authorization 模块不改变，不把未签 codec 自动变成用户确认或 Agent 执行授权。Windows 交付取消继续适用。
