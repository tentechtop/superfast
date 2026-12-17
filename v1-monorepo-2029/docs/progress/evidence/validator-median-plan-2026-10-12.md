# 验证者质押加权中位数决定与文档验证

批次：VALIDATOR-MEDIAN-PLAN-20261012。日期：2026-10-12 +08:00。用户明确“采用验证者质押加权中位数，那我们也采用这样吧”。本批只同步已授权规则与计划，不实现预言机或启动链/资金业务。

## 已记录的决定

- 本链采用验证者有效质押加权中位数；有效委托计入对应验证者权重，同市场/轮次每笔质押只计一次，重复报告及身份拆分不放大权重。
- 来源采集、本链验证者签名报告与确定性聚合分开；Hyperliquid 测试接入、Pyth 正式来源评估路线保留。外部证明不自动获得本链报价权重。
- 报价资格、市场覆盖义务、覆盖门槛/分母、快照高度、轮次与集合交接、恰好半数边界、有效期、断源恢复及资源预算继续在 F6 集中冻结；普通离线或价格差异不自动触发本金罚没。
- 所有节点从相同已接受报告计算，执行不访问实时行情；报价覆盖、外部证明和 HotStuff-2 最终确认分别验证。共识及中位数都不证明外部市场真值。

权威记录：[开发计划 M8.01](../../development-plan.md#m801报价与风险输入)、[ADR 0004](../../architecture-decisions/0004-market-price-sources.md)、[统一规则](../../protocol-v1.md)、[执行基线](../../execution-baseline.md) 和根 [AGENTS](../../../AGENTS.md)。

## 实际验证

验证环境：当前 Windows 工作区、Node.js、已有 Prettier；未安装依赖、未编译/打包 Windows、未调用报价执行交易。

- `node node_modules/prettier/bin/prettier.cjs --check AGENTS.md docs/development-plan.md docs/execution-baseline.md docs/protocol-v1.md docs/architecture-decisions/0004-market-price-sources.md`：exit0，五份规则文档格式通过。
- `git diff --check -- AGENTS.md docs/development-plan.md docs/execution-baseline.md docs/protocol-v1.md docs/architecture-decisions/0004-market-price-sources.md`：通过，无差异空白错误；Git 的 CRLF/LF 提示未改变该结论。
- Node 标准库检查五文档共 59 个本地引用存在、五处包含已确认决定、旧“尚未选择”及“采集服务签名提交”路径已移除、M8.01 标题锚点存在：exit0 / passed。
- `current.json` 中 M8.01 仍为 `planned`、依赖 M7.02：passed。本次规则记录不把文档检查计为报价业务完成。
- 开始交接检查发现既有生成视图过期；未把旧视图当权威。本批保留最新 F1-RECOVERY 恢复点，状态/日志落盘后的 sync/check 实际结果追加在本批会话日志。

这是本批 AI 自查和文档证据；没有独立专业金融/共识审查，也没有报价、接收器、清算、多节点行情重放或三端业务验收。45%/45%/10% 报价示例只是设计说明，不是实现测试。

## 未完成与接续

F1–F8、预言机协议、真实来源适配和资金风险验收继续未完成；M0.04 仍进行中，发行状态保持 `not_release_ready`。本批读取最新状态时，另一批 F1-RECOVERY 已收尾；保留其跨轮/组合、Pacemaker/Handoff 与 F2–F8 接续点。编制 F6 时遵守本次选择，不再把聚合方式列为未选择。保留并行修改、历史失败和原运行资源，未启动新的节点/构建/下载进程。
