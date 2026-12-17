# MANAGER-NODE-026 交付

父 boot 终止传播到 recovery.Snapshot 的缺口已用旧源单次真实公开消费者确认，并用父现有 Snapshot 检查最小修复。仅生产 recovery.go 五行新增与 parent_lifetime_linux_test.go 新文件；Close、boot/storage/shared/原并发测试/fixture 未改。

旧源02d04979…211f7a2，新源b06882bc…ebdee33，冻结消费者16ab30ac…6c5a23。旧源一次 exit1，8叶子例96次读取没有拒绝；修后一次定向 LinuxCGO-race exit0，14 PASS条目（2顶层/10叶子及分组），96/96父终止后拒绝，日志锁真实释放、records2/3、checkpoint/identity和固定文件内容保持。原并发test因Snapshot变化复跑一次，success/closed分别3/5和7/1，其他旧套件没有重复。

读取 report.md、validation.json、changes.json、contract-review.json、old-source-result.json、fixed-source-result.json、execution-source-manifest.old/fixed.json、commands.json 与 source-manifest.json。旧/修后ELF和所有原始stdout/stderr保留于本批和专属.build。159构建输入精确关联，原历史基线不刷新，其他dirty保留。

父终止完成后的新调用拒绝；重叠读取可线性化于父健康检查，不承诺排空/中断IO或穷举父并发。Report是公开synthetic API cause，无真实IO故障注入。物理Pebble文件重排/时间戳不在字节不变断言内；restart probe正常写在明确只读比较区间之后。父HALT/latch/原cause和子Close资源责任保持。

请管理者安排钱包侧独立Go源码审阅；根选择器精确添加RecoveryParentLifetime$及全局两源登记请求见ci-request.md。全局handoff检查开始通过，结束只报本批两个Go路径，不由本方sync。没有 shared API 请求，没有专业/资金/全冻结/里程碑提升；版本、提交、tag由集成者在真正里程碑后处理。本批无钱包015/F001/JNI/设备/网络或Windows产品操作，无需跨对话回信。
