MANAGER-NODE-028 复审结论：**027-Q1 source correction addressed**，仅针对固定 wallet016 后继源码。未发现本次范围内新的可行动问题。原 027 的 `needs_changes`、014 固定前像、首次修复失败与所有历史原始输出均保留；此结论不回写或覆盖旧审阅。

固定输入为 `docs/progress/evidence/agent-wallet-cancel-busy-fix-2026-10-16/closure.json`，原始 SHA-256 `f7e4a096a141dda64a9727a701ac26358b3222824d14243d2159d41924e6093f`。三份输入已保存为本目录 FIX016 非执行快照，分别为 AiChatPanel `cd1063db096e1ce275afb3c509c4a13fee2688c620d9596e84ac130dd26c9251`、agentWork `9717ad0d6f1b92ee560a78b88154af9862c50889751309e8020b40ac61880a3e`、测试 `4a4402fda1f26123ca2da1c9f14c11a6a2233c5ab6687d2bc2417861bcf609b5`。只复审这次最小差异、原 027-Q1 必要前像及实际 UI 调用，不重做整个 014。

`agentWork` 快照 45–67 行以对象身份持有 UI busy。`begin` 拒绝占用中的新 owner，`finish(expected)` 仅释放同一 owner，旧 finally 无法清除新等待。`AiChatPanel` 253–283、482–528、639–721 行中 reload、saveSettings、deleteSettings、changeWork、changeWalletAction 五个入口均获取 owner，并在 finally 结束自己的 owner；原先依赖旧 epoch 才清 busy 的路径已替换。

取消入口确实连到 UI：原 FIX014-3 AgentWalletApp 325–329 行的文字 composer 在 busy 时调用公开 `chat.cancel`；FIX016-1 1105–1113 行经 stopOperation 释放 UI owner、递增 epoch、使旧导航失效。215–234 行没有提前释放 workWriteBusy 或原生 CAS 写栅栏。未知 ACK 的 pending 写使缓存失效；255–257 行仍拒绝越过未决写入，公开 reload 1081–1083 行也等待 workWriteBusy 解除。写入结算后，同页 reload 真正调用 readAgentData；旧结果的 epoch 与缓存身份检查保持，不接受旧结果或触发旧导航。FIX014-4 AgentWorkPanel 57、102–110 行的重新读取按钮沿用真实 busy/foreground 条件。

首次修复的同 ref effect cleanup/setup 缺陷也已在最终源码修正：第一版 cancel 在 owner 已空时提前返回，cleanup 先设 mounted=false，导致 busy setter 被跳过，随后 setup 无法校正残留状态。最终 helper 62–65 行无论 owner 是否为空都会发出 false；setup 338–364 行先设 mounted=true，再经 updateVisibility/reloadConfig/stopOperation 同步 busy，即使 fence 仍 pending 也能解除旧 UI 等待。后台、切页、blur 与 cleanup 仍经 304–378 行的生命周期路径失效旧 epoch；此处是源码控制流审阅，未动态触发 React 或手机生命周期。

已有证据的时间顺序如下，本批没有运行其中任何命令：

| 作者记录 | 实际结果与可计范围 |
| --- | --- |
| handlers-before | exit 0；1 个测试包含 cancel/resume × resolve/reject 的 4 行旧缺陷见证。四行均显示 fence 已排空而 busy 仍 true，是复现成功，不能算修后通过。 |
| handlers-after | exit 1；6 项、5 pass/1 fail，同 ref cleanup/setup 后 busy 残留。早期 late-finally 断言时点不足，不单独作为最终证明。 |
| handlers-after-final | exit 0；8 pass，归属保留的测试快照 `0b0c48ebff8093b1b207bc2296440b7e773beb8b0e440a10984b436d332db40d`。最终断言明确检查旧 work flag/尚未发生的 finish，以及旧 finish=false、新 owner 仍 active。 |
| handlers-followup-final | exit 0；只运行扩展的第一项，1 pass。四行均真实 reread revision 23，再经实际 changeWork 以 expected 23 写入并接受 revision 24。生产源码与前次 8 pass 相同；其余 7 项未重跑。 |

Harness 从生产 AST 提取实际 handler、公开 cancel/reload/busy、effect setup/cleanup，并加载实际共享 helper；refs、setState、AppState 与存储 Promise 为受控夹具。因此它比 helper 自证多覆盖了实际 UI 控制流，但不是 React renderer、真实 AppState 事件、原生 CAS、Android 或资金验收。卸载后 setter 的断言也仅覆盖插桩的 busy/data/status，不能推广到所有 React 行为。

固定 closure 及其 110 个路径/哈希引用共 111 条全部匹配；另核对四阶段的 8 个 raw、28 个提取/编译产物，以及最终 typecheck、changed lint、wallet/admin Metro 与 Hermes 的 6 个 metadata/raw 关联，均匹配记录。历史 test/producer 的可变原路径通过保留的精确 snapshot 关联，未用后来文件替代旧证据。最终两产品 14 个 sourcesContent 哈希全部匹配闭包，其中 4 个绑定属于此次修改的两份生产源码，另外 10 个仅作未改源码的哈希关联。详细记录见 evidence-association.json、check-association.json、source-map-association.json 与 source-hashes.json。

本批仅执行文件读取、JSON 分析和 SHA-256 核对，写本方交付记录。未运行 JS、测试、编译、bundle、Go/C/JNI、模型/API/网络、ADB/手机或 Windows 构建；未研究或重试 original015/F001。专业审查、真机、真实资金闭环及完整协议冻结均未因此通过，F001 保持 open。真实 P2P、HotStuff-2、同步、分叉处理和完整区块验证仍未接入当前节点运行入口，本 UI 复审不计为这些能力完成。由钱包集成者统一登记；本方不 sync 全局、不改版本、不提交或打标签。
