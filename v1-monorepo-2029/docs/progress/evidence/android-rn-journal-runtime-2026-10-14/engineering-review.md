# Android RN journal 独立工程证据关联审查

审查结论为 `passed_scoped_evidence_association`；实际 RN 消费者验收为 `failed`。审查员仅阅读源码并核对已保存的原始字节、摘要、CRC、source map 和实际命令记录，没有运行构建、功能套件或 ADB。完整绑定见 [engineering-review.json](engineering-review.json)。

两端第六版测试 APK 的10条构建/检查命令均退出0，原第5版8条结果及所有前期失败保留。9份最终新源码与 source-sixth-before 对应，406份旧产物的对象、原字节及LF摘要保持。测试入口保留原产品组件、包名、公开预览签名及UID，临时debuggable和Release native ABI不作为生产安全批准。

钱包原create实际10组9通过1失败；最后inputs只定位原失败边界，2组1通过1失败。SDK36/x86_64/Hermes98、UID10222/PID6104的实际数据表明：非法ID、fraction及负零返回固定拒绝；原公开输入 A\u0000B 得到payloadBytes=1的native成功ACK，而完整关联失败。45字节原文件独立核对完整header/ID/修订/长度/CRC，实际payload是A，owner/mode/nlink为10222:10222:600:1。RN String转NewStringUTF(utf8.c_str())与此结果一致，但不将源码推断冒充AAR内部执行追踪。

这是未闭合的RN跨桥字符串边界问题。消费者正确保持WRITE_UNKNOWN停用，没有重试、reset或发布成功报告；metadata捕获退出0不等于验收通过。后来读取的原public主r2/坏native修订1/invalid A文件仅是原字节观察，不是原ACK、新runtime load或SIGKILL/reopen证明。

两端正常APK在原失败后恢复；最后trace又恢复钱包原正常APK/同UID并打开钱包前台，admin保留正常恢复版本/UID10223。配置只核对临时安装后→测试后、正常恢复前的加密文件散列元数据，未读取内容，不扩大为更新前/正常恢复后全部用户数据验收。

钱包kill/reopen、admin实际runtime、全局STOPPED恢复、原生金融再验、掉电、其他平台和具名专业审查均为not_run。完整钱包、签名/资金权限、完整冻结和里程碑完成均未批准；Windows交付取消继续适用。
