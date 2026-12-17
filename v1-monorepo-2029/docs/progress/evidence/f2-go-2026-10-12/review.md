# F2 Go 原语工程独立审查

批次：`F2-GO-20261012 / M0.04`。审查人：独立 AI 工程审查 Agent `f2_go_codec_review`。状态：`passed`，仅限下述工程分项。实际核对时间：2026-10-12T00:09:48Z。

本审查只覆盖新增 Go 有界 Borsh 原语及其离线验证入口，不批准完整 F2、F1–F8 冻结、密码学、真实 P2P、账本或资金业务。Windows 交付继续取消；本批实际 Go 运行应限定为 `linux/amd64` 目标 ELF 在 WSL 的运行，不能描述成 Windows 程序或 Go 原生 Linux 编译、race、Android/iOS 验证。

## 审查依据及独立方法

已读根 AGENTS、AI_HANDOFF、current/NEXT 与 [EP01–EP14 草案](../../../protocol-freeze/encoding-primitives.md)，并独立打开旧 [来源固定记录](../f2-codec-2026-10-12/sources.json) 对应的 primary 文本：

- [官方 Borsh 规范固定版本](https://github.com/near/borsh/blob/694a5b447ed1a20169e5cb524c1f9117c15a220d/README.md#specification)：固定宽度整数小端、动态字节 u32 长度、固定数组无前缀、Enum u8 序号与 Option 0/1。
- [官方 Rust serializer 固定版本](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/ser/mod.rs)：str 以 UTF-8 slice 序列化；slice 写一个 u32 字节长度及原始内容，避免误读网页 String 伪码而重复加长度。
- [官方 Rust deserializer 固定版本](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/de/mod.rs)：bool/Option 严格 0/1，String::from_utf8 拒绝非法字节，完整 slice 拒绝尾随。

这些来源只支持字节事实，不规定本项目 Go 类型、资源帽、错误分类或生产网络配置。审查不导入第三方 codec，不运行上游 Rust；不以 Go 自身 encode/decode 往返生成期望字节。固定 JSON 资料与 Python 原生整数/UTF-8 派生字节是离线 fixture，不能解释为生产 JSON 协议。

## 必核边界

已静态核对 codec、作者原生测试、README、离线 fixture/checker、Linux gate 及适用检查/CI 接口。codec 的精确动态类型、u128 Lo 后 Hi、typed nil byte slice 与 interface nil 区别、单层 schema 与数量先限、uint64 长度算术、limits 按值及降帽、严格 UTF-8/BOM/NUL、读前完整输入预算、声明/剩余先验、输出分配前预算、完整消费后 payload 复制、无全局可变状态符合草案方向，并有后述实际 Linux 分项证据。没有将静态读过、测试数量或内存估计当作完整资源/协议批准。

独立 [review-probe_test.go](review-probe_test.go) 使用外部 `borsh_test` 包，通过 Go overlay 注入测试，实际 source 保存在证据目录，未修改实现。探针期望是手工字面量与独立边界事实：14 字节事实、全部 256 bool tag、16 非法 UTF-8 编码及解码、对象全部前缀截断/尾随、Go 类型/schema 拒绝、限额/所有权，以及 32 worker × 50 次交错使用不同输出限额。并发输出一致性不等于 race 运行或外部并发写入的同步契约。

## 发现与结果

1. gate 的 fixture 文件大小检查最初位于读取/JSON parse 后，unique `.build` 目录的 parent 也未核对实际路径。独立审查指出后，runner 已将文件 stat/isFile/1 MiB 检查前移，并在 mkdir 前执行真实路径包含检查；正式 gate 使用修正后的固定源执行通过。
2. fixture 的未知 operation 校验原位于 schema/limits 适配后，因此 `operation=surprise` 加坏 schema 可先触发适配拒绝并计为 passed。
3. fixture 的两条 surrogate `not_applicable` 最初只检查 ID，`lone-high-surrogate` 名字加正常 bool 值也会跳过。本审查要求 N/A 绑定实际 schema、operation 与原始 UTF-16 fixture 条件，不以测试名字证明宿主域不适用。

第 2、3 项的初读 fixture LF SHA256 是 `e78b2aa2593e29bfb5125f0def436f1f51216efabad597e9edbd71c2a50f41f7`。两条独立回归已实际 Linux overlay 复现：[before2 报告](wip-review-before2-probe.json) 的 runtime exit=1，13 源码绑定、sourceStable=true，[原始 stdout](wip-review-before2-runtime.stdout.bin) 记录两个 FAIL。unknown operation 被记作适配拒绝 passed；正常 bool 被名字跳过为 N/A。后续修复将 operation 校验前移，N/A 绑定 schema、raw value、operation、SURROGATE、无额外 hex/limits；完整独立探针中两条原回归及新增合法标量假例复验通过。

初始独立 probe 的精确源保存在 [review-probe-before_test.go](review-probe-before_test.go)，LF SHA256 `27e6c8a6c5b710d99f25bd9dceb21063112a00b0a9339ba9cb9a8c0a0812063c`，与 before2 绑定一致；最终 probe 后追加两项 guard 测试，未抹掉失败记录。首个 before probe 由于 WSL 默认 shell 解释测试 regex 而 exit=2，属于工具调用失败，不计 codec 产品反例；后续正式调用使用 `wsl.exe --exec`，实际进入 ELF。

第二轮 gate 的 [原始 literal 报告](wip-second-go-literal.json) 另有 `high-followed-by-ascii` 实际失败，保留记录。独立读取固定 vectors 确认原语 JSON corpus 恰好有三条 JS-only 非法 UTF-16 encode 值：`"\ud800"`、`"\udc00"`、`"\ud800A"`。Go 的 JSON 标准库会将这些输入替换为 U+FFFD，不能把替换后的正常 Go string 当原始 JS 值验证。最终三条 N/A 逐项固定；相同名字加普通 bool、合法 string 或字面反斜杠文本均拒绝假跳过。编码为非法 UTF-8 surrogate 的真实 Go string/wire bytes 仍由 native codec 拒绝。

## 正式结果与绑定

[final-native.json](final-native.json) 实际 exit=0，21 个命令均完成，12 LF 源码绑定及三个 ELF64/LE/x86_64 摘要保持不变。命令使用既有 Go 1.24.6 Windows 编译器，明确 `GOOS=linux`、`GOARCH=amd64`、`CGO_ENABLED=0`、`GOTOOLCHAIN=local`、`GOPROXY=off`；只为 codec、fixture tests 和离线 checker 生成 Linux ELF。实际运行环境为 WSL Ubuntu 22.04 / Linux x86_64。

- 作者 codec 测试：8 个顶层测试、121 个命名子测试实际通过；fixture 测试 4 个顶层实际通过。这些是测试组织数量，不能充当完整协议覆盖证明。
- [固定 literal 报告](final-go-literal.json)：42 valid、85 invalid 共 127 行完整保留，124 passed、3 精确 N/A；其中 47 条实际 native codec 拒绝，35 条 fixture adaptation 拒绝。正向同时核对 encode 对固定 hex，以及 decode 固定 hex 对期望值。负向只宣称接受/拒绝事实和实际 Code 记录，不宣称 Node 各错误 code 逐项同域等价；35 条适配拒绝不计为 Go codec 执行。
- [Python 原生派生报告](final-go-derived.json)：235/235 通过，不在本批重跑旧 Python/Node；Go 使用已固定的独立期望字节，不从 Go 自身 encode 生成真值。
- [独立 overlay 报告](final-review-probe.json)：actual exit=0，13 固定源、sourceStable=true；12 顶层与 371 命名子测试实际通过，完整 `^TestReview` 执行包含两条原失败回归、精确 N/A3 和六条正常标量不能跳过的 guard。
- [checker 输出 guard](final-checker-guards.json)：现存 report、输入当输出、非法名字、精确 evidence 目录外路径四次实际 Linux checker 运行均 exit=2。固定 vectors、既有 final literal/derived 的原始字节 SHA/大小前后一致，checker ELF 不变；没有覆盖旧证据。

独立只读审计实际执行 `node .build/f2-go-review-audit.cjs`，exit=0，重新计算 16 个当前 LF 源码绑定、60 个命令原始 stdout/stderr 摘要、四个 ELF 摘要及 fixture report 的输入 SHA/OS/arch/runtime，核对 before2 两个实际 FAIL 与历史 probe 恢复 hash。仅审计证据与文件一致性，不重复已通过的运行测试。

| 新增源码或集成文件               | 最终 LF SHA256                                                   |
| -------------------------------- | ---------------------------------------------------------------- |
| codec.go                         | 3ba9c58305cbcd6f4ce623db3a63a62b46c33eb4359e10f98bbd6170370fcec7 |
| codec_test.go                    | 9d956d0739a641dc7fe7d119127d80a38bda75795bc579de2e3a058c6e7b6a9a |
| borsh/README.md                  | 9e0e42d406095884aeeccc010d8900a23d768fdb2623a5ec03fdde7058680f6c |
| fixture/fixture.go               | 25d2dcfc4211c54688ee3a817581352e4198167bfcdab27330feb48125f439fa |
| fixture/fixture_test.go          | 149a7986e8406baa0a001f3df31459a71060d54ca7e844733dac3c59f22eda80 |
| cmd/check/main.go                | 440d6e84385b8d98e3e24e1441661beff4018de132c84979161e225d473672ed |
| scripts/verify-go-encoding.mjs   | 3683e2ffa059c8f6fba99fcf49138ab30441665b87aec5ac073057ce0f6ea901 |
| review-probe_test.go             | 3556c4e1d80ecd1dfb019380675a53b6db874a8693338e5cc3e8d091bc44cf02 |
| package.json                     | ef977df5e188e89a9152651355e3a9e005305133be2cd3b826b4d2e2f4c48e3a |
| scripts/check.mjs                | fc19adf414919727a64a5a0b895ad38cf37cdea25beb041b35a6604150c3bd5a |
| .github/workflows/foundation.yml | bf31e5442eda361cf4af7921c2b1ce15b5e5eb10745d1aae4e6d0b752c59b255 |

`verify:protocol:go` 要求显式 mode/output，固定 Linux target 并保存原始命令流；项目检查只在 Linux 分支追加 native gate，Foundation workflow 的 Ubuntu job 保存实际生成的 evidence。CI/race 只有配置，未远程执行；本审查没有运行完整 Windows `npm run check` 或恢复 Windows 构建。

## 保留范围

本有限工程分项通过，当前没有未修复的局部阻断发现。原语包仍为候选，未接入 production 节点入口或实际收发；没有 framing、全消息、签名域/身份/nonce/hash/BLS、持久化、共识、账本、资金、钱包业务。Linux 原生编译、race、其他架构、Go 移动宿主、RN/Hermes、Android/iOS、真实通信与具名专业协议/密码学审查均未验证；F2 与完整 F1–F8 仍未冻结。
