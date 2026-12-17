# F8 Android 已签任务日志 RN 传输候选

版本 `0.1.0`，状态 `draft`，M0.04。此批复用不变的 Android Java/JNI/C
日志宿主和 `deliveryJournal.ts`，实现它们之间实际可编译的 RN 传输及两端
Android 包登记。不改变交易、资金授权、签名或最终性规则。

## 固定边界

- `native/wallet-delivery/android` 是一份共享 Android library；钱包与管理端
  都登记 `SuperfastTaskJournalPackage`。它直接编译旧 Java/CMake/JNI/C 来源，
  不复制 CRC、锁、CAS、金融 codec 或签名器。
- 原生模块名 `SuperfastTaskJournal`，常量 `protocolVersion=1` 只表示传输版本，
  不表示可信资金状态、设备认证或金融记录已经验证。只有异步 `load` 与
  `compareAndSwap`，没有路径、FD、目录权限修改、秘密、签名、发送交易、网络
  或 Agent 工具接口。模块自身仍是 opaque ASCII 本地存储能力。
- Context 的目录核对、宿主构造与所有 IO 放到有界 worker；主线程方法只做
  参数预算、拥有快照及有界排队。getConstants 不触发宿主/Context 文件 IO。
  单 worker 与最多16项待执行队列，系统文件 IO 无界或挂起不是队列可解决的
  问题，不能因此声称硬实时。平台仅 API24+ x86_64/arm64-v8a；其他 ABI/平台
  保持不可用，不回退到 JS 内存或不耐久文件。
- 原生参数为 lowercase/nonzero32hex ID、nullable safe expected revision、
  1..140000 printable ASCII。拒绝 NaN、无限值、分数、负值、负零及超预算。
  JS Bridge/VM 在进入方法前的类型错误与资源耗尽仍可能直接失败，不能视为
  成功或“未写入”。结果与 Promise 错误不携带路径、平台异常或载荷文本。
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

当前批次没有新增产品页面、演示数据、诊断APK或秘密/认证/签名/网络功能。
真实金融原生再验、三个hardlink guards、全部IO崩溃切点/掉电/备份恢复、
反回滚/fencing、创建导入/逐笔签名、可信链与回执/Agent业务，以及完整协议
和具名专业批准均未完成。设备安全锁暂缓及Windows交付取消继续适用。
软件版本仍 `0.0.1`；未完成里程碑不打完成标签。
