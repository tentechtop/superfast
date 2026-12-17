# 共识响应窗口的条件性计时核对

本批 `F1-PACEMAKER-WINDOW-20261014 / M0.04` 转向真实共识前的 F1-02 阻断：明确 TC/STATUS 与两阶段投票需要哪些时间、哪些响应者，以及本地进入时刻如何影响 deadline。新增可执行整数分析与独立完整资料；**没有实现节点共识，也没有证明完整活性或关闭 F1-02**。原协议、SafetyCore、Recovery、Handoff 及其他 343 项候选源码/哈希保持。

实现 [window.mjs](../../../tests/models/consensus/pacemaker/window.mjs) 与 [契约](../../protocol-freeze/pacemaker-window-analysis.md) 使用完整集合分母、声明的 Byzantine/ResponsiveHonest 子集及每个响应者自己的预算和进入时间。leader 的截止为 `6b+3epsilon-entryAge`，重复广播不会把已消耗时间归零。七条有效 leg 明确包含传输、验证、持久化和端点处理；这些都是给定上界，未测量真实网络或设备。

慢门与 TC/STATUS 传播重叠；提议后第四条 leg 才形成 QC2，第五条 leg 的 DECIDE 可以晚到。两阶段分别计算保证及时的票权，以完整 W 检查严格超过 2/3，并单独列出“全部响应者及时”的强条件；一个成员上界不足不代表 quorum 必然失败。等于 deadline 不假定有利调度。分析条件不成立仅表示给定上界不给保证，不能据此拒绝迟 QC2/合法最终证明，或宣布协议存在活性反例。

输出固定 `authority=none`，认证、Safe1、完整活性、真实测量和隐藏 QC 排除均为 false/未建立。TC/报告/安全提议使用固定的模型前提标签，不变成资金或投票权限。非响应诚实者的权重仍留在分母，其报告和迟恢复不会被自动计入响应集合；门后 QC 披露只显示未分析的可见性缺口。4096 人与输入位宽是本地工具预算，不是协议验证者上限或主网金额规则。

独立作者一次 Python 标准库生成/核对实际 exit 0，仅读旧 C02/C04 的固定权重 JSON，不读/运行新 JS，不执行旧模型或套件。生成十八份资料：十七份完整报告、一个 fault-bound 拒绝及九个字面锚点。随后 Prettier 只改变 JSON 排版；原 `142db885…` 语料、源码/命令/双流保留，[format bridge](pacemaker-window-2026-10-14/reference-format-bridge.json) 实际 parsed JSON deepEqual 通过，新语料 `4de550cf…`，数学和期待未改，Python没有重跑。

根实际 [validation-first.json](pacemaker-window-2026-10-14/validation-first.json) 五项命令均 exit 0：局部格式、core/consumer 语法、新 Linux CI YAML 结构、一次新 Node 消费者。23/23 通过、0 fail/skip，计数为五个顶层及十八个资料子项。完整报告比较、精确 2/3、离线分母、异构预算及时 quorum、旧进入时间、迟 DECIDE、披露不增权限及 host 拒绝均有限验证；不是发送真实消息、签票、计时到期或验证最终证明。实际 Node 24.16 Windows 宿主仅执行纯分析，未恢复 Windows 产品构建/打包/工具链安装。七份新源码和 Node 工具前后保持，旧 343 源与对象/LF 保持。

一个完整资料例给定 b=Delta=100、epsilon=1、leader age=0：D=201、T=603、QC2 上界 601，DECIDE 上界 701 可在部分响应者 deadline 之后。它说明 DECIDE 到达无需成为该充分窗口的截止条件；不证明真实网络达到这些时延、已有 QC2，或整体 HotStuff-2 已实现。无足够响应权重、预算不足和迟锁的完整网络调度仍未解决。

独立只读 [source-review](pacemaker-window-2026-10-14/source-review.json) 及 [engineering-review](pacemaker-window-2026-10-14/engineering-review.json) 分别记录源码推理与实际原流/资料/格式桥关联，专业批准仍未完成。新独立 Linux CI workflow 已配置，根只检查其结构，远程 CI 未运行；原工作流及门禁保持。

根还通过网页工具重新访问原论文 metadata、PDF/版本目录和作者 publication 页：metadata 可读，PDF/版本目录仍报 403，作者页仍链接同一 ePrint。这是网页工具观察，未保存 HTTP 原始头、论文二进制或全文固定 hash；没有完成原稿算法/证明比对，F1-01 保持阻断，也没有用第三方项目自称生产可用替代论文。相关 URL 与方法见本批 `start.json`。

后续仍需完整公平调度/Pacemaker、预算增长与 GST、响应/迟恢复/隐藏锁处理、跨 view/Recovery/Handoff 组合、实际存储/签名/认证网络及具名专业审查。节点运行入口、钱包设备签名、可信转账/最终回执及质押业务仍未交付。用户 API/数据配置、模拟器钱包前台、安全锁暂缓和 Windows 取消均保持；本批没有产品或资金状态提升，不标完成里程碑或发行版本。
