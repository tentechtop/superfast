# 账户计划候选独立源码审查

审查者 `/root/account_plan_review`。静态 AI 工程审查通过，未留下未解决发现；不是专业协议、资金或密钥批准。

完整源码、合同、独立 Python / 公开事实及消费测试的精确 LF/raw 绑定见同目录 `source-review.json`。审查者没有运行新旧功能、模型、构建、ADB、设备、签名或账本测试。

- The fixed draft scope is an unauthenticated given-state arithmetic candidate. LE256/u64 remain test carriers; explicit parameters have no production defaults. No full freeze, ledger, trusted simulation, signature or funds authority is asserted.

- Classify checks positive M before ordinary account metadata, distinguishes never-opened / active / closed / insufficient and keeps exact-M active. Presence constraints retain tombstone sequences and preserve upgraded insufficient positive balances.

- Plan checks parameters before the complete old raw decoder, then both given accounts, all network/chain/genesis/rules/sender/generation/nonce/recipient fields, and the closed height interval / maximum span in fixed order. Reversed interval short-circuits subtraction to prevent wrap.

- Distinct nonzero ordinary transfers and ordinary close are explicitly partial coverage; self transfer, self close, zero ordinary transfer and zero credit into never-opened / tombstone targets do not masquerade as newly frozen production bans.

- Open sender checks, transfer M eligibility, nonce exhaustion and close-only generation exhaustion precede metering. No sequence resets or increments are constructed until every condition and conservation assertion has passed.

- System work quantities and raw resource limits are positive and bounded by explicit caps. Unit-price ceiling precedes exact arbitrary-integer product, 256-bit fee overflow and total-fee ceiling. Zero unit price is an explicit test parameter.

- Debit uses wide amount+fee arithmetic and sender balance comparison. Transfer-to-zero requires the separate close path; retained positive transfer balance must satisfy M. Close supports upgraded insufficient senders and exact fee exhaustion.

- Recipient credit uses wide arithmetic, enforces individual 256-bit bounds and M only when creating or reopening. Existing insufficient Open recipients can receive without false confiscation; tombstone nonce / generation are preserved on reopening.

- Close projects fee plus all releasable ordinary balance, increments sender nonce and generation once, writes zero balance and tombstone, and leaves other rights unrepresented and untouched. Fee debit is a separate descriptive field without a chosen fee beneficiary.

- Wide conservation includes fee debit exactly once and permits pair totals above 256 bits while each account stays bounded. There is no float, modular amount arithmetic, callback or intermediate publication.

- Every refusal returns the zero CandidatePlan. Its private record stores a fixed raw array and immutable-by-API value projection; every Snapshot returns fresh raw bytes and value copies. Neither bool nor detached mutable Projection is accepted as a capability.

- The independent Python model reads only written contracts and public manually specified inputs, uses direct raw offsets and Python arbitrary integers, has exclusive one-time generation and fixed saved-fact replay, and contains manually literal fee / balance / sequence anchors. It does not load the new Go implementation or expected Go results.

- The Go consumer enforces required key presence for nested corpus records, canonical fixed-width hex / u64 values, unique case IDs and expected polarity; it compares the entire Projection including raw, scope, parameters, accounts, classes, quantities and fixed trust flags. Zero, post-call input mutation, snapshot mutation and concurrent immutable input consumers are explicit new-module checks.

- Production cmd/runtime contain no accountplan imports or handlers at review time. The package exports no Apply, Commit, Sign, RPC, database or final-success capability; wallet/admin product UI and historical registered account modules are unchanged by this candidate.

正式运行前关闭两项测试接线发现：测试载体顶层 provenance 字段与严格 loader 对齐；Go package 到仓根的相对路径从五层修正为四层。README 同类文档导航问题也已修正。没有为通过而放宽候选业务规则。

实际运行结果由本批独立证据报告给出；本报告仅描述静态源码和保存事实。完整冻结、真实账本与逐笔签名、账户资金原子提交、专业与其他平台验收仍未完成。
