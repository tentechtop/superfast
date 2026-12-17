# 钱包模拟器本次耐久证据

范围/结果以 [主记录](../wallet-emulator-2026-10-12.md) 为准，M0.03 仍未完成。所有 Android 操作显式使用用户授权的 `emulator-5554`，只读节点能力为 false，无资金或密钥操作。

- [initial-actions.json](initial-actions.json)：本批包验证、install Success、解析组件、初始输入及已安装 APK 摘要。
- [build-receipt.json](build-receipt.json)：历史构建 receipt 原样副本，旧 installation=not_run 不回写。
- [commands.json](commands.json)：连续 ADB 参数、起止时间、stdout/stderr/退出码。
- [host-runtime.json](host-runtime.json)：真实本机只读节点身份/能力。
- [verification.json](verification.json)：本批实际安装与11源新鲜度、13 XML断言和取消时间核对。
- [delay-server.json](delay-server.json)：明确为本地 held-response fixture 的请求、关闭、release 与退出记录。
- [resources.json](resources.json)：font_scale恢复、fixture退出/监听/转发检查与保留资源。
- [review.md](review.md)：独立只读工程审查及未覆盖边界。

同名 `.xml` 与 `.png` 配对：initial、keyboard、connected、expired、refreshed、foreground、cleared、connecting、cancelled、after-release、cancel-verified、cancel-after-release、invalid-endpoint、unavailable、font-130-top、font-130-bottom、font-restored、final-connected。`cancel-active.xml` 是第二轮点击前的实际活跃按钮观察，没有同名截图。

connecting/cancelled/after-release 是第一次已超时的取消尝试，不计作活跃取消通过。第二轮 cancel-active/cancel-verified/cancel-after-release 和请求日志共同证明有限取消结果；迟响应 release 时连接已关闭，不能扩大为成功迟交付的全部竞争验收。浮动 IME、TalkBack、完整软键盘、其他平台和资金业务边界见主记录。

格式失败与纠正：[closing-initial-failed.json](closing-initial-failed.json) 保留空 ignore 首轮格式 exit1；[review-initial.md](review-initial.md) 保留原审查稿。当前 review 只修表格格式，语义未变，最终真实强制检查见 [closing-checks.json](closing-checks.json)。默认 ignore 跳过不算通过，历史失败不删除。
