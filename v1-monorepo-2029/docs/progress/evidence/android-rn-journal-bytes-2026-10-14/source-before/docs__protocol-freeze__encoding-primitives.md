# F2 有界编码原语草案

版本：`0.1`。状态：`draft`。日期：2026-10-12。工作批次：`F2-CODEC-20261012 / M0.04`。

本草案只定义可独立核对的 Borsh 原语子集及参考 codec 的输入、输出和资源边界，供完整 F2 编码与身份冻结继续使用。它不定义区块、交易、QC、签名域、网络身份或 P2P 帧，不改变 [统一规范的身份与账本约束](../protocol-v1.md#3-身份编码与账本不变量)。F2 全部格式、衔接及适用审查完成前仍未冻结，F1–F8 完整门槛继续适用。

本批参考代码是独立验证工具，不接入节点、钱包、管理端或实际通信路径。Node 与 Python 在同一 Windows 主机上核对字节，只能提供跨运行时证据；Go、RN/Hermes、Android/iOS、原生跨平台、真实通信及专业安全审查均为 `not_run`。Windows 构建、打包与相关工具链安装继续停止。

## 1. 依据及解释边界

[官方 Borsh 规范](https://github.com/near/borsh/blob/694a5b447ed1a20169e5cb524c1f9117c15a220d/README.md#specification) 固定了整数小端、动态容器 `u32` 长度、固定数组逐元素、枚举 `u8` 序号及 Option 标志。其 String 表格的伪码应与官方实现核对：[Rust serializer](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/ser/mod.rs) 将字符串 UTF-8 字节作为 slice 序列化，仅有一个长度前缀；[Rust deserializer](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/de/mod.rs) 对 bool/Option、UTF-8 和完整 slice 进行严格检查。来源版本、HTTP 读取时间及 LF 摘要见 [sources.json](../progress/evidence/f2-codec-2026-10-12/sources.json)；核对方法见 [来源说明](../progress/evidence/f2-codec-2026-10-12/source-notes.md)。

以下宿主类型、子集范围、资源硬帽和错误分类属于本项目参考验证工具的工程细则，不宣称由 Borsh 规定。生产网络参数、全消息 schema 和协议版本必须另行集中冻结，不能把参考工具的限制当作验证者人数或业务资源上限。

## 2. 契约与输入值

触发条件是调用方显式给出受支持的 schema 和一个完整值，或一个完整编码对象的字节。编码成功输出独立的 `Uint8Array`；解码成功输出下表规定的宿主值。任何失败明确返回带稳定 `code` 的错误，不返回部分成功，不截断、不取模、不替换字符、不猜测类型或旧版本。调用没有网络、持久化、签名或账本副作用。

参考 JS API 为 `encode(schema, value, limits?)`、`decode(schema, bytes, limits?)`。解码输入必须为本运行时普通 `Uint8Array`，不把字符串、数组、JSON 或其他对象自动转成协议字节。schema 是调用方预先选定的类型说明，不从 payload 内推断或远程加载。

JS 宿主边界属于此参考工具：schema、limits 和 Option/Enum 值对象必须具有恰好 `Object.prototype` 的原型及规定的 own data 字段；拒绝 null prototype、Proxy、accessor、未知字段、symbol 和非 enumerable 的额外字段。Enum variants 必须为普通稠密 `Array.prototype` 数组，仅有合法 own 索引及 length。字节只接受原型恰好为 `Uint8Array.prototype`、没有额外 own 字段的值；Buffer、subclass、Proxy、SharedArrayBuffer 后端和已 detached 的字节拒绝。Node 的宿主对象检查不是 RN/Hermes 已验证的移植方案，也不承诺隔离已被修改的宿主内建原型或任意调用方的运行时副作用。

| schema                                    | JS 值                             | 规范字节                                  |
| ----------------------------------------- | --------------------------------- | ----------------------------------------- |
| `u8` / `u16` / `u32`                      | 对应范围内的整数 `Number`         | 固定 1 / 2 / 4 字节，小端                 |
| `u64` / `u128`                            | 对应范围内的 `BigInt`             | 固定 8 / 16 字节，小端                    |
| `bool`                                    | 仅 `false` / `true`               | 仅 `00` / `01`                            |
| `unit`                                    | 仅 `null`                         | 零字节                                    |
| `bytes`                                   | `Uint8Array`                      | `u32LE(字节数)` 后直接跟字节              |
| `string`                                  | 由 Unicode 标量构成的 `string`    | `u32LE(UTF-8 字节数)` 后直接跟 UTF-8 字节 |
| `{ type: 'fixedbytes', length: N }`       | 恰好 N 字节的 `Uint8Array`        | N 个字节，无长度前缀                      |
| `{ type: 'option', value: LEAF }`         | `null` 或 `{ some: LEAF_VALUE }`  | None 为 `00`；Some 为 `01` 后跟叶值       |
| `{ type: 'enum', variants: [LEAF, ...] }` | `{ index: N, value: LEAF_VALUE }` | 数组下标 N 的 `u8` 后跟对应叶值           |

`LEAF` 仅允许前七类原语或 `fixedbytes`；Option 和 Enum 最多包一层。schema 对象只接受表中字段，未知字段、空枚举、过量枚举项、非法固定长度和嵌套容器都拒绝。枚举序号来自显式 schema 的位置，不使用 Rust 代码的自定义 discriminant、宿主名称排序或字段自动排序。value 对象只接受对应字段；Some unit 使用 `{ some: null }`，不能与 None 混同。

EP01：宽度为 w 的无符号整数只接受 `0 <= x <= 2^w - 1`，恰好占 w/8 字节，不采用 varint。负数、分数、NaN、Infinity、错误宿主类型及越界值拒绝；JS 无符号整数值和 Enum index 还拒绝 Number 的 `-0`。特别是 `u64/u128` 一律不接受 Number，即使当前数字较小；不得先接受已损失精度的 Number 再转 BigInt。Python 参考值使用任意精度 `int`，按同一位宽检查，并排除把 `bool` 当整数。schema 长度及 limit 是宿主配置，参考工具把 `-0` 按 0 处理；它们不是编码载荷中的另一种零字节表示。

EP02：动态字节和字符串长度是内容字节数，只写一个四字节小端前缀。`"中"` 为 `03000000e4b8ad`，不是一个字符长度，也不是重复写 Vec 前缀。固定字节数组没有长度；`fixedbytes(0)` 与 unit 均可为空字节对象，但只能由各自显式 schema 解读。

EP03：UTF-8 解码严格拒绝过长表示、截断、多余续字节、编码的 surrogate 和超过 U+10FFFF 的值，不以 U+FFFD 替换。编码前拒绝 JS 单独高/低 surrogate，配对 surrogate 可表示正常 Unicode 标量。保留合法 U+FEFF、NUL 和 U+FFFD；不剥 BOM，不做 NFC/NFD 归一化。`"é"` 与 `"e\u0301"` 是不同值、不同字节；接受一种表示不授权把另一种替换进去。

EP04：bool/Option 的 tag 只能为 0 或 1；Enum 的 tag 必须小于其 schema 变体数。None 不携带内容，Some 和有负载的 Enum 不允许截断。未知 tag 不作为默认值或未来版本接受。

EP05：顶层解码必须完整消费输入；任何剩余字节均为 `TRAILING`。从串联流中截取对象、帧边界、流取消和增量解析属于后续通信格式，不能用本 API 的部分消费能力绕过，因为本 API 不提供部分成功。

## 3. 有界资源和失败分类

以下数字只固定本批参考工具的硬帽和默认值。调用方可逐项收紧，不能调大；未知 limit、非安全整数、负值和超过硬帽的值属于 `LIMIT_CONFIG`。所有字节类上限允许 0，枚举项数下限为 1。

| limit                | 默认值及硬帽 | 检查对象                       |
| -------------------- | ------------ | ------------------------------ |
| `maxInputBytes`      | 65536        | 完整解码输入字节               |
| `maxOutputBytes`     | 65536        | 完整编码结果，包含 prefix/tag  |
| `maxCollectionBytes` | 16384        | `bytes` 内容字节               |
| `maxStringBytes`     | 8192         | `string` UTF-8 内容字节        |
| `maxFixedBytes`      | 16384        | 固定字节数组 schema 长度及内容 |
| `maxEnumVariants`    | 64           | Enum schema 项数               |

EP06：解码在读取字段前检查完整输入上限；动态长度先检查对应限制，再检查剩余字节，之后才构造值。恶意 `ffffffff` 声明不能诱导分配 4 GiB。固定长度必须在 schema 检查时受限，Enum schema 遍历必须受限，不接受递归 schema。宿主输入已有占用内存并不由本 codec 消除，实际网络接收层仍须有独立帧限额和流预算。

EP07：编码先核对 schema、值、各内容长度和总输出长度，再分配输出；字符串的 UTF-8 字节预算及 surrogate 检查在生成输出之前完成。长度算术必须精确，不发生回绕。允许收紧后 bytes 内容符合自身上限但加 prefix 违反输出上限，此时编码拒绝。

EP08：解码成功值与输入存储不共享可变字节视图；调用方修改原始输入不能改变已返回的 bytes/fixedbytes 值。编码不修改调用方的字节或 schema。共享和 detached 字节输入按上述 JS 边界拒绝，不尝试在共享内存竞争中取得快照；本批不验证其他线程或被修改内建原型的运行时。

| 错误 code                           | 单独失败条件                                                  |
| ----------------------------------- | ------------------------------------------------------------- |
| `TYPE` / `RANGE`                    | 宿主类型错误 / 整数越界或固定字节值长度不符                   |
| `SCHEMA`                            | 不支持的 schema、字段、嵌套或固定长度                         |
| `LIMIT_CONFIG`                      | 非法 limit 配置                                               |
| `LIMIT_INPUT` / `LIMIT_OUTPUT`      | 完整输入 / 编码结果超过上限                                   |
| `LIMIT_COLLECTION` / `LIMIT_STRING` | 动态字节 / UTF-8 内容预算超过上限                             |
| `TRUNCATED` / `TRAILING`            | 字段或负载缺失 / 完整对象后仍有数据                           |
| `TAG`                               | bool、Option 或 Enum 的非法字节 tag，以及编码 Enum index 非法 |
| `UTF8` / `SURROGATE`                | 解码 UTF-8 非法 / 编码字符串含单独 surrogate                  |
| `VALUE_JSON`                        | 仅测试向量的显式值适配失败，不是协议线格式                    |

EP09：错误分类不声称覆盖整个生产链错误空间；包含多个同时无效条件的输入，以本批固定实现的校验顺序及对应向量为准。外层调用不能把失败降格为默认值，也不能通过重试 JSON 解析实现另一种成功路径。

## 4. 核对向量和验收

EP10：向量文件是测试资料的 JSON，`hex` 字段提供期望字节；它不是 P2P 或签名载荷。大整数使用明确 `{ decimal: "…" }` 测试包装，只有适配器按 schema 转成 BigInt/int；codec 不接受该包装或裸十进制字符串代替整数。合法十进制只采用 `0` 或无前导零的正整数文本，不能通过 Number 中转。字节测试值采用明确 hex 包装；不自动判断任意 JSON 对象。

EP11：正向向量至少核对各整数零、最大值、小端高低字节、超过 2^53 的值、空和非空 byte/string、UTF-8 多字节及非 BMP、BOM、bool、Option None/Some 与有限 Enum。期望 hex 必须可从原语规则或独立参考实现核对，不能仅以本实现 encode 后 decode 成功证明格式正确。

EP12：反向及编码拒绝向量至少覆盖完整与字段截断、trailing、非法 tag、非法 UTF-8/单独 surrogate、整数越界/宿主类型、各长度预算边界、巨大声明但没有负载、非法或嵌套 schema 和非法 limit。Node 核对期望字节及各错误 code；Python 独立参考核对可由 JSON 表达的字节真值及接受/拒绝事实，不实现 Node 错误 code 映射。独立参考不能导入 JS codec 或把其输出当期望值。Proxy、accessor、hidden/symbol extras、Buffer/subclass/shared/detached 和输入/输出别名另外作为 JS 宿主探针，不能计作 Python 同域覆盖或原生平台验证。

EP13：实际运行报告须记录命令、退出码、环境、向量数量与 LF 源码摘要，并区分固定向量、生成向量及异常探针的范围。格式、源码检查、差分结果、独立工程审查或链接通过均不等同于专业协议审查、真实通信测试或冻结批准。

EP14：F2 后续仍须集中定义所有交易/区块/QC/网络消息 schema、固定签名域和用途、networkID/chainID/genesisHash 编码、域内版本、nonce 与反重放、hash/BLS PoP/suite/DST、位宽与错误边界、生产资源预算、客户端与 Go 核对、真实发送/接收向量及与 F1/F4/F5/F7/F8 的组合。本批不选这些参数或实现。不包括有符号整数、float、Map、Set、通用 Vec/Struct、递归容器或 Result；拒绝它们是当前子集范围，不能据此宣称 Borsh 完整实现。
