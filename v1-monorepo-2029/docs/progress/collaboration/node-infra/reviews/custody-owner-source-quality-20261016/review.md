# 006 源代码质量审阅（015R1）

MANAGER-NODE-015R1，2026-10-16。只执行文件读取、原始哈希关联和文字审阅；没有编译/运行测试、修改class或native绑定、访问设备/网络服务/真实资料，也没有更换环境或申请权限重试015受阻部分。平台中断依据管理者转交记录于 `platform-interruption.json`，本轮未取得原始拒绝工具载荷。

审阅对象仅 `NATIVE-CUSTODY-OWNER-20261016` / candidate0.64.0。closure raw SHA256：`8dfdabc0b0d2513bcb2775a39ac8d49e2d72d35b96953b313dd64904cf0b601c`。49份精确源（20新源/29复用）全部匹配并锁定，0排除；75份作者旧产物（16binary/29Java/6public/24fixture class）只核身份，没有执行。以下行号指本目录locked-source中的原仓库路径。

**结论：F001仍open，修后独立运行验证为not_run。** 源码已补准入检查，但还不能据此认定所有停止/发布顺序闭合。另发现一项直接可读出的输入错误反馈问题；两处顺序问题与异常清理备注留作需要验证的质量意见。没有声称新增运行缺陷已复现。

## F001：源码修补范围与剩余顺序

旧005 controller raw `ff606d14ebf40a43d9c0f7dfedceaa7643aa7665f3c117aa1d2cabd93ff7a222` 的历史needs_changes保留。006 `NativeVaultHost.java` raw `e70f8ad3a861881fb2195691130934a38a46b59fdcb949191b66347d15480c36` 新增了creationGate。

- **已读到的改善**：168–173行注册在gate下核对closed/creationStopped；245–251行complete准入在同一gate下复查停止；175–179行先设置共享停止标志，再在gate之外逐个取消其他attempt。锁不覆盖native provider/IO或其他attempt.cancel，源码避免把长IO放入共享短锁。
- **Q1，待核实的最终检查**：178行设置creationStopped与179行逐个cancel是两个阶段；255行nativePublish在准入锁释放后调用；260–264行结果完成只核对本attempt.cancelled和host.closed，没有核对creationStopped或共享停止代际。因此“已准入”“实际开始IO”“公开结果完成”不是同一检查点。当前源码本身不足以支持规范中对所有reserved/晚结果都已撤销的概括，不能仅靠注释把逐个取消视为同时完成。
- **简短建议**：明确共享停止的线性化语义；公开结果最终检查也使用同一共享停止状态/代际，其他attempt的cancel负责资源回收。已开始IO必须保留UNKNOWN/DURABLE_REVOKED等事实，不能转成虚假NONE；也不能通过持有gate覆盖长IO解决顺序问题。

作者 `PublicationStopTest.java:17–32` 确实声明UNKNOWN/DURABLE_REVOKED两类结果、停止后的ready B/新prepare，以及已进入fixture IO的B/stop/close组合。`Boundary.java:23–24` 的等待点已位于native发布替身内部，不能直接证明准入锁释放至native调用之间、共享stop设置至逐个cancel之间的其他顺序。原stdout的4组18检查作为**作者已有证据**保存引用；本批不执行、不复用为独立运行通过，也不编写新的顺序程序。独立F001关闭条件尚未满足。

## Q2：输入拒绝结果未反馈，属于直接源码问题

位置：`SecretBuffer.java:16–20` 与 `ProtectedCustodyActivity.java:198–212`。

SecretBuffer.append在无效scalar或char容量不足时返回false，原缓冲不变；Activity普通键198–202行和空格205行忽略返回值，只refresh。U+输入212行也没有失败提示分支。用户输入不被接收时，界面没有解释该字符未写入，尤其掩码口令无法直接观察内容。这与本候选规范“预算/编码拒绝而非静默截断”的要求不一致。UTF-8编码阶段的字节预算检查仍存在，但不能替代键入时被忽略的拒绝反馈。

建议由钱包作者统一消费append返回值：显示简短的“输入过长/字符无效”状态，且不要把未接收的输入当成完整提交；不扩大已确认1024-byte恢复profile预算。本批只是源码判定，没有实际Android键盘/触摸或新测试结果。

## Q3：完成消费与轮询终止的区分仍需核实

位置：`NativeCustodyOwner.java:38–43、133–143、151–157`；`custody_host.c:362–365、389–393`。

tick在所有非TERMINAL阶段调用nativeCheck，非零一律走invalidate("EXPIRED")；C发布结束会先消费会话，Java公开结果稍后由main.post交付。代码没有在WRITING轮询中区分“原生id已由本次完成消费”和“到期/取消”。这是一处可能造成过度撤销或错误状态文案的顺序疑点，**本批没有执行验证，不报告为已复现故障**。

