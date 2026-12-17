# 007 公开责任与观察模块：只读源码质量审阅

MANAGER-NODE-017，2026-10-16。固定 closure raw SHA256 为 `e62868129e81364f9cb08baadc48e36049a0f472040f0f50b931c4ca710e35c1`。本批只读文件、核对哈希并书面审阅，没有新增或执行程序、测试、编译、动态绑定、设备／服务／网络操作。

结论：已完成这个独立模块的有界源码审阅。没有从所读代码确定新的权限授予缺陷；记录一个低优先级 JNI 失败路径质量问题 Q1，以及产品接线前必须保留的接口和验证限制。它们不等于运行通过或完整安全审查。模块没有接入创建／导入／发布入口，没有完成产品重启 fencing。

## 固定对象与所有权

新 9 源与 closure 相符，49 份 `source-before` 历史依赖快照相符。共 58 条见 `source-hashes.json`。复用 `task_journal`、`vault_store`、固定 trusted Context/noBackup 与 alias 元数据接口。正在013修订的 custody_host_jni.c、NativeVaultHost.java、NativeCustodyOwner.java、ProtectedCustodyActivity.java 只锁定007历史快照；未阅读它们当前 diff，未刷新旧摘要。

已有 12 binary、31 Java class 和55 raw记录共98条哈希相符，见 `artifact-hashes.json`。此关联只确认所读作者产物和记录，没有重新执行或独立复现。node62 与016清单逐项相符，本批没有源码改动；旧35保护基线未刷新。原015中断仅引用已有记录，不研究或关闭F001，不以本审替代原执行验证。

## Q1：JNI 类查找失败后，应先退出再分配下一对象

类型：源码可确定的失败路径质量问题，优先级P3；未运行、未证明实际Android故障或资金影响。

- 文件：`native/wallet-custody/observation/observation_jni.c`
- raw SHA256：`60416f5162caa1b3a73218bb8e43c7e68f27b5e79d14064d41f50dd2b9f5067a`
- 行8先取 `GetObjectClass`；行9在 wallet 非空时分配和填充数组；行10才处理 `!type`。因此条件性的类查找失败没有立刻停止后续JNI分配。外层行28最终保留异常并返回NULL，没有据此生成授权成功，但局部失败处理顺序仍可收紧。
- 建议：取得 type 后立即核对返回值和 pending exception，再做数组分配；数组填充、method lookup及调用后也统一使用已有cleanup出口。保留异常及真实失败，不能清除异常并包装为成功。此建议不引入新接口、密钥读取或测试变体；由源码所有者在授权批次处理。

## 责任 ACK、票据与取消

以下定位针对 `creation_observation.c`，raw SHA256 `9ddd964999f67dae7e76e52b315277b82be7f35d371b5c7878d94244a5d03d53`。

|边界|源码核对|实际限制|
|---|---|---|
|初始票据|148–168行先观察／拒绝既有slot和孤儿，非零内核随机operation ID；165行write_stage，只有成功ACK且取消检查通过才交出handle|随机ID是公开操作标识，不是新的钱包entropy或资金能力；没有冷启动恢复票据API|
|完整ACK|137–146行要求TJ_OK、present、durable、精确revision、长度和payload全相等|读取既有记录不算本调用ACK；失败保留unknown/冲突/BUSY并停止ticket|
|KEY_INTENT一次进入|174–180行检查创建PID、stopped、try-lock、current及stage/used|只消耗本地预约，不创建key、不认证；重复／错阶段停止使用|
|PUBLISH_INTENT|181–187行要求stage1、已进入key、预期revision及已知单一key事实，再CAS stage2|只有完整ACK后才能进入一次publish；alias存在不是AEAD或人类确认|
|原根与历史|128–132行核对持有目录与固定父FD下命名目录的dev/inode、策略、完整记录及revision；CAS再次核对revision|固定父FD由可信调用者保持有效，不承诺恶意同UID替换／回滚防护|
|取消|200行atomic store；acquire／enter检查stopped；write_stage在ACK后再查撤销|co_cancel不获取mutation mutex；不能撤回已开始IO，不能把ACK_REVOKED的完整ACK当新入口权限|
|一次late fact|189–198行只允许stage2、已进入publish、尚未report及精确revision；取消后仍可记录一次；已经撤销的DURABLE映射为DURABLE_REVOKED|report是可信生产者报告的公开事实，未验证实际AEAD；报告失败后不获重试或新票据|

BUSY有两种来源：本地try-lock未取得时未执行current/写入；取得锁后current的guard BUSY或CAS BUSY则会停止ticket。调用者不能只按相同CO_BUSY代码推导ticket仍有效，更不能自动开始新entropy／接纳不明根。写侧失败输出由uncertain/acknowledgement初始化，unknown ACK带needsObservation；成功ACK也始终不携带资金权限。观察失败允许保留此前已获得的公开磁盘事实，不能一律清空而隐藏既有责任；所有授权字段仍为零。write_attempted表示进入写调用流程，不保证底层已执行实际payload写系统调用。

write_stage成功后保留的公开ACK与取消后的入口许可是两个事实。co_report在形成记录后遇到并发取消时，可能保留DURABLE记录并以ACK_REVOKED返回；不能仅用record.outcome显示“创建完成”。公开接口所有authenticated／backup／creationComplete／fresh／funds字段保持零。源码没有把这些磁盘事实升级为上述权限。

## 观察、原有存储及解析边界

