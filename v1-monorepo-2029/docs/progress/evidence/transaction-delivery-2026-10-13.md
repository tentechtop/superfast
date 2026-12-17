# F8 已签交易任务步骤提交与恢复

批次 `F8-TRANSACTION-DELIVERY-20261013`，M0.04，2026-10-13。用户强调 Agent 应接手任务并可靠完成；本批新增实际共享执行编排，复用原有签名 envelope/raw 解码，没有重跑旧密码学或 codec 套件。

`packages/wallet-ui/src/transactionDelivery.ts` 提供已签步骤的保存、提交、查询、同字节重试和恢复。它先等待 journal 耐久 CAS，再记录发送意图/次数，核对网络与停止标志后发送；超时保持结果未知，重启查原 txID，ACK 不表示最终成功。最终 proof 每次读取终态时重新交独立宿主适配器核验。三次发送上限、16 普通操作及一个停止预留槽、输入即时复制和固定错误明确实现；没有签名/确认或模型入口。

新模块通过实际严格类型、共享编译和作用域 ESLint。首次类型检查出现 TS2366（RPC 的 catch/finally 返回分析），原始输出及源码保留在 [first.json](transaction-delivery-2026-10-13/first.json) 与 `source-first.ts`；修订为显式 throw 后通过。独立静态审查发现的 CAS 等待期间节点切换、反射错误透出、队列无界和延迟读取可变输入，在消费者运行前修复；这些是静态发现，不编造已运行的旧反例。

另一作者编写并实际运行新消费者 **66/66**（21 顶层、45 子例）通过，源码/编译模块/公开输入及双原始流稳定绑定。覆盖写入失败零发送、发送意图顺序、ACK 非最终、主机文件关闭重开、同 ID 恢复、未知结果、原字节三次重试、错网络/回执、取消及 CAS 竞争、背压、非法记录等。另一个独立目标测试使用真实 15 秒计时器验证发送超时、AbortSignal、迟到 ACK 不写入、恢复先查同一笔；前面 66 例不重跑。详见 [消费者](transaction-delivery-2026-10-13/consumer-validation.json)、[目标超时验证](transaction-delivery-2026-10-13/consumer-timeout-validation.json)及各自原始命令/双流。

测试使用公开固定 signed envelope 与独立脚本端口。`checkSigned/readNetwork/verifyFinalized` 脚本不是生产密码学、网络认证或 HotStuff-2/F7 证明；真实主机文件写入/fsync/rename/重开也不是 Android 耐久、跨进程锁、崩溃或掉电测试。16 队列、取消和 CAS 只证明本消费者环境中对应边界，不扩大为任意进程并发。实际网络 IO 的原子网络绑定/端点 fencing、journal 期限/耐久与完整最终性验证仍须生产适配器实现，类型不会认证它们。

两次新测试记录绑定默认编译路径与实际前后文件摘要；执行入口允许 `SUPERFAST_TRANSACTION_DELIVERY_MODULE` 覆盖路径，但当时命令未单独捕获该环境变量或 `require.resolve`。工程关联保留这一覆盖限制，作者的后续观察不等同于当时的独立加载路径测量；不因此重跑已经通过的消费套件。

独立审查记录为 [源码审查](transaction-delivery-2026-10-13/source-review.json)与[当前工程证据关联](transaction-delivery-2026-10-13/engineering-review.json)，专业批准均为 false。当前代码导出给两端共享模块并纳入共享编译/现有 client 测试 glob；没有接入产品 AI 工具、签名器或交易页面，没有新 APK/诊断 APP/设备操作，不改变用户 API 配置与前台，也不要求设置安全锁。

候选登记为 `0.41.0`，306 draft artifacts，旧 302 对象及 LF 摘要保留。完整冻结、生产原生 journal、设备创建/导入与本笔签名、可信账户/模拟、实际节点提交和最终回执、产品任务及多笔接续仍未完成；不能把这批代码称为完整 Agent、钱包或链。M0.04 仍 in_progress，软件 `0.0.1`，不打完成里程碑标签，不推送/发布；Windows 交付继续取消。实际登记及交接收尾见 [registration.json](transaction-delivery-2026-10-13/registration.json)与[closing.json](transaction-delivery-2026-10-13/closing.json)。
