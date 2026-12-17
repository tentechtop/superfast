# AI 接手入口

此文件是切换对话的固定入口，不手写容易过期的进度。**状态权威是 `docs/progress/current.json`；实施范围/验收是 `docs/development-plan.md`；用户决定和安全边界以根及相关目录 AGENTS、统一协议为准。**

## 接手时只先做这些

1. 读根 `AGENTS.md` 和本文；进入子目录修改时补读其 AGENTS，不因交接摘要省略约定。
2. 在根运行 `npm run handoff:status`，读 `docs/progress/NEXT_TASK.md`；它给出阶段、恢复点、下一工作包、相关文件和不能越过的门槛。
3. 运行 `npm run handoff:check`，查看 `git status --short`。源码变化时命令只打印变化路径；对照最后一条 `SESSION_LOG.md` 与相关证据，核对变化再推进。
4. 只读本工作包要求的规范/源码/测试，用 `docs/module-map.md` 定位。历史日志、历史设计及其他代码按需查，不默认全仓扫描。

没有 node_modules 仍能执行 `node scripts/handoff.mjs status` / `check`，只需要 Node 标准库与 Git；不必为了接手先安装 RN 依赖。

## 开始、推进与收尾

- 开始：在 `current.json` 设置 `session.activeWorkPackage` 和恢复步骤，限定范围/验收/必读文件；依赖没完成先处理依赖或已授权独立文档/修复。
- 每个可审查批次、里程碑、规则变更或准备换对话时，更新状态并追加日志。重要失败/外部阻断及时保存；意外中断后靠源码差异核对，不能假设摘要包含所有修改。
- 包状态：`completed` 全部适用验收完成；`in_progress` 有工作未完成；`blocked` 该包不能继续且注明解除条件；`planned` 未开始。文档/代码/bundle/基础测试/审查/真机/发行是不同证据。
- 验证状态：`passed / failed / not_run / interrupted`，环境/审查缺失写 not_run 并解释，不算通过。
- 同版本通过的检查不无意义重复；变化、失败修复或新风险时重跑受影响检查。业务按三端同功能验证。
- 改已完成包时重评其状态/证据/依赖，不从一条通过命令自动算阶段完成。

## 保存哪些信息

`current.json` 保存摘要、稳定工作包 ID/状态/依赖/证据、阻断及下一动作；细节放计划/规范/ADR/验证记录。`MILESTONES.md` 和 `NEXT_TASK.md` 是生成视图，不手改。源码快照是观察点，不是测试或发布批准；历史证据保留当时版本和覆盖边界。

日志使用 [会话模板](docs/progress/SESSION_TEMPLATE.md)：完成什么、改动文件、真实命令/结果、未完成/失败、当前恢复点、下一动作和前置。不记录私钥/助记词/API 密钥/配对凭证/session token。追加纠错，不抹掉失败历史。

收尾：保存源码/规范 → 适用验证与耐久证据 → 状态/日志/证据引用 → `npm run handoff:sync` 生成视图并记录源码摘要 → `npm run handoff:check`。sync 不跑业务测试、不自动标完成、不消除安全阻断；刷新摘要不让旧验证变成新验证。

摘要覆盖 Git 可见的代码/配置/测试、AGENTS 及当前计划/关键规则/设计文档，排除生成进度、历史设计、构建输出和依赖。摘要只是文件哈希核对，不要求 AI 理解全部代码。UTF-8 文本统一 LF 后哈希，二进制按原字节，避免 Git 跨平台换行造成误报；历史原始文件哈希不被改写。Git HEAD/dirty 记录观察时点，提交包含快照时不可能引用自身 HEAD，内容摘要决定是否漂移；接手仍查看当前 Git 状态。新增目录检查纳入，不顺带提交未知用户改动或清理目录。

## 发给新对话的短提示

```text
继续 F:\workSpace2029\superfast。先读 AGENTS.md 和 AI_HANDOFF.md，
运行 npm run handoff:status、npm run handoff:check，读取 docs/progress/NEXT_TASK.md。
按 current.json 实际状态/证据和计划推进，只读当前工作包相关代码。
三端按功能验证；收尾更新状态、会话日志并生成交接视图。
```

日常工程细节自主处理并记录；资金权利/授权/共识安全/治理权重/产品范围改变再与用户对齐。历史方案不得覆盖最新决定。
