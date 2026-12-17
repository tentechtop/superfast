# FIX013 四源修订：有界只读质量核对

MANAGER-NODE-018，2026-10-16。固定对象为 `native-custody-source-repair-2026-10-16/closure.json`，raw SHA256 `bc3e25a72962563efe8f05af8218cf2634cea77a77c8759ec41611786aebf4f9`，候选0.65.1。本批只读源码／前像、核对哈希及书面对照，没有新程序、测试、编译、绑定变换或运行验证。

结论：这一次源码修改与所声明的修订方向一致，未发现需要另报的明确新增源码问题。原Q2输入拒绝提示在所读输入分支已补齐；共享结果完成、WRITING/HANDLE与备份传输异常的修改只接受为源级对照。它们不构成Q1/Q3行为通过、F001关闭、产品重启fencing或整个钱包安全结论。

## 对象锁定与历史边界

锁定新5源（4代码＋1文档）与4原始preimage，共9条；另锁定9份007 `source-before` 中的最小历史依赖：C host/header、SecretBuffer、CustodyOwnerState、VaultPublicationResult、AndroidVaultKeys、AndroidVaultAead、VaultAeadOperation及profile文本。没有用它们当前可能变化的版本代替旧依赖。

已有2个JNI so、31个Java class、10个精确复用archive及22条原始编译／检查raw共65条逐项匹配。两个ABI复用的旧secp辅助archive亦单独关联，未因正常链接主库而省略。node62与016清单匹配，本批没有改节点源码或刷新旧35基线。

原006／007／015R1及013证据保持各自原版本；node016 CI-only0.65.2、007 observation_jni.c的017-P3修订均不在本审。原015平台中断只引用已有管理者记录，不重试、不制作变体、不研究或关闭F001。

## 输入拒绝：Q2源级反馈缺口已补齐

`ProtectedCustodyActivity.java` raw SHA256 `12fc6432f03005bf6deaf5328121e2cfa887df5ccb3d250b37325f5e1acbca76`：

- 203行普通键转到appendActive，223–226行消费append结果，false显示INPUT_TOO_LONG并返回。
- 207行非numeric空格同样走appendActive，numeric空格显示INVALID_CHARACTER。
- 214–219行U+插入先验证非空／数值范围／非surrogate，再消费passphrase.append；非法或容量拒绝均显示简短状态并返回，不清空原passphrase或当作接受。只有成功插入才清空U+草稿并切回。
- 135–136行两个固定状态对应“输入过长”和“字符无效”。剩余80行的index初值append('0')是新建空buffer的固定合法初值，不是未处理的人类输入拒绝分支。

旧SecretBuffer快照raw SHA256 `286f55ffa1a1b47980b2a9e2ad972a1700fde90fbd58d4cb112480a3412dccc9`，17–21行在写入之前核对code point和剩余UTF-16容量，拒绝返回false且不改现有秘密。char[1024]与UTF-8导出1024字节预算未改，原profile未放宽。U+容量反馈不能被解释为所有多字节输入都已满足后续UTF-8／恢复profile验证。Android真实触摸、焦点、文案显示及保留输入的操作验证未运行。

## shared gate：预约、IO与结果完成分别核对

`NativeVaultHost.java` raw SHA256 `b73c3cdf8fc732551f21d8d226d64ec41406769ec7a0421affb6485142ad1fe7`：

|阶段|新源码|接受的源级含义|
|---|---|---|
|注册|169–173行creationGate下检查closed/shared stop并加入attempt|本进程预约准入，不是对未来每个provider／IO物理时刻的承诺|
|提交预约|241–250行按publication → creationGate取锁，检查活动状态及shared stop，取得prepared|释放两锁后才在254行调用nativePublishDraft；注释已删除“IO未开始就不能开始”的旧承诺|
|完成结果|260–269行同样publication → creationGate；共同读取cancelled/closed/shared stop，映射ownerRevoked、finish、确定needsObservation并置shared stop|结果完成与新stop共用此gate；不再依赖逐个cancel先跑完|
|其他attempt清理|271行及175–179行在两锁外迭代cancel|可能等待自身attempt/provider清理，不把这种等待放在shared gate里|
|host关闭|289–292行只在gate内标closed，释放后逐个cancel|未发现creationGate → attempt.publication的反向嵌套；与完成路径的锁顺序相容|

