# F8 已签任务日志记录适配候选

版本 `0.1.0`，状态 `draft`，归属 M0.04。承接 `transaction-delivery-candidate.md` 与 `native-task-journal-candidate.md`，不改变交易格式、资金权限、最终性或已确认恢复方向。

共享 `deliveryJournal.ts` 复用原有完整 DeliveryRecord 校验，向内部宿主日志口写入规范 ASCII JSON。只保存已有签名交易、公开任务 ID 和公开回执资料；不保存秘密、确认许可或已批准状态。记录恢复后仍由执行器重新检查签名和可信最终回执，序列化通过不认证任何资金状态。

宿主端口按固定非零 16 字节 journal ID 接受 load/CAS。返回值必须是恰好包含 `present/revision/payload/durable` 的自有数据字段；不存在只允许 false/null/null/false；存在 load 只允许 durable=false；CAS 返回 present=true/durable=true、预期的新修订和与写入相同的完整 payload。此类型契约仍待 JNI/原生宿主落实，不使用脚本端口冒充实际 Android 耐久。

共享适配将实例固定到明确 taskID/stepID；每次 load/CAS 必须与记录一致。native 文件修订与 payload 内修订必须相等，创建为 0、更新为 expected+1，最大安全整数不回绕。未知字段、访问器、非数据对象、坏 envelope/receipt、非规范 JSON、重复键、尾部空白、非 ASCII 或超出 140000 字节均拒绝。不重复实现账本、签名或原生 CRC；JS 字符串均为 ASCII，因此长度和 UTF-8 字节数一致。

每次 CAS 前先读并严格检查当前记录身份；然后实际原生 CAS 必须按同一旧修订排除这次读取后的竞争，不能由 JS 先读代替原子性。已有记录的 envelope/txID 固定、次数不回退且每次最多加一，增加次数只能写发送意图；停止发送不可解除，停止后次数也不能增加，终态 proof/receipt 不得替换。创建只允许 signed_durable/零次数/无回执，不从调用者给定终态首次建档。这些约束保护本执行器的本地记录，不认证记录或链结果；外部回滚、同 UID 写者及伪造 native 端口不在该适配提供的保证内。

调用入口同步拥有合法记录及序列化快照，排队期间调用方修改不改变写入。实例串行并限制最多 16 个排队操作；实际跨实例 CAS 排他/耐久由原生端口负责。端口方法在构造时固定并保持原 this；对象后来换方法不改变实例行为。load 拒绝不暴露平台错误，任何 CAS 失败或不完整 ACK 令实例停止所有后续操作；恢复必须重新构造后读取，不能继续发送。IO 无界/系统挂起不由 JS 队列解决。

新增消费者只验证当前适配的身份/修订/规范字节、错误 ACK、输入拥有、排队背压、共享执行器一次提交及重开查询；脚本原生端口和签名/网络/最终性接口均无真实链权限。旧 67 项 delivery、C 原生 120 正例和 codec/crypto 不重跑。JNI、实际 APP UID/noBackup、hardlink 拒绝、IO 故障/掉电、产品接线及独立工程/专业审查仍需完成。未完成里程碑不打软件完成标签，Windows 交付保持取消。
