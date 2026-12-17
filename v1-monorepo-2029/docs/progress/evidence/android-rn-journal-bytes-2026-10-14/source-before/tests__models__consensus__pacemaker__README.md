# F1 单轮响应窗口分析

`window.mjs` 是独立标准库整数分析 API，按完整固定有效权重集合、明示
Byzantine/ResponsiveHonest、各局部 timer 与完整有效 leg 界核对候选慢门窗口。
完整数据、错误和结果见 [契约](../../../../docs/protocol-freeze/pacemaker-window-analysis.md)。

慢门与 TC/STATUS 的两步传播重叠。QC2 需要门后四条 leg，第二票签出为前三条，
DECIDE 为第五条，可在退出后验证；不能把晚 DECIDE 判作完成失败。leader 已
进入的 age 和每位响应者的 entryOffset 进入实际 deadline，广播不重置 timer。
及时签名权重始终与完整分母比较，离线诚实者不会凭空报告或得到在线权重。

输出是模型给定前提上的充分条件和可见性限制；不检查真实 TC/STATUS/QC、
Safe1 或完整锁传播，不产生投票、最终性、生产出块或资金权限。条件不足不
等于协议失败，隐藏 QC/迟恢复记录不证明全局最高锁已知。独立新消费者及
实际结果由根保存，作者只格式化；旧 SafetyCore/Recovery/Handoff 不重复运行。
