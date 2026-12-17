# Wallet 005 publication 跨作者工程复核

MANAGER-NODE-013，2026-10-16。节点对话独立审阅钱包 005，不是本模块作者，不承担协调者身份。本次发现 **1 项 P2 控制器缺陷**，有精确版本和隔离公开探针；候选建议 **needs_changes**。不修改钱包源码，交管理者安排所属作者修复。

## 精确范围

唯一版本入口：`docs/progress/evidence/native-custody-publication-2026-10-16/closure.json`，raw SHA256 `281c957d7562403004621cc9187a254325c2a7a412318fd24dad07245a0b6b7a`，批次 `NATIVE-CUSTODY-PUBLICATION-20261016`，candidate0.63.0/514 draft，软件仍0.0.1。

开审37/37源（13新源、24复用）原始哈希匹配，复制到本目录 locked-source，0排除；18二进制+18Java class+6公开class共42旧产物匹配。只读锁定副本；旧host v1/底层恢复审阅继续引用其精确范围，不把结论套到005，005也不套到后续006。下文源码行号均指本目录 locked-source 中保留的原路径。

42项只作旧产物身份关联，没有重建或运行旧23组C、14JDK、1compat、host v1/recovery/Unicode/AEAD/store或Linux race套件。本次仅新建一个有针对性的控制器反例探针和一个正向控制。

## F001 — P2：观察停用后已存在的创建草稿仍能开始发布

版本：上列closure。`native/wallet-custody/android/src/main/java/com/superfast/walletcustody/NativeVaultHost.java` raw SHA `ff606d14ebf40a43d9c0f7dfedceaa7643aa7665f3c117aa1d2cabd93ff7a222`。

具体位置：`prepareCreatePrecursor` **130–155**（133行只在入口检查creationStopped）；`CreateAttempt.requireActive` **177–179**（只检查cancelled/closed）；`CreateAttempt.complete` **200–222**（206–213进入nativePublish前没有检查creationStopped；221行只有结果返回后置位）。

合法API顺序：

1. 同一未关闭host调用两次prepareCreatePrecursor，得到两份已ready、各自拥有native ID的A、B。当前实现用creations集合且没有单一attempt限制，原生允许最多8个pending ID，因此这一状态无需修改控制器内部字段。
2. A.complete得到本协议允许的`UNKNOWN/WRITE_UNKNOWN`（packed3/17）。result.requiresObservation为true，creationStopped被置true。
3. 再调用新的prepareCreatePrecursor，正确抛出OUTCOME_REVIEW_REQUIRED，证明停用确已生效。
4. 调用此前已经ready的B.complete。它只检查自身cancelled/host.closed，仍进入nativePublishDraft；若该调用得到合法DURABLE/OK（packed1/0），会返回DURABLE和公开identity。

这与005规范“controller blocks further creation after outcomes requiring observation”的边界不符：在明确停用之后还能开始另一份native发布。它没有覆盖/重复同一ID，不能描述为双花；实际影响是未决落盘结果后的owner级阻断不完整，调用者可能继续创建钱包记录并把另一份结果当成功，增加需观察/恢复的本地状态。当前产品/备份/资金入口仍未启用，因此不声称真实资金攻击或已发生真实密文写入。

**独立复现已成立的部分**：`probe-execute.stdout.raw.txt` 输出A的UNKNOWN触发新建入口阻断，而B仍第二次进入发布边界并接受DURABLE。`probe-result.json` 保存精确源、fixture、JDK版本、编译/执行命令和class哈希；4条命令exit0。探针成功的含义是“反例被复现”，不是功能通过。

探针编译未修改的005 NativeVaultHost.java与VaultPublicationResult.java。Android Context/Looper/Key/认证类型是公开JDK替身；仅将5个JNI native声明改接确定性边界：begin/cancel/prepare/bind/publish。ASM变换名单与原class/fixture class的哈希保存，控制器prepare/requireActive/complete/result逻辑没有改写；CreateAttempt类本身也未被变换。反射只模拟成功的libraryReady与native正常构造DraftPlan，不读写creationStopped、attempted、ready等政策状态。A/B均通过真实控制器方法准备及完成，输入无秘密，结果码是C/JNI实际定义的合法值。这不是同进程恶意代码隔离测试，也不是实际Keystore/JNI/磁盘证据。

