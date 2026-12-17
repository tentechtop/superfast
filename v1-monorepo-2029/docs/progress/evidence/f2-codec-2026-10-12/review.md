# F2 编码原语独立工程审查

批次：`F2-CODEC-20261012`；工作包：`M0.04`。状态：`passed`，仅限本批有界离线原语的独立工程审查。初期发现的源值与路径保护问题已修复并核验，未发现该限定范围内仍未关闭的具体缺陷；这不是完整 F2、专业安全审查或协议冻结批准。

审查者独立阅读根 AGENTS、`docs/engineering-standards.md`、`docs/protocol-v1.md` §3 与 P2P 基线。只核对 `tests/protocol/encoding/` 新增离线原语候选，不改生产节点或旧 F1 固定产物。Node 与 Python 在同一 Windows 主机的结果不能代表 Go、Android、iOS、Linux或真实 P2P 发送/接收路径。专业审查、完整 F2 与协议签名域冻结均为 `not_run`。

## 来源与核对方法

独立浏览了 [Borsh 官方规范](https://borsh.io/) 与 [官方 Rust 序列化实现](https://github.com/near/borsh-rs/blob/master/borsh/src/ser/mod.rs)、[官方 Rust 反序列化实现](https://github.com/near/borsh-rs/blob/master/borsh/src/de/mod.rs)。官网伪码不能被解释成字符串有两份长度：Rust 字符串按字节 slice 序列化，只有一个 u32 长度。整数小端、严格 bool/Option、UTF-8 字节长度、固定数组及枚举布局是本次核对的事实范围。规范 owner 另保存固定提交的来源和摘要；上述 master 链接只说明独立阅读位置。

审查使用固定字节真值和非法输入直接调用，不将相同实现的 roundtrip 当独立 oracle。额外核对预算在扫描/分配前检查、源对象不会在验证后改变、未知字段与调用方限额不会被静默忽略、字节输入与输出不会发生危险 alias。

## 前修真实诊断

命令：`node .build/f2-review-initial.mjs`。实际退出码：`0`（诊断脚本按每例输出观察结果，**不代表这些例子通过**）。初始 `codec.mjs` LF SHA-256：`e60bf687c429ba1824f76f5b436293fcac1c6c14b845fbc53dd45231210fd631`。

| 诊断                                                    | 实际观察                              | 结论                           |
| ------------------------------------------------------- | ------------------------------------- | ------------------------------ |
| `Some<bool>` accessor 首次 false、再次非 bool 字符串    | 两次读取，成功返回 `0101`             | 失败：验证与写入读取不同值     |
| `Some<string>` accessor 首次 `aaa`、再次 lone surrogate | 两次读取，成功返回 `0103000000efbfbd` | 失败：非法源字符串被替换后编码 |
| `Some<u8>` 自有 non-enumerable 额外字段                 | 成功返回 `0101`                       | 失败：额外源字段被忽略         |
| 字符串 `03000000efbbbf`                                 | 解出 U+FEFF                           | 符合：保留 BOM 字节语义        |
| 字符串 `03000000eda080`                                 | `UTF8`                                | 符合：拒绝代理项 UTF-8         |
| 字节串 `ffffffff`                                       | `LIMIT_COLLECTION`                    | 符合：长度预算先拒绝           |

以上初期失败已发送给实现 owner 与 root；原始失败不删除。owner 收紧自有数据属性、隐藏/符号字段、数组 holes 和预算前置检查后，在增量源码 LF SHA-256 `26c782490e480297030aef5d8a4b44e23d64425d571aa61fcd1b3606791203b9` 下重新执行同一诊断：前三例均返回 `TYPE`，两个 accessor 的调用次数均为 0；后三例保持原本符合的结果。

命令 `node .build/f2-review-typed-initial.mjs` 在同一增量源码下实际退出 0：自有 `length` shadow 的字节输入及自有 `subarray` shadow 的字节输入均返回 `TYPE`。这两例是在修复后执行，不编造成已经观察到的前修失败。

独立按 `sources.json` 的三个固定提交 raw URL 使用 PowerShell `Invoke-WebRequest` 重新读取，仅在内存中规范 CRLF 为 LF、计算 UTF-8 SHA-256 与长度。实际命令退出 0，三个 HTTP 均为 200，摘要和 UTF-8 字节数分别核对为 11736、21161、37632；全部与来源记录相符。未导入或执行上游代码。

## 最终结果

独立 `node .build/f2-review-final.mjs` 首次实际退出 0：55/55 直接检查符合，其中 13 项同时将编码结果对照固定 hex、将固定 hex 解码后对照宿主值。首次检查开始/结束的 codec LF SHA-256 一致为 `7c65341b8287eedc6e733982b43cb734cd0985a0d774815c97303cebf3577bce`。五源格式与修改固定后，同一诊断按最终 codec LF SHA-256 `526bf3ae0084656cf3d7582432963571c9763ab64cfeab1f85958a1cab3cbde7` 重新实际执行，退出 0、55/55 符合、前后摘要相同。包含 LE/BigInt、Unicode/BOM、tag、截断/trailing、资源、Proxy/accessor/隐藏字段、字节类型与 4 项 copy/offset 事实。可持久复现的 [review-probe.mjs](review-probe.mjs) 与 [实际报告](final-review-probe.json) 由 root 保存并真实再运行；报告记录实际 raw 脚本命令和脚本摘要。

另在静态审查中发现原 runner 的源路径保护使用大小写敏感比较，Windows 上大写 `VECTORS.json` 能指向同一实际源文件；**未执行该破坏路径**。owner 将报告输出限定为本批证据目录中的 `final*-node.json` / `wip*-node.json`，并要求 unit 的 pass=tests、skip/todo/cancelled/fail 全为 0。

修复后实际 `node .build/f2-review-cli.mjs` 退出 0；4/4 子进程拒绝符合预期（每次真实退出 1）：大写固定源名、`current.json`、工作区外路径及 `sources.json`。向量文件原字节摘要在检查前后未变化。该检查只证明这四个拒绝路径，不声称对任意文件系统条件提供隔离。

持久化的 [CLI 诊断](review-cli-probe.mjs) 与 [实际报告](final-review-cli-probe.json) 对应上述 4 个只读拒绝例；每个子进程的真实退出码及父脚本退出 0 分别记录，不能将拒绝退出 1 误称为测试失败。

独立静态审查确认 Python 改用标量 UTF-8 字节计算，在生成 UTF-8 payload 前检查内容和完整输出预算，显式 null limits 不再回落默认值。实际命令 `python .build/f2-review-python.py`（使用本批报告记录的 Python 3.12.14 绝对可执行路径）退出 0、7/7 符合：字符串字节上限、含前缀的输出上限、显式 null limits、lone surrogate、非法 UTF-8、BOM 保留及 u128 固定字节真值。此参考不导入 JS codec，不映射 Node 错误 code。

另实际 `node .build/f2-review-extra-cli.mjs` 退出 0：Python 和 interop 对输出 `current.json` 分别真实拒绝退出 2 与 1，状态文件原字节摘要前后相同。只代表两个命名边界路径；既有本机文件占用和宿主内建原型完整性不由此证明。

独立 `node .build/f2-review-bindings.mjs` 实际退出 0，重新读取五份正式报告并核验 26 个本地 SHA-256 引用：Node 6、Python 8、interop 9、两个诊断脚本 2、诊断中的 codec 1。全部与当前源或固定派生向量相符。Node 报告所嵌 unit stdout 与独立 raw stdout 逐字相同，137 tests/pass 与零 fail/cancelled/skipped/todo 一致；三个正式执行矩阵均非空且报告 `sourceStable` / `sourcesUnchangedDuringRun` 为真。

| 已审实际证据                                                   | 结果与覆盖                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [final-node.json](final-node.json) 及 stdout / exit-code       | 137/137 unit；42 合法与 85 拒绝向量，共 127 项；6 固定源摘要；实际外层/内层退出均 0       |
| [final-python.json](final-python.json) 及 stdout / exit-code   | 127 项固定字节或独立拒绝事实；8 源摘要；实际退出 0；不验证 JS 特殊宿主对象或 Node code    |
| [final-interop.json](final-interop.json) 及 stdout / exit-code | 235 项 Python 独立产生的整数/Unicode 字节事实由 Node 对照；9 源/输入摘要；实际退出 0      |
| [final-review-probe.json](final-review-probe.json)             | 55 项独立直接检查，含 13 个固定 literal；实际退出 0                                       |
| [final-review-cli-probe.json](final-review-cli-probe.json)     | 4 个 Node 报告路径只读拒绝；父脚本实际退出 0                                              |
| [wip-initial-tests.json](wip-initial-tests.json) 与原 stdout   | 初期 unit 真实退出 1；metadata 正则错拒有效 code `UTF8`，修正证据保留，未删除有效编码测试 |

## 限定结论和剩余门槛

工程核对覆盖 EP01–EP13 的本批子集：宽度/LE/宿主整数、UTF-8、一次动态前缀、严格 tag、完整消费、局部硬帽、无返回字节 alias、显式测试包装、固定 literal/独立参考与真实报告。实现只接受叶或单层 Option/Enum，没有递归 schema；资源帽和 host 类型限制属于离线工具，不能作为生产消息参数或验证者人数上限。Node intrinsic/Proxy 边界的验证只适用于本机 Node；Python 独立字节事实不扩大这一覆盖。

EP14 所列全消息、签名域/用途、BLS/PoP/DST、hash、网络/创世隔离、帧/version、nonce/反重放、生产预算与 Go/RN 实现、真实发送/接收以及与 F1/F4/F5/F7/F8 组合均未完成。Go、Android/iOS、Linux 原生编码验收、上游 Rust 实际执行及专业协议/密码学安全审查继续 `not_run`。不能由本批报告宣称完整 Borsh、完整 F2、完整链或钱包资金授权可用；Windows 构建、打包和工具链安装保持停止。
