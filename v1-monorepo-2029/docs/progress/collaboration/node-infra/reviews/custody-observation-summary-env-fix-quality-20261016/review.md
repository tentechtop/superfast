# MANAGER-NODE-023：FIX017 环境过滤核对

结论：接受固定输入的 runner 环境过滤源码修订，未发现明确新增问题。021-Q1/P2 在本次源码层面已补齐；旧 009 的 needs_changes 工程记录保持，不追认旧 Windows 运行受到影响。

输入 candidate 0.66.3；closure raw SHA-256 为 ec621a56b06d9b6c291e9e76d1741fa5d95080fd5fb88d34d5792a274f7601e7。新 runner 为 26f4b7abd4e05fdf2fae4f5e2d222c1951f416ce6b23bd29206bcf6f8206b283，原像为 278441ebe19a829ffa62ab9980d108af54cab6757fc54c39be779794c2366066；保存精确非执行快照，未改被审源码。

固定快照第 93 行复制 process.env，第 99 行加入 JDK_JAVAC_OPTIONS，第 102 行只在 Windows 将名称转为大写，第 103 行删除副本中的原始 key。因此覆盖 Windows 同名异大小写项，并保持 POSIX 精确名称匹配及父进程环境。过滤范围仅为列出的 5 项，不宣称隔离全部继承环境。

原像/新源码的过滤段之前与之后文本均一致；源码列表、classpath、main、参数数组、shell:false（107 行）、失败退出（127–134、230–237 行）及证据输出逻辑未改。独立只读协作者得到相同结论。

作者 verify.cjs 第 4–16 行从实际 runner 抽取过滤段，以公开 fixture 检查 27 项：5 名称各 4 项，加 3 个保留名称各 2 项，再加 fixture 键不变 1 项。第 18–22 行仅在 child env 放入公开的无效编译选项，使用混合大小写名称 jDk_JaVaC_oPtIoNs 调用真实入口一次；源脚本、verification/invocation、entry raw、execution 的 Windows 路径、4 项 exit 0 与 25 class 记录相互一致。该脚本及入口 raw 作为本次观察的辅助作者资料单独记哈希，不将它们冒充 closure 内直接锁定项。

8 份编译/运行 raw 与 25 class 均匹配 closure 哈希；已读 raw 仅含版本、执行路径和固定检查摘要，无真实环境值或凭据。既有 main 的 16 组/232 项完全复用，不能算新增业务或独立安全信用。本批只做文件、哈希及书面核对，未运行脚本、测试、编译或 JDK；已有证据的对应性不等于独立重现。

Linux、remote CI、Android/设备、Handler/Activity/JNI/AppUID、真实 OOM、专业安全验证、当前 010 接线均 not_run。原 015/F001 保持开放，不研究或重试。本批不重哈希旧 Java/native/008/009 全量，不提升产品、资金、完整冻结或里程碑状态。节点运行时 62 文件、钱包、手机、根配置、全局文件、旧记录、版本及标签均未写，Windows 产品构建仍取消。