**最小修复请求**：钱包作者在既有CreateAttempt开始nativePublish前同样执行owner级OUTCOME_REVIEW_REQUIRED检查，并明确它与设置creationStopped的并发线性化。停用时撤销尚未开始的其他草稿，不能让早已返回的B句柄绕过新建入口检查。可按owner只允许一个待办创建，或以host级门控覆盖多个attempt；选择由作者处理。已经启动的同步IO不能假装未写，仍需保留其UNKNOWN/DURABLE_REVOKED等真实结果，不能在修复中新增自动重试、新熵、覆盖或重置期限。补一个“A/B先prepare，A unknown或durable_revoked后B不能再开始native发布”的控制器消费者。无需更改协议/funds授权。

复现后未继续动态业务运行；未修共享源码以掩盖结果。006未审，不推定其有或没有同一问题。

## 其余源码审域及推理

| 审域 | 精确位置 | 判断及边界 |
| --- | --- | --- |
| 单一原生所有权 | host/custody_host.c:11–54、93–160、276–295、323–362 | registry_lock保护id、链表、running、kind和释放。prepare持running拥有payload/metadata，idle reaper/cancel不提前free正在使用的worker；完成时在同一锁下决定保留idle或擦除。kind隔离同步句柄和draft。publish只消费一个draft，重复运行BUSY/消费后HANDLE。C存活、不重叠、稳定有界缓冲与受信任callback合同继续适用。 |
| reaper初始化/故障 | custody_host.c:28–91、280–281 | pthread_once只建一个process-owned detached线程，cond显式选择CLOCK_MONOTONIC。任一init/attr/create失败不置timer_ready，draft准备拒绝并撤销id；cond等待的非timeout错误置broken，擦除idle、撤销running、后续draft拒绝。部分init成功后的静态cond未销毁并不形成按请求无限分配；未把它宣称为完整资源故障验收。原同步工作不依赖新draft计时器成功。 |
| 期限与无回调清理 | custody_host.c:55–79、93–115、162–177、276–321 | deadline来自原nh_begin且无prepare/bind/publish续期；reaper循环扫描状态并按最早绝对期限等待，虚假唤醒后重查。空闲到期直接清payload+session，无须再来API调用；运行中只用原子stop_reason/cancel撤销，worker返回时清理。计时器与恢复共用nr_monotonic_ms。同步KDF/provider/IO无法强制中断，长期不返回时不能承诺马上清理其缓冲。 |
| 原子停止原因 | custody_host.c:35–47、64–76、124–133 | 首个原因CAS记录后才置cancelled，恢复模块接收相同atomic取消标志；host在边界及最后发布前重查原因/期限。reaper对running只撤销、对idle只在锁内擦除，未观察到明确data race或use-after-free源码反例。未新增C race/故障注入运行，不能写成已通过线程检测。 |
| nonce/AAD一次绑定 | custody_host.c:304–321、338–344 | bind仅kind1转kind2，受锁保护；复制12字节nonce，按native完整identity/payload长生成165字节AAD，二次bind拒绝且不能替换。错误bind清该draft；unbound publish消耗kind1失败。publish使用自有payload，并严格核对总cipher长及完整AAD快照，不能接受任意外来ciphertext或相同地址不同key/profile/index。受信任seal仍承担真实AEAD责任。 |
| 秘密跨认证等待 | custody_host.c:224–243、276–295；NativeVaultHost.java:130–158；AndroidVaultKeys.java:161–174 | 只有native draft跨等待持有payload。Java等待阶段只有public plan、system Cipher/nonce和预分配公开result；complete worker才经JNI建立私有Java plaintext数组。PreparedOperation先消耗bound、核对实际原CryptoObject，再构造旧one-shot AEAD并完成。Java AEAD的elapsedRealtime期限与native CLOCK_MONOTONIC不同；新的Java操作不延长原native期限，native返回后仍检查。未承诺无效认证回调下JNI从不临时构造私有明文数组；承诺是该受控worker副本不外露并清理。 |
| JNI复制/异常 | android/jni/custody_host_jni.c:167–209 | prepare只向Java返回public plan；构造/查类失败取消原id。seal从本次native payload构造受限header/AAD和私有数组，调用实际PreparedOperation.completeEncryptBound，密文必须是payload+16，所有array在异常收集后wipe并释放local refs。明文不进String/RN/log/模型。VM/provider内部副本及致命VM故障不受本层擦除证明。 |
| 磁盘事实 | custody_host.c:323–362；store/vault_store.c:90–129 | 发布前vs_open验证并复制专用dir FD，存储仍用原create-only CAS。CONFLICT保留原记录、不写覆盖；BUSY返回NONE；其他非OK保守映射WRITE_UNKNOWN；完整vs_create ACK才DURABLE。开写之后取消不承诺没写。final检查撤销ACK转DURABLE_REVOKED，只有OK+DURABLE携带identity。NONE/HANDLE不是此前或别处无记录的证明。 |
| JNI最后清理/VM结果 | custody_host_jni.c:211–226；NativeVaultHost.java:200–227；VaultPublicationResult.java:21–42 | JNI返回primitive packed int，Java result在准备期分配，减少IO后结果对象OOM窗口。nd_close失败对DURABLE转revoked，对NONE保留storage失败；unknown/conflict事实不抹掉。Java捕获native/VM运行异常保守记UNKNOWN；owner晚取消把DURABLE变revoked而非NONE。preexisting vs_close的void目录dup关闭语义继续沿用，不把所有物理IO故障、providerVM内部故障或fd故障覆盖当已验证。F001是此表中owner级跨attempt停用的明确缺口。 |
| Context/钥匙/旧open | NativeVaultHost.java:33–81、84–126；host/custody_directory.c；AndroidVaultKeys.java | 保留旧受信任credential Context/UID/canonical noBackup固定child、NOFOLLOW owner/mode/FD和系统key逐次认证策略。新路径仅native内部创建key+prepare，不向外传provider/路径/blob。失败准备可能留下orphan系统alias，明确不删除/静默复用或重生。旧open/sync兼容只引用作者的受影响compat证据，不重跑。 |
| 根脚本/CI关联 | scripts/check-node-infra.mjs；.github/workflows/android-custody-publication.yml；host/CMakeLists.txt | 只读关联本closure版本，未执行根全量/kill计划或远程CI。normal/test库目标及public GCM隔离依旧；符号结果只引用closure旧产物身份，不冒充本次nm/双ABI重新构建。 |