`creation_observation.c` 47–125行和 `observation_directory.c` 9–20行仅打开既有固定子路径。Java16–29行取框架application Context、UID和canonical dataDir，避免会创建目录的getNoBackupFilesDir及旧nd_open。JNI只暴露观察，不暴露begin／enter／report或票据。resolver本身没有mkdir、修复、删除；责任目录存在但空／缺guard／pending／非法条目均阻断新claim。

没有有效责任记录时，alias及文件只列为未归属；没有把孤儿采纳到当前操作。有效责任下，ciphertext匹配只核对存储外框、CRC及公开identity。`vault_store.c`历史快照54行已检查wallet_id，`creation_observation.c`108行再检查profile/index/pubkey/address；MATCH_UNAUTHENTICATED没有被称为认证、备份或完成。

观察不是绝对零写：历史 `task_journal.c` 113–150行的acquire_lock以O_RDWR/O_CREAT方式处理guard并fsync已有guard及目录；tj_load359–384行使用该锁；历史vs_load58–87行复用tj_load。观察器在调用前检查guard存在，且只在协作方不删除guard的约定下避免创建。若违背这个约定并发删除，旧load仍可能创建guard；本模块没有宣称抵御恶意同UID、root、删除或回滚。观察不调用CAS、pending cleanup、key创建／删除或ciphertext发布。

177字节记录的严格解析位于C38–45行：精确长度、magic、version、reserved、purpose/stage/outcome、profile／结构和外层revision=stage-1均经round-trip核对。结构校验不独立验证公钥／地址确由secret推导。

232字节外框由JNI29–33行组装，Java57–66行严格检查长度、magic、code0..16、responsibility/ciphertext0..4、flags0..511、非负revision/counts及7字节尾部零。枚举范围与当前C头一致。**Java的177字节区域是opaque副本**：它不再次解析内部magic/stage，亦不逐项核对内部stage与外框revision的一致性；仅从本JNI/C已解析路径取得，不是独立的177字节验证器。接线不得把它当成已认证或可恢复能力；若以后需要Java解释字段，应由后续授权实现明确decoder／一致性验证。这是现有接口边界，不宣称已复现绕过。

keys回调借用同线程JNIEnv／对象，仅返回known alias存在及unowned数量。Java keyFacts32–49行调用旧exists和KeyStore.aliases，未调用getKey/create/delete或认证。alias枚举与磁盘读取是先后观察，不是跨Keystore／文件系统原子快照；溢出／未知不能映射为空或完成。

## 所有权与尚需验证的顺序

co_claim为不透明、创建PID绑定的本地原生所有者；父目录FD被复制，回调及context由可信owner保持存活。mutation取得try-lock后持锁做IO；co_cancel走独立atomic，不等待该锁。destroy不是并发关闭屏障：头文件49–51行明确要求workers全部返回后才destroy，C201行本身不join。已有C测试在线程join后destroy，不能推定未来产品入口也已满足。

取消与一次enter最后检查之间、report形成公开outcome与取消／ACK之间、Context/JNI异常路径、别名枚举与磁盘变化之间，尚无本批新运行证据。具体产品owner必须分别落实取消归属、worker join、IO事实保留和不重新授予权限。仅从源码和作者有限案例不能证明所有调度、实际AppUID生命周期或重启fencing。

## 作者已有证据核对：只看记录，未执行

`runtime.stdout.raw`记录23组／279主进程检查、8个真实子进程SIGKILL；`native-execution.json`记录最终x86_64静态NDK Bionic测试在WSL/ext目录执行exit0。stderr是WSL localhost代理提示，没有本模块测试失败。两个ABI编译、JNI符号／ELF和Java编译记录均为作者证据；本批只读关联。旧20／241是PID绑定前版本，未与最终计数相加。

|现有源码位置 observation_test.c|可以对应的作者路径|
|---|---|
|69–73行|空观察、拒绝既有slot／错序预约、报告WRITE_UNKNOWN事实、孤儿alias或密文、公开identity不匹配|
|74–76行|短记录／profile错误／外框损坏、删除guard后不主动修复、begin在rename后ACK未知而无票据|
|77–82行|并发begin、PUBLISH_INTENT同步期间取消、key inventory未知、fork继承PID拒绝、并发intent、intent未知后停止|
|51–67、83行|8个子进程的pending同步前、rename后目录同步前、初始ACK后、key后、intent后、cipher后、report后及取消后report切点；waitpid确认SIGKILL，重开只能观察，不能新建票据|

子进程中的断言计数没有自动回流到主进程279，报告正确使用“主进程检查”。测试使用软件key存在标记及已固定公开cipher fixture，未触及真实key、认证或资金。它没有执行existing-only Context resolver、Android Java packet parser，未覆盖全部177字段非法组合、全部BUSY／IO／资源失败或所有取消交错。SIGKILL也不是掉电／真实EIO保证。源码中这些未覆盖分支只能记为未运行。

## 交接结论

可接纳此有界源码审阅及哈希关联；Q1建议由所有者在后续授权批次处理。产品writer入口接线、全局重启fencing、实际Android/JNI/AppUID/Keystore、认证／人类备份、取消与销毁顺序的运行验证、远程CI及具名专业／侧信道审查仍未完成。本批没有替代或关闭F001，也未重跑原015或任何旧套件。

写入只发生在本review目录及本方status/handoff。没有改钱包、节点62、全局current／SESSION_LOG／manifest／root CI或版本、提交、标签。完整冻结、可信链、资金与里程碑状态不提升。
