# Node 原语编码验证记录

日期：2026-10-12。批次：`F2-CODEC-20261012 / M0.04`。参考 codec 版本 `0.1.0`；[原语规范](../../../protocol-freeze/encoding-primitives.md) 仍为 draft，完整协议冻结未完成。

| 要求                                     | 实现                                                     | 实际验证与结果                                                                                                                    | 覆盖边界                                              |
| ---------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 固定位宽、小端、无精度损失               | `codec.mjs` 的 `uintValue` / `writeUint` / `Reader.uint` | 固定 hex 包含所有整数零、最大值、高位、小端、超过 2^53 和 u128；类型与溢出负例均匹配                                              | 无 signed integer、float 或生产资金编码               |
| bytes/string 单一长度、fixedbytes 无前缀 | `encodedSize` / `writeValue` / `Reader.value`            | 字面量包含空值、非空值、长度与总输出边界；声明 `ffffffff` 在负载读取前拒绝                                                        | 只有动态字节，未实现通用 Vec/Struct                   |
| 严格 UTF-8、BOM 保留、无自动归一化       | `utf8Length` 与 fatal/ignoreBOM decoder                  | ASCII、NUL、中文、非 BMP、BOM、NFC/NFD 与过长/续字节/surrogate/越界负例匹配                                                       | 未验 RN/Hermes 原生移植                               |
| bool/Option/Enum tag 与完整对象边界      | `schemaFor` / `Reader.value` / `decode`                  | 固定 bool/Option/Enum 向量、全部 2–255 bool/Option tag、截断及 trailing 被拒绝                                                    | 仅叶类型或一层 Option/Enum，无生产消息 schema         |
| 资源和 schema 上限                       | `limitsFor` / `schemaFor` / `encodedSize` / `Reader`     | 零限制、恰好限制、超限、未知字段、扩大硬帽、嵌套与巨大声明被拒绝                                                                  | 参考帽，不是网络、业务或验证者规模参数                |
| 宿主 data 输入及不别名                   | 类型入口、固定 TypedArray intrinsic 与复制               | accessor 调用为 0；Proxy、hidden/symbol extras、typed shadows、Buffer/subclass/shared/detached 拒绝；修改源字节不能改变成功返回值 | 不承诺隔离被修改的内建原型；Python 不覆盖这些 JS 探针 |
| 真实 runner 门禁与写出范围               | `run.mjs`                                                | 137/137 tests，通过数等于总数，fail/cancelled/skipped/todo 都为 0；CLI 对源码/错误大小写/其他 evidence 路径拒绝，向量文件未变化   | 本地离线工具，无真实通信或专业审查                    |

正式命令 `node tests/protocol/encoding/run.mjs --output docs/progress/evidence/f2-codec-2026-10-12/final-node.json` 的外层实际退出码为 0，子测试进程实际退出码也为 0。报告包含 42 条合法字面量的实际 encode hex 与直接 decode 期望字节所得值、85 条非法输入的实际拒绝 code，共 127 条匹配。测试期待字节来自固定字面量，不能仅以 encode/decode 自我 roundtrip 宣称规范正确。

[final-node.json](final-node.json) 记录六份绑定文件（五份本目录源码及规范）的完整 LF SHA256、Node v24.16.0/win32/x64、命令、每条结果与子进程 TAP 原始输出；运行前后摘要相同。实际外层 stdout/exit 和子测试 stdout/stderr分别存于同目录。五份 owned 源强制空 ignore 的 Prettier check 实际退出码 0，见 `final-node-format.stdout.txt` 与 `final-node-format.exit-code.txt`。

首轮实际测试曾为 136 项、135 通过、1 失败：向量元数据的错误 code 正则只允许字母/下划线，因此拒绝合法 code `UTF8` 中的数字。这是测试元数据检查错误，修正为允许数字；原始 [wip-initial-tests.json](wip-initial-tests.json) 和 [stdout](wip-initial-tests.stdout.txt) 保留。该首轮发生在五源完整冻结前，未记录完整源绑定，不能替代正式报告。独立 reviewer 在早期代码中发现 accessor/隐藏字段可绕过预检，工程修正及前后直接探针由 reviewer 另记，未抹去失败记录。

本记录不将 Python 派生向量并入 Node 字面量数量。Python 独立参考、跨运行时对比和独立审查由各自报告记录。Go、RN/Hermes、Android/iOS、真实通信、签名/身份/哈希协议、完整消息 schema、F1/F4/F5/F7/F8 组合、专业审查和冻结批准仍未由本批验收。Windows 构建、打包、工具链安装未执行。