## 证据限制、共享请求及下一步

本审的确定缺陷只有F001；没有另一个未复现疑点被当成发现。C timer实际启动失败/条件变量故障、真实Android Context/JNI/AppUID/Keystore/原CryptoObject、后台/睡眠/备份/import UI、物理IO或断电、远程CI均 **not_run**。完整受保护owner/备份/导入/逐笔签名与产品使能是005明示未实现，不能借后续WIP补证。既有23C/14JDK/compat、恢复/Unicode/AEAD/store、Linux-race不重跑。

补充只读primary：AOSP Android16 r1 [pthread_cond.cpp](https://raw.githubusercontent.com/aosp-mirror/platform_bionic/refs/tags/android-16.0.0_r1/libc/bionic/pthread_cond.cpp)中condattr保存clock选择、timedwait取该clock、等待解锁/重锁并允许虚假唤醒，支持上述源码模型；不推定实体手机相同framework字节或已执行本库。OpenGroup网页请求403/不可访问，未据其作新事实结论。底层认证对象引用继续沿用旧v1报告核对的官方AOSP/API范围。

请管理者将F001交钱包作者，在其拥有的NativeVaultHost.java及相应控制器测试中修复。无需本对话改rootCI/global/manifest或跨对话发信，修后需新的精确版本与受影响消费者，不改005历史结论。节点61份、旧35 protected基线及34不变+1已授权shared delta开末核对，详见closing-check。无节点/钱包/设备源码修改、无实际秘密/凭据、无资金/版本/tag操作。

这是另作者AI工程复核，不是具名专业/侧信道/完整冻结/真实平台或资金批准。005建议needs_changes；006单独验收。
