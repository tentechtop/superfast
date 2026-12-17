MANAGER-NODE-029 有限离线组合消费者已交付，可独立阅读 report.md、README、contract-map.json、results-summary.json 和源/命令清单后接续审阅。新源 6 文件位于 `tests/models/consensus/composed-handoff-recovery/`；旧 Recovery/Handoff/SafetyCore/Pacemaker、native/runtime、钱包、root/global 文件均未修改。三个原始运行和逐轮源快照保留；018 标准 handoff 已由管理者报告通过，本方不对钱包019 WIP 重算摘要。

最终 Node v24.16.0/win32/x64 运行 exit0，两个主矩阵 55 条规定重放/53 切点，retained/exiting 各 692/373 个实际观察状态，8 个断言组通过，两个错误变体留下实际 H2 bad-Sign。`graphExhausted:false`；额外预算夹具不计入 55/53。原 P2 时间预算判定缺口已修复并保留首次源码/输出，最终源经局部格式检查与同一消费者验证。完整输出 `.build/consensus-composed-handoff-recovery-20261016/attempt-03/results.json` SHA `ec5f6a3a1cd5f107623a9b837f602ad880173a7dbdf97dd8759e5c2c1855a7ca`。

新目录只是旧固定单高度 Recovery 槽与独立 Handoff 的显式 alpha-renaming 组合。七字段是外层模型 envelope，同 atom 的旧字节可能相同；可信 H0、typed valid-v1 proof、执行/原子介质/独占签名器是前提。SafetyCore 未调用，无 QC 形成、真实签票域隔离、H2 最终确认、全可达图、真实 IO/P2P/HotStuff-2/同步/完整块验证或专业批准。两份 apply 只是同一 H1 的两个投影。fullProtocolFrozen/funds/milestone 均 false；无软件版本、提交或 tag。

精确共享变更请求（本方未写）：根维护者在 `scripts/check.mjs` 已有 `npm('test:consensus:handoff');` 后追加下列独立调用；该文件已存在 run 与 resolve，无需新增依赖或修改旧测试选择器。新目录/参数只属于本消费者，失败/中断分别返回1/2，现有 run 会拒绝非零。输出路径每次唯一，防止覆盖已有 evidence；远程 CI 尚未执行。本方不运行根全套门。

```js
run(process.execPath, [
  'tests/models/consensus/composed-handoff-recovery/run.mjs',
  resolve(
    root,
    '.build/consensus-composed-handoff-recovery-20261016',
    `gate-${Date.now()}-${process.pid}`,
  ),
]);
```

下一最小依赖：另行分配新只读适配范围，将 SafetyCore 实际证书形成/命题对应接到这里的 FinalProof 输入，明确旧 qc1ID/字段形状映射，逐步消除 typed premise；扩展真正组合调度/上下文与加权论证。真实节点接线仍等待 F1–F8 及专业/真实宿主前置，不把这批模型进展登记为测试网、节点最终性或完整资金完成。由集成者统一登记/接线，不要求跨对话回信。
