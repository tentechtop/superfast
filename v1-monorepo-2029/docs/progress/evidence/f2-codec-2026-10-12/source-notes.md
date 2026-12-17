# F2 原语来源核对

工作批次：`F2-CODEC-20261012`。核对日期：2026-10-12，UTC 实际读取时间见 [sources.json](sources.json)。本记录仅解释 [编码原语草案](../../../protocol-freeze/encoding-primitives.md) 的来源，未执行上游 Rust 工程，也未复制上游实现进入本仓库。

先实际浏览 [Borsh 官方网站](https://borsh.io/) 及其 [官方仓库](https://github.com/near/borsh)，再读取固定 commit 的规范和 serializer/deserializer。GitHub commit API 实际返回规范修订 `694a5b447ed1a20169e5cb524c1f9117c15a220d`、Rust 修订 `c9a2ed48927612db0d1329d54a12ced2035b4f20`；采用固定修订而不以可变化的 master 作为本批身份。三个 raw 文本实际 HTTP 200，按 UTF-8 文本 CRLF→LF 后计算 SHA256、字节数及行数，摘要是外部来源身份而不是本项目产物冻结批准。浏览器展示行号可能经过网页文本处理，因此本记录用源码符号定位。

| 来源                                                                                                                   | 读取位置                                     | 对草案的影响                             |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| [S1：规范](https://github.com/near/borsh/blob/694a5b447ed1a20169e5cb524c1f9117c15a220d/README.md#specification)        | Specification 原语表                         | 保持既有 Borsh 方向；子集不是完整实现    |
| [S2：serializer](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/ser/mod.rs)  | `str` / `String` → `[T]` → `serialize_slice` | 消除 String 表格的双长度歧义；不是双前缀 |
| [S3：deserializer](https://github.com/near/borsh-rs/blob/c9a2ed48927612db0d1329d54a12ced2035b4f20/borsh/src/de/mod.rs) | `try_from_slice` / bool / Option / String    | 完整对象、严格 tag 和 UTF-8 的依据       |

资源帽、宿主类型、拒绝单独 surrogate、BOM 保留和无归一化属于草案明确要求，不能只从“Borsh”名称推定每个宿主库都符合。后续必须在固定向量中实测。Node 的 Proxy/accessor、普通原型、额外 own 字段及共享/已 detached 字节拒绝需要独立宿主探针，Python 字节向量比较不能覆盖这些 JS 对象。本批未验证生产 Go、RN/Hermes、原生平台、签名/哈希、真实通信、全消息 schema 或专业审查；这些门槛维持 `not_run`，F2 全集仍未冻结。
