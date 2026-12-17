# RN 数字字节修复独立工程审查

结论：`passed_scoped_evidence_association`，无未决实现finding；仅关闭仓库v2传输和两端x86_64实际UID的NUL拒绝边界。完整绑定见 [engineering-review.json](engineering-review.json)。审查员只读源码并核对已有摘要、JSON、CRC及source map，没有运行构建、功能套件或ADB。

protocol2仅导出loadBytes/compareAndSwapBytes，ID和payload都用数值数组，原String入口及v1 fallback删除。Native先核全部长度/type/finite整数/range/负零，复制为owned tuple后才进worker/IO；TS每次传新冻结完整数组。原queue/invalidate/globalSTOPPED/完整ACK逻辑及Java host/JNI/C不变。

首轮19命令退出0、受影响消费者50/50；最后只为runtime两个补充边界重跑10条受影响检查/测试APK构建，未重复50消费者或正常包。415旧产物对象及原源码快照保留，8份明确来源修订、407份未改原字节/LF摘要核对，新增1份候选说明。两正常APK保留首轮同源v2默认入口，没有test源码且debuggable=false。

真实Android36/x86_64/Hermes98：wallet UID10222、admin UID10223各inputs2/create10/reopen4组全通过；每端26项实际输入观察覆盖NUL、ID256、Boolean/type、预算、分数、NaN/Infinity/负零，完整固定拒绝包且invalid文件不存在。实际PID分别6521→6603→6682和6770→6857→6936；inputs冷启动强杀与主r2完整校验/报告ACK后强杀分开。完整header/ID/修订/长度/CRC/原payload及owner/mode/nlink核对，新进程读回同字节，durable=false读不冒充原ACK。95条原始设备命令关联保留，随后安装当前v2正常两APK、同UID并恢复钱包前台。

旧v1的A\0B→A失败报告和45字节原文件仍为失败，没有回填通过。配置只核临时安装后→重开后、正常恢复前的加密文件散列元数据；不读内容或扩大为全部用户数据验证。

Native金融独立再验、hardlink、全部unknown/fault/lifecycle、掉电/回滚、创建导入/秘密/认证/签名、可信链/账户/模拟/最终回执、其他平台、专业及完整F1–F8冻结仍未完成。完整钱包、资金授权和里程碑完成均为false；未生成完成标签，Windows取消继续适用。