建议明确WRITING的完成归属与轮询含义，区分已消费句柄和真正deadline/owner撤销；保留本次worker返回的真实磁盘事实。不能简单删除所有期限或锁屏检查，也不能让迟到结果恢复旧owner。

## 有界代码检查记录

| 范围 | 位置 | 源码所示与未验边界 |
| --- | --- | --- |
| epoch/阶段 | CustodyOwnerState.java:9–21；NativeCustodyOwner.java:45–75、103–117 | state固定单一epoch/import目的，move/accepts核对阶段和epoch，TERMINAL不能恢复；迟到prepare/provider结果先核对状态。single-thread worker的不可抢占KDF/IO限制保留。没有把这些源码判断当后台/挂起运行证明。 |
| C owner门控 | custody_host.c:368–425、435–480；.h:79–95 | purpose=1/2、owner_phase分别约束create/import、backup/challenge/review/armed；bind/publish还检查armed。跨阶段没有更新deadline。create沿用原随机材料，import沿用原解析/派生/编码；无新增签名或链上权限。 |
| 备份显示/挑战 | custody_host.c:427–466；recovery_full.c:167–178；JNI:258–273 | 只通过固定同步消费者展示原draft格式化的词，挑战对应本draft的1/12/24位置；原临时文本/material/挑战缓冲有清理路径。该机制是可信应用代码门控，不能证明人实际保存备份。没有把同进程恶意代码隔离当承诺。 |
| JNI异常清理备注 | custody_host_jni.c:44–62、259–263 | present_words在CallBooleanMethod之后直接wipe_java，而已有seal路径会先collect_exception。建议作者统一异常收集/清理顺序并明确保留原错误；目前回调异常下Java副本清理效果未在本批验证，不写作已通过。C外层错误会走自身清理，与Java/VM内部副本清理不是同一结论。 |
| import原材料 | recovery_full.c:180–206、249–251；custody_host.c:402–425；JNI:251–256 | 复用原import解析、严格UTF-8和NFKD前后限制；material保留原passphrase字节，精确非hardened index在两层检查；payload编码无trim/跳index/换scheme。底层数学/Unicode原suite未重跑。 |
| 输入buffer | SecretBuffer.java:12–54 | 固定char数组、scalar检查、backspace及清零；utf8/replace严格codec、临时可控backing arrays清理，无secret String getter。Q2仍需处理UI忽略拒绝的问题。VM/codec内部副本未宣称全可擦。 |
| Activity保护与生命周期 | ProtectedCustodyActivity.java:40–68、150–175、181–188、218–275 | FLAG_SECURE、遮盖触摸拒绝、无IME编辑连接、保存/assist/autofill/contentcapture限制在源码中；pause/stop/HOME/锁屏/新Intent/destroy撤销。只对已进入AUTH阶段放宽预期focus loss，仍不放宽pause/stop。实际截图/触摸/credential回退/无障碍/布局未运行；配置存在不等于平台效果通过。 |
| 真实公开身份与结果 | ProtectedCustodyActivity.java:95–105、119–148；VaultPublicationResult.java:23–45 | UI渲染native public plan中的完整路径/index/profile/address后才提供本次操作；备份、认证、本地ACK和链激活区分。late delivery保留磁盘事实、revokeOwner抑制identity；Q1/Q3的时序含义仍需进一步核实。 |
| 产品入口 | android/src/main/AndroidManifest.xml:4–8；candidate文档:3、13–15 | 模块Activity声明unexported，作者说明尚未合入产品/RN且真实正向流程未验。本批未执行manifest merger或安装包，不把本地XML当合入产品的证明。 |

## 作者证据核对与本次验证状态

closure声称18组native/226断言、26公开JDK检查、4组18个controller检查、双ABI/Java编译等。本批读取测试源码、作者已有stdout与closure覆盖说明；只确认文件身份及其声明范围，没有重跑或转换成独立修后验证。

`OwnerPublicTest.java:8–23` 检查buffer/scalar、索引、epoch/terminal与late-result值对象；没有覆盖Activity键处理忽略append返回值，也没有运行完整Android owner轮询/回调。`owner_test.c` 覆盖C阶段门控、backup拒绝/取消、import原材料及publish组合，不等于人类备份/真实认证证明。

本次：新测试程序0、编译0、测试执行0、动态绑定修改0、设备/网络服务/资料访问0；015执行验证继续 **not_run**。平台限制被遵守，没有寻找其他环境/工具重试。全球交接辅助命令也未在本次仅文件审阅范围内执行；只读记录现有current/NEXT_TASK/角色约定，不sync或修改全局文件。

节点61份与旧35 protected的34原样+1既有授权shared delta开末核对，旧基线不刷新；钱包/原测试/rootCI/global/manifest只读。F001保持open；006源码质量意见交管理者安排作者处理，007不在范围。

不是具名专业/侧信道/真实Android/AppUID/备份人类行为/资金/完整冻结验收，不发布里程碑或版本标签。
