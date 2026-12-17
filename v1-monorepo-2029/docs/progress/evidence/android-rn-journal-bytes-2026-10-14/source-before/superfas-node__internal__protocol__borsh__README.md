# Go 有界 Borsh 原语候选

版本 `0.1.0`，状态 `draft`。依据 [EP01–EP13 原语草案](../../../../docs/protocol-freeze/encoding-primitives.md)，只处理无符号整数、bool、unit、动态/固定字节、UTF-8 string，以及一层 Option/Enum。字节规则与既有 Node/Python 原语参考一致；本包不提供 JSON 协议回退。

它目前未接入节点运行入口、P2P、交易、区块、QC、身份或钱包签名。完整 F1–F8 冻结、真实发送/接收、专业协议审查及资金授权门槛保持未完成，不能凭本包编译或字节核对宣称节点已能出块/转账。

## API 与宿主类型

```go
encoded, err := borsh.Encode(schema, value, borsh.DefaultLimits())
decoded, err := borsh.Decode(schema, encoded, borsh.DefaultLimits())
```

`Schema` 具有 `Kind string`、`Length uint32`、`Value *Schema`、`Variants []Schema`。普通叶类型仅设置 Kind；fixedbytes 另设置 Length；option 使用 Value 指向叶 schema；enum 使用非空且有界的 Variants 叶列表。未使用字段必须为零或 nil，非 nil 的空 Variants 也属于多余字段。Go struct 的零字段没有 JSON 字段“是否出现”的语义；本包不解析 JSON schema。嵌套 Option/Enum、递归 schema、未知 Kind、过长 fixedbytes 和过量枚举项均拒绝。

| Kind                 | 精确 Go 动态类型                     | 解码类型    |
| -------------------- | ------------------------------------ | ----------- |
| u8 / u16 / u32 / u64 | uint8 / uint16 / uint32 / uint64     | 相同类型    |
| u128                 | UInt128{Lo, Hi uint64}               | 相同类型    |
| bool / string        | bool / string                        | 相同类型    |
| unit                 | nil interface                        | nil         |
| bytes / fixedbytes   | []byte，包括 typed nil []byte        | 独立 []byte |
| option               | nil 为 None；Some{Value any} 为 Some | 相同结构    |
| enum                 | EnumValue{Index uint8, Value any}    | 相同结构    |

不自动窄化、取模或接受 int、float、大整数文本、不同的自定义命名类型、指针及任意对象替代原生值。Go alias（如 type A = uint64）与原类型相同，仍允许；type A uint64 是不同的命名类型，拒绝。UInt128 的 Lo 为低 64 位，Hi 为高 64 位，小端编码先 Lo 后 Hi。Go 静态无符号位宽本身限制数值；错误动态类型返回 `TYPE`，不是先转换后检查。Some{Value:nil} 表示 Some unit，与 None 的 `00` 明确区分。typed nil pointer 不是 nil interface，拒绝把它当 unit 或 None。

Go string 可存任意字节，编码时使用严格 UTF-8 验证；无效序列、编码的 surrogate、过长表示与超过 U+10FFFF 的字节拒绝为 `UTF8`。Go 不接受 JS 单独 UTF-16 surrogate 作为正常字符串，因此没有 `SURROGATE` 宿主分支。BOM、NUL、合法 U+FFFD 保留；不做 Unicode 规范化。

## 资源、错误与所有权

Limits 显式传入六个 uint32 字段。`DefaultLimits()` 每次按值返回原语参考硬帽：Input/Output 为 65536，Collection/Fixed 为 16384，String 为 8192，EnumVariants 为 64。调用者只能收紧，各字节预算可为 0，EnumVariants 必须至少 1；Limits 零值无有效 enum 预算，返回 `LIMIT_CONFIG`，不能当默认配置。硬帽是本参考候选工具预算，不是生产链参数。

Encode 先验证 Limits、Schema、精确值类型、UTF-8/内容长度及包括 prefix/tag 的总输出长度，再分配独立结果。长度以 uint64 计算且在转换 int 前受小硬帽限制。Decode 在读 payload 前检查整个输入预算，动态长度在剩余字节与资源检查后才进入视图；UTF-8、tag 和完整消费均通过后才为返回 bytes/string 分配。恶意 `ffffffff` 声明拒绝，不据其分配。失败返回 nil 和 `*Error{Code, Detail}`，不返回部分成功或默认值。

错误分类包括 `TYPE`、`RANGE`、`SCHEMA`、`LIMIT_CONFIG`、`LIMIT_INPUT`、`LIMIT_OUTPUT`、`LIMIT_COLLECTION`、`LIMIT_STRING`、`TRUNCATED`、`TRAILING`、`TAG`、`UTF8`。同时有多个错误时按本实现验证顺序及固定向量核对；不宣称与所有 JS 宿主异常具有同域错误顺序。

返回字节不与输入共享可变存储，编码不修改值或 schema；解码即使嵌套在 Some/Enum 中也复制字节。包没有全局可变状态，调用间可并发复用只读 schema、limits 和字节。调用者必须在调用期间保持 schema/值/输入稳定；该包不为外部并发写入提供锁或数据竞争快照，标准 Go 数据竞争规则仍适用。

## 验证与平台边界

`codec_test.go` 使用独立字面量核对整数小端与原生动态类型、UTF-8/BOM/NUL、Option/Enum，并覆盖非法 schema/tag、每种整数截断、trailing、巨大声明、原生类型错误、收紧/零资源预算、结果拷贝及只读并发复用。root 的离线 fixture 子包另核对固定 Node/Python 向量；JSON 仅为测试资料适配，未接入生产路径。

本批只允许使用已有 Go 工具链生成 Linux/amd64 ELF，并由已有 WSL Ubuntu 实际执行。Windows 目标构建、打包和工具链安装继续停止。Linux ELF 的实际执行证据与构建命令由独立运行者保存；此 README 不自行宣称未运行的测试通过。Linux 原生编译/race、RN/Hermes、Android/iOS 和真实网络收发另保留未验证范围，详见 [本批证据](../../../../docs/progress/evidence/f2-go-2026-10-12.md)。
