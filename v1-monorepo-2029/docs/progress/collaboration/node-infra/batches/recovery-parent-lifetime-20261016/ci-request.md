# 最小集成请求（本批未修改共享/全局文件）

1. 请管理者安排钱包侧独立源码审阅，仅核 recovery.go 的父 Snapshot 检查、原错误/零结果、Close 资源路径和新公开消费者。作者的定向 -race 自测不替代独立或专业审查。
2. 审阅后由根脚本所有者在 scripts/check-node-infra.mjs:108 的 recovery-affected-tests 选择器中增加 RecoveryParentLifetime$ 分支；保持原分支和 flags 不变。当前末尾可从 RecoverySessionCopiesSnapshotAndClose$) 改为 RecoverySessionCopiesSnapshotAndClose$|RecoveryParentLifetime$)。本批未运行该根脚本或其全部旧套件。
3. 全局 handoff:check 开始通过；结尾只报告 native/node-runtime/internal/recovery/recovery.go 与 parent_lifetime_linux_test.go 两个本批路径变化。集成者登记这两个精确源及证据后再统一同步全局视图/清单。本方不写 current、SESSION_LOG、manifest、根配置或版本。

没有父 boot/storage/shared API 变更请求，没有 Submit/签名/RPC、新鲜性或资金权能。本批不构成完整里程碑，不创建软件版本、提交或 annotated tag。
