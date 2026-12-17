# F8 Android 已签任务日志 RN 传输候选

版本 `0.2.0`，状态 `draft`，M0.04。此批复用不变的 Android Java/JNI/C
日志宿主和 `deliveryJournal.ts`，实现它们之间实际可编译的 RN 传输及两端
Android 包登记。不改变交易、资金授权、签名或最终性规则。当前 RN 传输升级
为 `protocolVersion=2` 数值字节数组；v1 String 入口不保留兼容。升级表示与
实际阻断依据集中见 [RN 字节候选](android-rn-journal-bytes-candidate.md)。

## 固定边界

- `native/wallet-delivery/android` 是一份共享 Android library；钱包与管理端
  都登记 `SuperfastTaskJournalPackage`。它直接编译旧 Java/CMake/JNI/C 来源，
  不复制 CRC、锁、CAS、金融 codec 或签名器。
- 原生模块名 `SuperfastTaskJournal`，常量 `protocolVersion=2` 只表示传输版本，
  不表示可信资金状态、设备认证或金融记录已经验证。只有异步 `loadBytes` 与
  `compareAndSwapBytes`，没有 String 输入入口、v1 fallback、路径、FD、目录权限修改、秘密、签名、发送交易、网络
  或 Agent 工具接口。模块自身仍是 opaque ASCII 本地存储能力。
- Context 的目录核对、宿主构造与所有 IO 放到有界 worker；主线程方法只做
  参数预算、拥有快照及有界排队。getConstants 不触发宿主/Context 文件 IO。
  单 worker 与最多16项待执行队列，系统文件 IO 无界或挂起不是队列可解决的
  问题，不能因此声称硬实时。平台仅 API24+ x86_64/arm64-v8a；其他 ABI/平台
  保持不可用，不回退到 JS 内存或不耐久文件。
- 原生 ID 输入是精确16个有限整数0..255的数组，拒绝负零、空洞、null、
  字符串元素与全零；载荷输入是1..140000个有限整数20..7e的数组，不接收
  String、NUL、空洞、null、负零、NaN、无限值、分数或超预算。expected
  仍为 nullable safe integer revision，拒绝负值及负零。方法同步按 ID、
  expected、payload 长度、payload 全元素的顺序校验，拥有 lowercase32hex
  ID/完整 ASCII String/Long 后才入队；数组对象不进入 worker。对应固定
  拒绝为 JOURNAL_ID、EXPECTED、PAYLOAD_LENGTH、PAYLOAD_ASCII；拥有分配
  失败为 MEMORY，不泄露元素或异常。由数值完整校验后生成的内部字符串
  继续复用旧宿主，不改变文件格式。JS Bridge/VM 在进入方法前的非数组
  类型错误与资源耗尽仍可能直接失败，RN 也可能先物化完整输入数组；Java
  方法不能保证这一层之前的固定 packet 或全栈资源上界，不能视为成功或
  “未写入”。结果与 Promise 错误不携带路径、平台异常或载荷文本。
- 原生成功返回精确五数据字段 `present/revision/payload/durable/errorCode`，
  `errorCode=null`；旧宿主普通失败的固定代码不变。CAS未知写、输出准备/桥
  传递失败、运行中任务失效不能生成成功 ACK 或被当作确定未写；停止当前
  宿主，下一生命周期只能新建并查询实际记录。销毁不批准恢复或盲重试。

## 共用严格记录接线

`packages/wallet-ui/src/deliveryJournalAndroid.ts` 只接受固定的
`DeliveryJournalIdentity`，只在可信钱包宿主构造，不注册到模型工具表。
构造时一次解析真实 `NativeModules.SuperfastTaskJournal`、版本、两个方法及
其 this，后续替换模块或方法不能改变此实例。真实 RN 模块可以是 proxy/lazy
getter；这个宿主能力与不可信返回数据分别处理，不把整模块误限成三个字段。
该适配器必须要求版本2及固定 bytes 方法，在桥前验证、复制并预算数组，
不接受旧版本/raw String 方法降级。数值 byte 传输不是金融 decoder，也不
因此获得签名、账户、最终性或资金真实性。

返回 packet 必须是普通或 null-prototype 对象、精确五个 own 数据字段；拒绝
访问器、未知字段、symbol、类实例及失败包。load 的不存在严格为
false/null/null/false，存在时只允许安全修订、ASCII载荷、durable=false。
CAS只允许完整原payload、expected+1（创建0）、present/durable=true。
投影后只有精确四自有数据字段，复制并冻结，再交给旧严格 shared adapter。
平台/模块/load传输错误固定 `UNAVAILABLE`，CAS传输失败固定 `WRITE_UNKNOWN`；
任何CAS失败仍由旧 shared adapter 停止该实例，重构后先load，不能继续发送。

新的 JS factory 仍引用当前 RN 原生 module，只有该 module 继续可用时才可查询。
真实 Java module 因未知写、输出传递失败或 invalidate 已全局停止后，单纯重建
JS factory 不解除停止；必须新 module/runtime（例如重新启动 APP）再load。
当前没有 same-module reset/reopen API。脚本消费者的 fresh factory 查询只能
验证脚本端口的未知完成语义，不能冒称实际 module 停止后的恢复已验收。

完整 DeliveryRecord 的身份、金融字节结构、payload内修订与本地修订、规范
JSON、终态/次数/停止发送转换，仍由旧 adapter 与 `copyDeliveryRecord` 校验，
不新写第二套金融 decoder。此处结构核对不验证真实签名、回执最终性、链状态
或新鲜性；旧执行器的 checkSigned/verifyFinalized 义务不降低。原生opaque
模块也没有独立重验金融JSON，不能据此宣称原生金融门槛通过或隔离同UID恶意
JS。产品资金路径仍不能调用本模块绕过完整冻结、安全、认证与逐笔签名。

## 验证和留项

新消费者只验证新五转四/模块版本与方法捕获、严格shared组合及失败恢复边界；
脚本原生端口不构造真实 fsync/APP UID 证据。旧67 delivery、旧strict adapter、
126 C与密码学/codec同版本行为不重跑。根独占实际受影响的 Android编译/包
验证，两个产品用同一库；新安装包、真实 RN/Hermes调用、wallet/admin各自UID、
完整载荷/CAS/强杀恢复必须分别用实际证据登记，不把旧独立probe的16组移植。
先前版本1的脚本/Java probe/实际产品结果均保留其原始范围；不自动成为
版本2字节表示、原NUL拒绝或新的完整两端强杀恢复结果。源码修正不能覆盖
已记录的版本1失败，实际新验证由根单独保存。

当前批次没有新增产品页面、演示数据、诊断APK或秘密/认证/签名/网络功能。
真实金融原生再验、三个hardlink guards、全部IO崩溃切点/掉电/备份恢复、
反回滚/fencing、创建导入/逐笔签名、可信链与回执/Agent业务，以及完整协议
和具名专业批准均未完成。设备安全锁暂缓及Windows交付取消继续适用。
软件版本仍 `0.0.1`；未完成里程碑不打完成标签。
