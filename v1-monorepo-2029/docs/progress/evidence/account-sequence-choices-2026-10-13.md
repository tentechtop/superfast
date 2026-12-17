# EVM 账户序列与关闭授权方向审议 · 2026-10-13

批次 `F3F6-ACCOUNT-SEQUENCE-CHOICES-20261013`，M0.04。起点根 AGENTS/AI_HANDOFF、status/check actual0、NEXT/current，candidate0.28/220产物，415源/`0b067e4eecd645232dc5e603589465f42f7892776374ebed5ca1ffd89af5b706`，HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`；未知 dirty 保留，Windows 交付取消和全部安全/阶段门槛继续适用。

本批整理 [完整对比](../../protocol-freeze/account-sequence-choices.md) 与 [机器目录](../../protocol-freeze/account-sequence-choices.inventory.json)：共同序列/本链代际封装 A，与独立序列/标准 raw EVM 提交 B。两者都是未确认建议；selectedOption 与 humanDecision 为 null。八个具体场景区分未执行预签未来首次生效、已执行交易的反重放、RPC 未签字段、已上链关联权益，以及一次方向选择与全冻结/资金许可的区别。场景均 not_run，没有新模型或真实 EVM 执行。

只读规划作者核对 F3 §4/未决项、F6 §3 和现有用户决定，确认 nonce 合并/隔离、raw 入口与关闭前预签授权寿命仍未选定。root 与另一审查者分别打开官方 [EIP-155](https://eips.ethereum.org/EIPS/eip-155#specification)、[EIP-1559](https://eips.ethereum.org/EIPS/eip-1559#specification) 核对签名字段；缺少本链 generation 等字段与不能靠未签 RPC 标签撤销旧 raw 是明确列出的工程推论，没有移植其经济/共识规则或记录页面中的示例秘密。

独立 source-review 只审查新两份材料和根/F3/F6/执行层来源的精确绑定、字段对照与逻辑场景，专业批准 false；不把 source review 或 JSON 结构检查当模型、密码学、原生或业务验收。

选择涉及资金授权寿命和提交工具兼容性，根 AGENTS 要求主要方向再次对齐，因此准备具体材料后提交异步方向问题。未回复时保持 pending，不根据默认选项或时间采用 A。相关生产 EVM/签名/序列映射继续未完成；可信状态承诺/恢复、只读与共享原生生命周期等独立前置可继续。

旧220产物/版本/LF保留；新两份材料另行登记，没有改变任何已接受账户/钱包代码或已确认产品范围。M0.04仍in_progress、完整冻结仍ready=false；未完成里程碑不产生完成tag/软件版本。本批没有编译、安装、操作设备、钥或资金。材料/check/状态/日志/handoff 的实际结果见同目录 final-closing.json，异步问题实际送出观察另存 question-dispatch.json；不得将“准备问题”伪称“用户已决定”。
