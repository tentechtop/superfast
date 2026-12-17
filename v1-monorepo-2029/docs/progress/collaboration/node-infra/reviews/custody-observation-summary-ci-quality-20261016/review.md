# 009 可移植检查入口／独立CI：只读工程审阅

MANAGER-NODE-021，2026-10-16，候选0.66.1。固定closure raw SHA256 `fdc22975ef40e983ba48b9c6f70954430406660600fb7e8b831f6c70eb897a88`。三源在开场匹配，已保存等哈希的非可执行数据快照；package原始前像另锁。只读文件与哈希，未运行入口、编译、测试、类、绑定或设备／网络。只读子审协助核对CI/package与本机JDK源，不是具名专业审查。

结论：工程接线基本符合该批目标，原Windows干净构建和缺JDK负例记录可信地关联到其固定版本；但runner有一项P2环境隔离缺口，建议由所有者修正。不得给旧业务逻辑或独立安全信用。

## 021-Q1：遗漏JDK_JAVAC_OPTIONS，编译选项仍可从环境进入

文件 `tests/native/custody-observation-summary/check.cjs`，raw SHA256 `278441ebe19a829ffa62ab9980d108af54cab6757fc54c39be779794c2366066`，93–100行。

run先复制全部process.env，仅按精确名称删除CLASSPATH、JAVA_TOOL_OPTIONS、_JAVA_OPTIONS、JDK_JAVA_OPTIONS，没有删除JDK_JAVAC_OPTIONS。本机JDK21主源文本确认javac会先解析这个环境变量再加入显式argv。因此“显式八源／空sourcepath／仅指定classpath”的工程隔离仍可能被继承的编译选项扩展。这里是源码确定的输入边界缺口；没有注入或执行新例子，亦不回溯断言原Windows运行受影响。

本地一手依据：`D:/SoftwareSpace/JAVA/java21/jdk21/lib/src.zip` raw SHA256 `9785b139f7d7fcd42818a6118ecb6023d92cc2d6b8629ca3442e63d85ec3e67d`。其中 `jdk.compiler/com/sun/tools/javac/main/Main.java`97行定义此变量，221–224行调用CommandLine.parse；`jdk.internal.opt/jdk/internal/opt/CommandLine.java`108–116行先解析环境选项再加入argv，248–256行取System.getenv。只读取归档文本，没有启动Java。

最小建议：在子进程env中同时排除此编译器变量，保留不修改全局环境的现有做法。Windows还应按环境名不区分大小写清理已知选项，而非仅对普通JS副本执行精确大小写delete；本机System.java1131–1135行说明Windows getenv名称不区分大小写。后一项为源级跨平台推理，未测试。不得借修复引入历史.class、替代绑定或扩大消费者范围。

## 其他runner边界

72–80、146–180行从明确home、JAVA_HOME或真实PATH javac选定实际路径，要求两个工具为文件、版本21；SDK检查android-36位置、ZIP magic与source.properties的ApiLevel=36，记录对应哈希。这是已安装工具／声明来源检查，不是发行者签名或整个工具链的专业真实性证明。

141–145、182–199行mkdtemp新建本次输出、classes和空sourcepath，显式编译8个真实声明，classpath只有android.jar。200–205行只运行原ObservationSummaryPublicTest，运行classpath为本次classes＋jar，使用path.delimiter；96–102行shell:false及分离参数，Windows隐藏窗口。没有引用历史.build classpath、启动Panel/JNI/认证/native或原015入口。

85–127、221–228行保留完整stdout/stderr文件及退出码／signal/spawn错误，失败标failed并非零退出，无skip或工具缺失回退；原证据目录不作为写入目标。206–210行结束后重新核对8源和jar；source.properties只记录开场哈希，没有末尾重核，故不声称它在全过程不变。也未对Linux可用性或所有文件系统／进程失败做新运行验证。

## CI及package对照

workflow raw SHA256 `dab4d9da7f221c741544f73d8c184c7dce5b4f8104650aea708936346facc161`：5–15、18–28行paths覆盖固定runner、全部8编译依赖、package与workflow自身；29–30行仅contents:read；32–47行独立public-java-only job，Node24.16.0、Temurin21、API36，仅执行新npm脚本。48–53行always上传本入口输出。没有新增NDK/crypto、旧job扩容或旧套件调用。

package新raw SHA256 `bfd1c5062224f5e10231f0b1afa1550a2be3130ee6d199d77c72e9c35b2acebe`，前像 `481a025ef24686c3897ed46c3b7e34e5d90c18065d38eb41f2d72c9595b60efa`。对照只有新增 `test:custody:observation-summary` → node check.cjs 一项脚本，无依赖／其他配置改动。本批不改任何共享文件；Q1精确请求留在handoff交所有者。

## 原证据确实覆盖的范围

原local-execution及其fresh `.build/.../run-kzGf7I`记录为Windows/Node24.16.0：四个JVM命令exit0，8个显式源、21个本次class；编译为空sourcepath／只有API36 jar，运行只有新classes＋jar。原raw和其证据副本同哈希，stderr保留。只执行旧公开main的10组153，没有Panel/JNI/认证，不增加业务或独立安全信用。

缺JDK原负例是另一个fresh run-B1eLCz目录，exit1、commands为空、result=failed；stderr为明确ENOENT，未发现回退或残留passed。Linuxprobe本身exit0只是查工具：stdout空、stderr为WSL代理提示；它不等于Linux构建通过。Linux入口、远程CI均not_run，没有安装或触发。本批没有重复这些检查。

008业务源仅引用009执行元数据中的固定哈希与21class，未读取或据当前FIX016变化刷新它们。后续若runner增加新协作者源属于下一版本，不并入009。原020的业务needs_changes、产品接线／重启fencing、Android／认证／专业、F001、完整冻结和资金状态不提升；node62／旧35与全局未写，无版本／提交／标签。
