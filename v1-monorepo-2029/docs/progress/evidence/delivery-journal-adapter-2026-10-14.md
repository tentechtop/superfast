# 严格已签任务日志适配：2026-10-14

批次 `F8-DELIVERY-JOURNAL-ADAPTER-20261014`，M0.04 的未验收实现前置。用户随后再次指出钱包与节点没有闭环；当前结论保持，完整转账交付任务见 [接线与实际缺项](../../wallet-transfer-integration.md)。

新增 `packages/wallet-ui/src/deliveryJournal.ts`，复用现有 `transactionDelivery` 的完整记录校验。原执行器仅新增 `copyDeliveryRecord` 自有资料导出，其余源码与前版本 LF 字节相同。适配严格绑定 journalID/taskID/stepID、规范 ASCII JSON 和原生/内部修订；CAS 前核对旧记录身份，再要求宿主原子按相同修订提交。已有 envelope/txID 固定、尝试次数有界且不回退、取消不可解除、终态证据不可替换。无密钥、签名许可、模型或实际网络入口。

load 的不存在/存在形态以及 CAS 的完整耐久 ACK 都严格检查。重复 JSON 键、访问器、未知字段、错误 revision、错任务、坏回执、超预算等拒绝；任何写入失败或不完整 ACK 停止当前实例，恢复必须重新构造读取。调用入口拥有记录字符串与身份，端口方法在构造时固定；16 操作背压限制不证明原生 IO 时间有界。

## 实际验证与修订

- `validation-first.json`：格式、共享编译、全工作区类型、改变源码 ESLint、新消费者五命令 exit 0。新 `wallet-delivery-journal.test.cjs` 一次 61/61（11 顶层、50 子例），验证完整记录/计数/身份、原始字节重开、坏 ACK 停止、输入/端口变更、跨实例读后竞争，以及共享执行器的写发送意图与原交易恢复。
- 自查发现停止标志保持 true 时仍可能增加次数。单独新增取消回归先实际 exit 1/“Missing expected rejection”，保留原源码/编译 JS/输出；仅加严停止后的次数条件后，增量格式/编译/单文件 lint 和该新回归通过。`cancellation-fixed.json` 实际 1/1；原 61 未重跑，原代码在此后仅改变这一条件。没有删测试或把初次失败改成通过。
- 旧 67 项 delivery、C 原生 126/120 正例、codec/crypto/store 不重跑。新的两份测试已由既有 `test:client` 的 `tests/*.test.cjs` 与主检查/CI 入口发现；远程 CI、全仓门禁及 Android 未运行。只执行适用的作用域检查，不恢复 Windows 构建。

两套新消费者与代码由同一作者完成，不称独立审查。`coordinator-association.json` 仅核对当前八源码、双命令流、编译 JS/新失败及精准修订；`review-pending.json` 保留独立工程/专业审查 not_run。首消费者编译文件哈希是在执行后捕获，匹配原快照不变成历史执行前锁定；新增取消回归则保存实际执行前编译快照。

脚本 native 端口不是 JNI/POSIX，脚本签名/网络/最终性接口没有真实链权限；所有数据来自既有公开测试向量。尚无 APP UID/noBackup、真实原生 CAS、产品任务历史、原生创建/导入/逐笔签名、可信模拟、节点提交/持久账本或最终回执。上批整套 C 原生失败及三个硬链接 guard 未运行仍保留，不扩大旧分项批准。

候选登记 0.43.0/322 draft；仅原提交候选文档与新增导出的源码版本升至 0.1.1，其余 316 旧对象/内容摘要保持，新增四资料。软件仍 0.0.1、M0.04 in_progress，完整冻结 ready false。未完成里程碑不提交完成版本或打标签；用户设置/API 数据、模拟器钱包前台、安全锁及节点负责人文件未修改。
