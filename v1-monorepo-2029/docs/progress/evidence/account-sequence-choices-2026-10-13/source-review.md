# 账户序列方向材料独立源码审查

实际审查绑定时间：2026-10-13T02:41:40.345Z。审查者：`/root/account_sequence_choice_review`。状态：`passed`；`professionalApproval=false`。

本次仅独立阅读新方向文档与机器目录，核对根 AGENTS、F3 §4、F6 §3 和执行层基线，并实际打开两篇官方 EIP 的签名字段规范。未运行业务、模型、向量、生产 EVM、原生设备、签名或账本测试，也没有编辑历史 220 项登记产物。源码审查通过不代表具名专业审查、用户选择或资金权限通过。

A 的共享永久 nonce 与代际封装、B 的独立永久 nonce 与旧未执行 raw 可能首次生效，分别列明了兼容与授权差异。已消费 nonce 不重置；未执行授权与已执行交易重放没有混用。单一资金来源、普通安全关闭、关联权益、合约 allowance/permit、Solidity/ABI 和 Core 范围保持；未签 RPC 标签不成为 owner 新授权。

SEQ-01 至 SEQ-08 逐项核对为逻辑审议资料，机器目录均为 `not_run`。当前 `selectedOption=null`、`humanDecision=null`；A 仅是推荐。具体签名载体、CREATE、fork、Gas、完整冻结、真实状态和逐笔密钥门槛仍未通过。未发现本材料需修复的源码语义问题；未解决审查发现为空。

实际打开并核对的原始依据：[EIP-155 Specification](https://eips.ethereum.org/EIPS/eip-155#specification) 的受 chainID 保护 legacy 签入字段、[EIP-1559 Specification](https://eips.ethereum.org/EIPS/eip-1559#specification) 的 type-2 签入字段。它们提供 Ethereum 字段事实；Superfast 取舍是工程推论与待确认方向，没有借外部标准授予本链规则权威。

当前六个本地源绑定如下；SHA 使用 UTF-8 源文本仅规范 CRLF 为 LF。原始 bytes/raw SHA 与全部逐项审查属性保存在同目录 `source-review.json`。

| 本地文件                                                       | SHA-256 LF                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `docs/protocol-freeze/account-sequence-choices.md`             | `7b17754d080589ed298c680b6831f0596aa42e3313adbddff8d652d7aa49bfd3` |
| `docs/protocol-freeze/account-sequence-choices.inventory.json` | `cb06765752b598ffb8112c7bd5b3abc3c58136d503f67a0dd003d99320d8679d` |
| `AGENTS.md`                                                    | `d1cc11996f98f0a6f40518241e1b9aa4a56ee47caab58edb0ca2576bfabba568` |
| `docs/protocol-freeze/accounts-transactions-v1.md`             | `2a202b1e0a833d616190a76e5fa988c77018053fa26b91d202ef74ead0e8ebe6` |
| `docs/protocol-freeze/superevm-compatibility-rules.md`         | `78c49658796ab3c55da9f1d439da917c914fc41111f517002e41512e2b85103c` |
| `docs/execution-baseline.md`                                   | `df8bc776a171f9b343a9a2e98fee67ca6136d04ab54d286575fa216ba83626e6` |
