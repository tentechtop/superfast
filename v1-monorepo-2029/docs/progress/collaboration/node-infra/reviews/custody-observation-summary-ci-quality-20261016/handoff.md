# MANAGER-NODE-021 交接

ready_for_review，009工程接线基本符合范围，建议先由所有者修021-Q1：固定check.cjs `278441ebe19a829ffa62ab9980d108af54cab6757fc54c39be779794c2366066` 的run()93–100行未清理JDK_JAVAC_OPTIONS。本地JDK21主源已确认编译器读取该变量；Windows已知选项名清理还应避免大小写变体遗漏。仅源码结论，未执行注入，未判定原Windows运行受影响。

精确共享修改请求：在所有者当前后续版check.cjs的子进程env过滤处补该变量及Windows名称规范化，保留shell:false／独立新输出／显式源及classpath，不回退FIX016来源列表、不改package或膨胀CI。本批不写共享源码。

固定closure `fdc22975ef40e983ba48b9c6f70954430406660600fb7e8b831f6c70eb897a88`。三源已保存原字节只读数据快照，package前像另锁；42个原class／raw／execution关联匹配。Windows原记录确为新输出8源→21class及旧main10/153；缺JDK负例exit1且0JVM命令；Linux／remote not_run。不是业务或独立安全信用。

详见[审阅](review.md)、[结果](review-result.json)、[清单](source-manifest.json)。008业务仅引用009固定hash／产物，未看当前FIX016 diff；后续来源变化只记录为新版本。node62／旧35／旧材料／全局未写，零新程序／测试／编译／绑定／设备／网络。原015不重试，F001不研究或关闭；020业务needs_changes、产品／认证／专业／完整冻结／资金门槛不提升。
