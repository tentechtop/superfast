# 008 公开观察组件：有界只读质量审阅

MANAGER-NODE-020，2026-10-16。固定closure raw SHA256 `05397d63ff6d609a325ae0483942a3c2e1b1e8bc8c31bb393faf09172f1458bd`，candidate0.66.0。只读源／哈希／已有运行记录；未编写或执行程序、测试、编译、绑定或Android替代环境。

建议在产品接线前由源码所有者处理下列两项P2问题。本批结论来自所读控制流，未执行反例或故障注入，未证明真实Android事故或资金影响。

## 020-Q1：空状态缺少外框一致性约束

文件 `CustodyObservationSummary.java`，raw SHA256 `2be705f4061866064da07afd6eae76ff333e4861fbb6ce05642a84d62c38ace2`，28–31、38、41、57行。

empty检查覆盖code、keyKnown/keyExists、目录／记录／密文、pending、孤儿、needsObservation和两个状态枚举，但漏看guardSynchronized及revision。旧Snapshot只检查这些值各自的范围，没有校验组合。因此合法枚举但互相矛盾的外框——没有目录／记录却报告guard已同步，或没有记录却有正revision——仍可满足empty，显示“未发现本地创建记录”、空note及needsReview=false。

这是表达式与已有parser的源码逻辑结论，不宣称当前JNI生产者实际输出过该组合。建议只使用外框字段补齐空状态／组合一致性判定，矛盾转未知或待核查；不要解析opaque177或提升权限。另在49–53行，读取失败／局部观察时false仍统一显示“未发现”；标题和needsReview已正确保留错误，但单项详情缺少“未确认”限定，建议随同收紧，避免把未取得的事实写成完整缺失结论。

## 020-Q2：无法投递主线程结果时缺少非UI资源收尾

文件 `CustodyObservationPanel.java`，raw SHA256 `829e3e125bbc9d6ce743349d552bff42c6ca0c5dd9714cc8860f996d9a993b75`，78–94、120–123行；关联 `CustodyObservationRequest.java`，raw SHA256 `249e253c2bab01ca54a76ad046f46d3e220a548a620663e7f18879cc2578d51b`，33–47行。

Panel90行的main.post=false分支只调用requests.close()。Request.close明确保留running等回调排空，但此回调根本未入队；该分支也没有worker.shutdown()或Panel正常close中的生命周期注销。结果是该失败路径自身没有完整的worker／票据收尾，后续生命周期可能清理，但源码不能保证会收到它。

同一worker在failure(RESOURCE)等错误对象构造或main.post本身再次抛出时，没有finally式兜底；外层只捕获RejectedExecutionException。这里是源级缺少退出路径的判断，相关平台／资源失败未运行。现有RejectedExecutionException分支在UI线程deliver能排空，不能代替这些无法投递的路径。

建议由所有者加入不操作View的失败收尾：明确排空／废止该running预约，并关闭worker；主线程可用时统一做Panel关闭／注销，失败时避免永久依赖无法送达的回调持有Activity。不能在worker直接调用当前要求主线程的close()，也不能声称中断了已经开始的观察IO。异常兜底应覆盖构造失败结果及投递失败／抛出，保留真实未知终态。

## 已核对且保留的正确边界

Summary只读232外框字段，不访问publicRecordBytes或解释opaque177。五个认证／备份／complete／fresh／funds字段固定false；数组索引来自旧Snapshot已核对的code0..16、两个枚举0..4。错误、pending、孤儿及匹配未认证通常都显示核查／未认证，界面只有刷新和详情，没有创建、删除、签名、资金或co_claim指针。

Request所有操作同步：失焦／后台推进epoch但保留running；旧callback匹配running后先排空，再按closed/active/epoch决定是否接受。重复旧callback不会排空新ticket。返回前台不自动begin，close终态不可重开；epoch到Long.MAX_VALUE时关闭而不绕回。已有公开测试覆盖主要顺序；溢出及真实平台事件顺序只有源码推理，未运行。

Panel在worker中构造真实CustodyObservation并observe，所以canonical Context路径、alias元数据、磁盘与JNI读取不放到UI线程。Activity／焦点／可见性事件驱动active；detach和destroy调用close，正常close不interrupt既有IO，shutdown允许其结束。没有Activity／产品／RN注册。真实Android回调、layout、资源失败和Q2错误路径均未验证。

## 原证据覆盖及交接

5源、observer现源＋前像2、7新class、31旧class、4raw及1execution原摘要匹配。原runner用API36声明编译3组件＋1公开consumer，JDK只运行ObservationSummaryPublicTest；classpath先新输出，再原31依赖class与android.jar，没有替换绑定或执行Panel。

原stdout记录10组／153检查，与test30–81行的packet/Summary、格式拒绝及Request顺序检查相符；其known case故意使用opaque任意字节，没有声称验证177内部。未构造Panel、调用observe/JNI/Keystore/认证或执行真实生命周期。溢出、Q1组合一致性、主线程投递失败及worker资源收尾没有这组现成运行证据。本审只读原raw，不标为独立执行通过，也未重跑它。

两项建议仅交管理者和源码所有者，本批不改008/009。node62／旧35及全局未写，旧017–019记录不刷新。原015不重试，F001不研究或关闭。产品接线／全局重启fencing、Android/JNI/认证、专业／侧信道、完整冻结和资金仍未通过。无版本、提交或标签。
