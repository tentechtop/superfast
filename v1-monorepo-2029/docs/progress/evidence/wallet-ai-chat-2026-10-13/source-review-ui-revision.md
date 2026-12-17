# AI 设置展开修订独立源码审查

状态：passed（静态修订范围）；专业批准：false。原 source-review 保留。

当前仅 AiChatPanel.tsx 改变：改为同 Activity 的 ai-settings-panel，移除 Modal/内层滚动与键盘容器；原真实 blur、后台、隐藏工作区取消与迟到失效条件保留。完整 29 source/reference 绑定及当前 UI 快照见 [source-review-ui-revision.json](source-review-ui-revision.json)。

root 修订的类型/lint/格式四项实际退出 0，20 个绑定稳定。client 与测试源未变，原 109/109 只按相同 hash 关联，没有重跑。

wallet-c 实际打开失败与原手录计数 3 保留，按 root 纠正记录应为两次实际 tool 调用。Modal→blur→关闭是源码推断，未用真实事件日志证明该序列。修订后两端设备界面、模型/对话及原生行为仍待 root 独立实际记录；本文不扩大为资金、完整链或专业验收。
