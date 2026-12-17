# F2 Borsh 原语参考验证

版本 `0.1.0`，状态 `draft`，工作批次 `F2-CODEC-20261012 / M0.04`。本目录实现 [原语契约](../../../docs/protocol-freeze/encoding-primitives.md) 中受限的离线 Node 标准库参考工具，不接入节点、钱包、管理端或真实通信路径。完整 F2 以及 F1–F8 冻结继续未完成；它不定义生产交易、区块、QC、签名用途或网络参数。

`codec.mjs` 提供 `encode(schema, value, limits?)` 与 `decode(schema, Uint8Array, limits?)`，成功分别返回独立字节与完整值，失败抛出 `CodecError`。整数按小端固定宽度写入；动态 bytes/string 各仅写一次 `u32LE` 内容字节长度；固定数组无前缀；bool、Option 与有限 Enum 严格检查 tag；根对象必须完整消费输入。

叶 schema 为 `u8/u16/u32/u64/u128/bool/unit/bytes/string` 或 `{ type: 'fixedbytes', length: N }`。只允许一层 `{ type: 'option', value: LEAF }` 和 `{ type: 'enum', variants: [LEAF, ...] }`。None 值为 `null`，Some 值为 `{ some: LEAF_VALUE }`，Enum 值为 `{ index: N, value: LEAF_VALUE }`。不包括 float、签名整数、Map/Set、通用 Vec/Struct、递归容器、Result、自定义 enum discriminant 或全链消息 schema。

`u64/u128` 值仅接受 BigInt，不能用 Number 中转。测试向量中的 `{ decimal: "…" }` 和 `{ hexBytes: "…" }` 由显式 `fromJsonValue` 适配；向量 JSON 与包装不是协议线格式，不提供 JSON 网络回退。`vectors.json` 的期望 hex 为逐条固定字面量，解码直接读取这些期望字节，不从本实现 encode 的结果产生期望值。NFC/NFD 不归一化，合法 BOM 与 NUL 保留，非法 UTF-8 和孤立 surrogate 拒绝。

调用方只可收紧硬帽：完整输入/输出各 65536 字节、动态 bytes/固定数组各 16384 字节、UTF-8 string 8192 字节、Enum 64 项。所有字节帽可为 0，Enum 下限 1。schema 深度固定为叶或一层包装。编码先校验再分配；解码先检查完整输入和声明长度上限，再检查剩余字节和构造值。参考帽属于验证工具，不代表生产网络参数或验证者上限。

宿主边界按契约严格限定普通 data 对象、稠密 Array 和 exact Uint8Array；拒绝 Proxy、accessor、隐藏/符号额外字段、Buffer、字节 subclass、shared/detached 内存及 own shadow 字段。字节类型检查和复制使用固定的 TypedArray intrinsic，返回集合与输入不别名。本工具不承诺隔离被修改的宿主内建原型，不作为 RN/Hermes 移植实现。

```powershell
node --test tests/protocol/encoding/codec.test.mjs
node tests/protocol/encoding/run.mjs --output docs/progress/evidence/f2-codec-2026-10-12/final-node.json
python tests/protocol/encoding/reference.py --output docs/progress/evidence/f2-codec-2026-10-12/final-python.json
node tests/protocol/encoding/interop.mjs --vectors docs/progress/evidence/f2-codec-2026-10-12/python-derived-vectors.json --output docs/progress/evidence/f2-codec-2026-10-12/final-interop.json
```

Python 命令须使用环境中已经可用的 Python 3，不为本批安装工具链。`reference.py` 按 Python 标准库整数、严格 UTF-8 和 reader 核对固定向量，并输出独立派生向量；`interop.mjs` 将 Node 直接 encode 的结果与这些 Python 字节事实比较，并直接 decode Python 期望字节。固定字面量与派生向量分别报告，不能合并成原生平台或真实通信验收。

runner 执行真实 Node tests 和逐项字面量矩阵，报告命令、实际进程退出码、环境、每条实际 hex/值或拒绝 code、五源及契约的 LF 摘要。报告输出限定本批 evidence 目录中的 `final*-node.json` 或 `wip*-node.json`，避免覆盖源码或其他责任人的记录。全部 tests 通过且没有 skipped/todo、向量相符、来源运行中未变化才报告通过。首轮失败和修正证据保留，不能以重复测试掩盖。Python 独立字节参考由另一文件提供，只验证可用 JSON 表达的字节/接受拒绝事实，不能替代 Node 宿主检查。运行结果、独立工程审查及覆盖边界见 [本批证据](../../../docs/progress/evidence/f2-codec-2026-10-12.md)。

Go、RN/Hermes、Android/iOS、真实发送/接收、生产签名与身份编码、跨 F1/F4/F5/F7/F8 组合以及专业安全审查均不在本批验证范围，不能从这里的原语通过推定完整 Borsh、协议冻结或链实现通过。Windows 构建、打包和工具链安装仍停止。
