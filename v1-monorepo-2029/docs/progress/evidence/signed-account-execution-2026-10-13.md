# 完整签名到账户提交组合前置

批次 `F3-SIGNED-ACCOUNT-EXECUTION-20261013`，工作包 M0.04。新增隔离执行器把已有共享签名封装、真实密码学主体匹配与另一对话交付的账户 store 接起来：完整签名验证 → 给定状态计算 → 提交前重新计算 → 一次内存发布 → 完整开发回执。它尚未连接产品钱包或节点 RPC；初始状态未认证，回执不具有区块最终性。

## 实现与权属

- 契约：[signed-account-execution-candidate.md](../../protocol-freeze/signed-account-execution-candidate.md)。实现与消费者测试：`tests/protocol/account-execution-candidate/`；实际共享编码生产器：`tests/protocol/account-execution-client/run.cjs`。
- `PrepareEnvelope` 先调用既有 accountproof，随后从匹配器持有的完整封装提取 raw 并调用私有 store。外部不能注入已验证标志、Match 或 store。opaque handle 绑定整个封装、密码学事实、底层准备结果及所属 executor。
- `CommitEnvelope` 在同一锁内检查 owner、已消费、长度及全部字节，再读取准备结果同一 live 上下文并调用既有 store 的重算/发布。输出预分配，发布后只复制值及标记消费。失败返回全零，封装不匹配不消费 handle，不改变余额、序列、费用或 revision。
- 成功回执绑定完整 envelope/raw、候选 ID、公开钥、签入摘要、Scope、Parameters、双方新状态、费用及 revision。`CryptographicMatch/LocalCommitted=true`，`Trust=unverified_development_state`；`Durable/Finalized/ProductionAccepted/FundsAuthorized=false`。原 projection 的 Applied/SignatureVerified 仍 false。
- 新模块位于 tests，未修改节点运行入口、生产依赖、另一对话专属源码/状态。钱包旧 TS codec、旧 Go proof/plan/store 原样复用；没有重复运行它们已通过的旧套件。CI 新增 Linux 共享编码到新执行器消费者的步骤，远程 CI 未运行。

## 实际验证

| 范围                       | 实际结果                                                                            | 证据                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 独立 Python 数学与状态资料 | exit 0；6 份合法公开签名、3 给定状态、31 场景/70 操作、10 完整提交回执、12 字面断言 | [reference-generate.json](signed-account-execution-2026-10-13/reference-generate.json)、独立 command/raw/snapshot                                                         |
| 共享 TS 编码实际输出       | exit 0；6 encodings、12 decode；全部字节等于独立资料                                | [client-validation.json](signed-account-execution-2026-10-13/client-validation.json)、实际 [client-packets.json](signed-account-execution-2026-10-13/client-packets.json) |
| 新组合 Linux 进程          | 8 命令各 exit 0；7 顶层/46 PASS，0 FAIL/SKIP                                        | [linux-validation.json](signed-account-execution-2026-10-13/linux-validation.json)、16 份命令原始流                                                                       |
| 独立工程复核               | 源码及实际资料关联单独保存，专业批准 false                                          | [source-review.json](signed-account-execution-2026-10-13/source-review.json)、[engineering-review.json](signed-account-execution-2026-10-13/engineering-review.json)      |

独立参考只签固定公开测试 scalar 1/2，不读 Go 或 Go 输出，不运行旧生成入口。新测试检查六份完整密码学/计算值、全部 70 操作前后完整状态和回执，以及完整封装每个字节、载体长度、零/foreign/used/copied handle、输入及输出隔离。close/reopen 保留永久序列，旧代际拒绝；高度、规则、费用变化使旧准备结果失效。

Linux 测试实际以 `SUPERFAST_SIGNED_EXECUTION_PACKETS` 接收这次 TS 输出，六个 `CLIENT_PACKET_USED ... actualClientInput=true` 与完整公开事实在原始流中，不能把普通无 env fixture 测试混同此路径。ELF64 LE x86_64：6,571,771 B，SHA256 `4bd0be3851635cd48a8d565ddac214581243e2b2b1c9f91bb54daaa5cec2147b`；Go 1.24.6 在宿主交叉编译，实际由 WSL Ubuntu-22.04 执行，非 Windows 产品构建。

并发仅覆盖两 goroutine 的同 handle，以及相同完整封装的两个预准备 handle 同 nonce；各只有一次发布。不同候选同 nonce 的覆盖为顺序场景。未执行 race，不宣称全部调度组合。Go list 实际加载源码及 provider/许可证与 ELF 关联；新 sum 的 blake256 条目来自现有 secp 模块测试元数据，没有新增运行时 import 或下载。

旧编译 JS 与旧 TS 的哈希同上批实际记录一致，因此不重复编译或运行旧 122 项检查。作者 gofmt/offline tidy 仅有工具观察、原始流未保存；根的上述新组合命令另存独立原始流。根首次 PowerShell helper 编辑发生 quoting ParserError、没有写入，随后 apply 修正；独立审查 helper 的不存在 node/go.sum 与旧哈希字段假设也已单独保留修正记录。这些均不是业务运行失败，没有重跑功能掩盖错误。

## 未完成与接续

没有真实秘密、随机钱包创建、设备安全存储、逐笔用户签名、可信账户/模拟、耐久数据库、P2P/HotStuff 最终确认、生产提交/回执、产品余额历史或新 APK。本批不操作 API 配置、ADB 或旧钱包前台；此前前台状态是历史观察。普通调用者不得在切片复制期间并发改输入；unsafe 同进程攻击及 OOM/断电不在内存候选范围。

登记 9 个新 draft，候选包 0.36.0/275；旧 266 artifact 对象与 LF 哈希保持。完整冻结仍 41 pending/ready false，M0.04/M0 in_progress，软件版本仍 0.0.1，不创建完成里程碑 commit/tag，不推送。未知 dirty 与节点 owner 文件保留，Windows 交付继续取消。

下一批推进生产钱包派生/provider 与设备创建导入、认证及逐笔签入的必要完整契约，同时闭合可信账户/模拟与持久提交、最终回执所需协议。复用本批连接器，不新增诊断 APP，不重复同版旧验证，不将开发回执算真实链资金成功。收尾实际 format/freeze/handoff sync/check 与摘要见本目录 `closing.json`。

收尾 helper 首次在三条元数据命令 exit 0 后，误将冻结报告的 artifacts 数组当计数，断言 exit 1；报告和原始流保留在 `closing-first.json`。随后只修关联并接续，复用该次 passed freeze-check 的 275 项/41 pending，未重跑功能或不变冻结检查。