锁内result.finish/requiresObservation只访问预分配的公共结果及其自身monitor，没有调用provider、native IO或其他attempt的cancel。旧VaultPublicationResult的ownerRevoked将DURABLE转DURABLE_REVOKED，保留UNKNOWN／CONFLICT等事实；NONE转取消。早于后续stop已经完成的结果不被反称为未写；VM/native异常仍映射为UNKNOWN/WRITE_UNKNOWN。

实际IO仍在预约之后，可以与stop竞争；requireActive也不意味着每条已注册worker指令都由shared gate包住。此次接受的是共享**结果完成**边界及其代码顺序，不能声称物理IO已原子停止、所有交错已验证或全局重启责任已持久化。没有设计或执行反例／替换类来证明该候选行为。

## WRITING/HANDLE、固定owner边界及迟到结果

`NativeCustodyOwner.java` raw SHA256 `6c3da16f3180b6ad1888a6847b253af8ba425a2087c442bf0e70791e108c3b18`：

- 43–52行先ownerAvailable，再检查nativeCode。仅HANDLE且当前WRITING时等待该worker的结果；不创建ID、不重置phase，不把HANDLE普遍放行。
- 57–63行在host构建／nativeBegin之前读取elapsedRealtime，检查溢出并固定start与start+120000。字段final，未在tick、认证或结果回调刷新；70–76行检查active、keyguard、时钟回退及到期。
- 输入／准备结果／备份／提交／provider结果／认证成功和结果交付均补上ownerAvailable。161–166行迟到结果走revokeOwner，仅呈现撤销后的公开磁盘事实；CustodyOwnerState的TERMINAL不可由move复活。
- 174–180行invalidate在WRITING保留OUTCOME_REVIEW_REQUIRED，撤销state/native/prompt/attempt并关闭host；Activity162–175行的pause/stop/HOME/非prompt焦点丢失/newIntent/back/save/destroy边界仍存在，未因本次特例删除。

旧C host的nh_draft_publish在结果整理后消费ID，nh_owner_check对不存在ID返回HANDLE；这与“等待自己的已消费结果”解释一致。原C worker的check／deadline、CLOCK失败及取消路径未改。JNI新增static_assert锁定HANDLE=4／EXPIRED=7／CLOCK=8。

Java elapsedRealtime界限和C CLOCK_MONOTONIC deadline是两个来源；新注释／候选文档明确区分，不能作为同源计时或两个时钟一致性的证明。源码有到期／回退／native CLOCK对应撤销分支，但真实Android时钟失败、挂起、锁屏／后台、prompt及迟到completion调度均未执行验证。HANDLE等待有独立owner界限，不代表已实测定时清理或硬实时擦除。

## present_words异常与清理

`custody_host_jni.c` raw SHA256 `79295389fe199cd158fe4361fb63b85aec78e5eba47bd03faf68a6fc3e86dede`，259–275行：

1. text分配／填充、class查找失败走done；callback pending exception先使valid=0。
2. 268行先调用既有collect_exception收集并清除pending exception，再在269行wipe_java受控副本。
3. 清理出现异常也使valid=0，并再次collect；最后返回同时要求valid、无记录错误、无pending exception。
4. collect_exception对识别出的OOM或其内部异常采用MEMORY；非OOM回调／清理异常即使没有MEMORY标签，valid仍为false。nativeShow只将已记录错误且NH_INPUT改为NH_MEMORY，保留C已经确定的取消／到期／clock等其他失败。

旧C with_owner_words在consumer失败且没有更具体check失败时给NH_INPUT；nh_owner_show_backup在失败时清理原会话。由此所读新路径不把回调或清理失败恢复成NH_OK。Java acceptBackup/Screen的异常与受控buffer清理只作源码对照，不声称所有VM异常都已复现、每个清理字节物理擦除或其他未改JNI路径也具备同样保证。

## 编译证据与未运行范围

原记录为API36/JDK21 --release17声明编译，以及API24 arm64-v8a和x86_64 JNI so链接；本批只核身份和日志。初始两ABI CMake参数的Windows反斜杠触发`Invalid character escape '\w'`，原exit1／stderr保留；参数改为正斜杠后编译exit0。Java只有既有deprecated API提示。这些是作者编译记录，不是运行或独立行为通过。

本批未运行：任何FIX013组件／消费者、新测试、旧006/007套件、绑定变换、原015程序、Android输入／生命周期／时钟／JNI/OOM／真实Keystore/认证、掉电、远程CI、具名专业／侧信道审查。产品writer入口、全局重启fencing、F001独立运行、完整冻结与资金前置保持未通过。没有共享文件变更请求或源码修改，没有版本／提交／标签。
