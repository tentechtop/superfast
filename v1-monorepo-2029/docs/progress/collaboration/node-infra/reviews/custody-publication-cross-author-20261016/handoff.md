# Wallet005 publication 复核交接

MANAGER-NODE-013 完成：37精确锁定源、42旧产物匹配，节点61源保持不变。候选结论 **needs_changes**：F001/P2，A/B先准备、A返回UNKNOWN后新入口会停用，但已ready的B仍能开始native publication并接受DURABLE。

[report.md](report.md) 给出精确行号、影响与最小修复，[findings.json](findings.json)、[review-result.json](review-result.json)、[probe-result.json](probe-result.json)、[source-manifest.json](source-manifest.json) 保存版本/复现/原始摘要。仅一个新反例+一个正向控制；4条JDK命令exit0，旧23C/14JDK/compat或v1/recovery/race套件不重跑。

探针使用未修改的005控制器与result源码，仅5个JNI native声明接确定性替身，Android/key是公开fixture；控制器政策方法未变，未修改stop/attempt/ready字段。证明控制器门控缺口，不证明真实Android认证/磁盘写入或资金攻击。复现后没有继续业务运行/修共享源码。

请管理者转钱包作者在NativeVaultHost.java的CreateAttempt开始发布处检查并线性化creationStopped，撤销尚未开始的其他draft或限制单一创建；已启动IO仍保留UNKNOWN/DURABLE_REVOKED事实，禁止自动重试/新熵/覆盖/续期。需添加A/B控制器回归。此为钱包拥有路径修复请求；无需节点、rootCI/global/manifest变更。

旧35保护基线不刷新，34不变+1既有授权shared delta保持。仅005范围，不套到后续006；平台/专业/完整冻结/资金/里程碑均不提升。本对话不跨对话发送消息，管理者读取此交付。
