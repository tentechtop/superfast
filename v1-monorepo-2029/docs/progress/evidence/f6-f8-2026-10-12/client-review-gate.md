# F8 owner 对集中衔接和新资料门禁的工程审查

审查者 `/root/f8_client_rules`。范围为 root 编写的 `execution-wallet-integration.md`、`check-execution-client-candidates.mjs` 的静态源级核对；不是本审查者执行门禁/单元测试，不是报价算术、业务规则、原生签名或专业批准。审查时两个文件已格式化，绑定摘要保存在 [JSON 记录](client-review-gate.json)。

资料门禁固定 market/F6-MC、evm/F6-EV、client/F8-CL 三组。顶层和每类行检查 exact 字段，唯一组内/跨组 ID、合法状态引用、非空要求/效果/失败/负例、参数默认文本或 null、全部业务 `not_run`、全部 openItems `blocking=true` 及非自引用唯一域依赖。固定 specPath 且使用既有 `textDigest` 检查本地 UTF-8 路径；既有 helper 核对相对路径、真实文件及 checkout 内 realpath，不能把外部文件或空文字当材料。CLI 只接受零附加参数并输出明确失败。

返回 `passed` 的含义仅为这些资料字段/图/引用一致；返回值无条件保留 `ready=false` 和 `businessImplementationAllowed=false`。代码不解释规范、不执行转换/模型、不核对真实原生动作，也没有从材料存在推导资金授权。旧 ledger 门禁及 old141 artifact 未通过本审查改动或重新运行。

衔接稿保持独立本金、各域资金权利与 M/nonce/关闭规则；原始 EVM 未签 native 上下文、同步/异步跨层原子范围和准入权威均未假定已闭合。报价工具只返回 supplied eligibility 的未认证 median 区间、精确分母和需要 tieRule 的事实，没有 coverage、source、snapshot、round 或最终性。16384 是工具预算，不是协议人数上限。钱包确认/签名未知/已签耐久/广播未知分别处理，管理会话、云恢复或模拟不扩大权限。

没有发现当前静态稿件的实质跨域冲突。资料门禁反例测试、正式实际命令/raw 输出由 root 另行执行和保存，不由这份静态结论冒称运行。报价实现由 market owner 独立审，公开 fixture 由 EVM owner 独立生成，Go 外部测试由本审查者写；本审查未替自己的 Go 测试给出独立批准。

本报告为工程资料审查 `passed`；完整 F1–F8、可信历史/全恢复/fencing、资金模型/真实执行、Android/iOS、依赖安全和具名专业验收仍 `not_run` 或未完成，不因资料门禁而关闭。
