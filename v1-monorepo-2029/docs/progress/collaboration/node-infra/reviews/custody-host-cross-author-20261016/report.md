# Host v1 跨作者工程复核

日期：2026-10-16。委派：MANAGER-NODE-011。审阅者：节点基础设施对话；不是本宿主的实现作者。本次为有界 AI 工程复核，不是具名专业、安全认证、侧信道或资金批准。

## 结论与版本

对下述精确 v1 字节，未发现新增、可复现的可操作缺陷。`findings=[]` 表示本次源码审域内没有成立的缺陷，不能解释为没有未知风险、通过 Android 实测或可开放创建/导入及资金入口。没有需要修复的生产代码变更，没有补充运行探针，没有重跑旧分项。钱包正在实现的 MANAGER-WALLET-005 不在结论内。

唯一版本入口是 `docs/progress/evidence/native-custody-host-2026-10-16/closure.json`，raw SHA256：

`336913b311144b053a81a50988b38a0698ae926346a49d05e8bcf8b1f569845c`

closure 批次 `NATIVE-CUSTODY-HOST-20261016`，候选登记 0.62.0；宿主 CMake 0.1.0、两项 AEAD Java 修订 0.2.0，软件仍是 0.0.1。所有哈希均按原字节计算，不转换换行、不追认新字节。

`source-lock.json` 记录 15 新源、15 复用源：30/30 精确锁定、0 排除。新源优先使用 publication 的 `preimages.json` 中匹配 closure 的旧字节，复用 AndroidVaultKeys 也使用该旧快照；其余复用源当前字节匹配后复制。开审时 4 个当前文件已经漂移：custody_host.c/.h、NativeVaultHost.java、AndroidVaultKeys.java，均没有混入本审。每份副本在 `locked-source/` 保持原仓库路径，下面行号指这些副本；行号不是钱包新版行号。

closure 的 12 个二进制、15 个 Android Java class、5 个公开 JDK class 共 32 个文件开审时均匹配。这只是旧证据产物身份核对，不是本次重新构建、执行或证明编译链可重现。底层恢复数学与 Unicode 范围继续引用 `../native-recovery-cross-author-20261016/report.md`，不重复审核算法、生成新 oracle 或运行旧套件。

## 逐项源码推理

| 审域 | 精确位置（相对于 locked-source） | 实际判断与证据边界 |
| --- | --- | --- |
| 原生句柄所有权 | native/wallet-custody/host/custody_host.c:10–96；.h:23–43 | 静态 registry_lock 保护链表、pending、running、next_id 与释放。ID 单增，到 INT64_MAX 拒绝；8 个上限是本地待办资源限制。acquire 在锁内把 running 置位后才交 worker；重复执行返回 BUSY，不接管会话。cancel 只释放未运行会话；运行时仅写 atomic cancelled，worker 持续拥有指针。finish 在同一锁下复查取消/时钟、复制公共输出、从 registry 移除并清零释放，因此 cancel 在线性化之前生效就不发布，之后取消只会发现已消费句柄。没有调用方裸指针句柄或跨线程提前 free。 |
| 失败及取消清理 | custody_host.c:120–158、160–204 | verify 的非空公共输出在 acquire 之前全清零，后续统一清理 plaintext、blind、record、owned、expected，然后 finish；identity 最后清零。generate 初始化两个输出并在全部出口清理 material/payload/blind/metadata/parsed；cipher 临时先经 finish 选择性复制再清零。BUSY/HANDLE/输入拒绝不会发布。空输出指针属于无可清理输出的输入错误；C 稳定、存活且不重叠缓冲合同未放宽。provider 必须遵守容量；不把破坏内存的恶意回调当可隔离输入。 |
| 取熵与期限 | custody_host.c:22–27、34–60、98–113、178–186；recovery/recovery_provider.c:12–27 | native begin/loop/recovery/finish 使用 nr_monotonic_ms 的 CLOCK_MONOTONIC 毫秒。固定期限做加法溢出检查，now>=deadline 拒绝。每次 syscall 前及填满后检查；EINTR 重试，合法短读推进 offset；0、超长返回、ENOSYS、EAGAIN、其他错误不切换弱源，整个潜在输出清零。随机熵、blind、wallet ID 均为内部缓冲，无调用方 RNG/seed 替代入口；wallet ID 全零另外拒绝。耗时同步 KDF/provider 不强制中断，返回后重新检查并擦除，这是明示边界。 |
| 容器/提供方长度 | custody_host.c:134–145、193–198；tests/native/vault-envelope/vault.c:103–160 | verify 先界定 blob 容量再复制，vault_decode 先限制总长，再限制 u32 密文长至 4112，再做加法/复制，拒绝截断及尾随数据。AAD 和 ciphertext 是 record 自有数组。unseal 的真实结果长度必须在 1..VR_MAX_PAYLOAD 才交恢复。generate 的 provider 所报 cipher.length 先由 decode 的总长上限拒绝，未按其任意长度复制。callback 自己的越界写不受这层保护；它是受信任原生适配器合同。 |
| 认证后身份 | custody_host.c:115–118、136–150；payload/recovery_payload.c:32–75；recovery/recovery_full.c:252–259 | wallet ID 在 AEAD 之前仅作选择/格式约束；只有 unseal 成功后才 decode SFRECOV1 并派生。payload 的固定 profile、精确 index 与 metadata 一致只是结构前置；host 最终再比较派生 profile/index/65 字节公钥/20 字节地址。不能用可解析明文或仅地址相同冒充认证和完整身份相同。生成前置通过同一身份比较核验返回容器，但真实 seal 责任仍在受信任提供方。 |
| Java 精确快照认证 | android/src/main/java/com/superfast/walletcustody/VaultAeadOperation.java:37–80、82–124；AndroidVaultAead.java:38–42；AndroidVaultKeys.java:124–159、266–299 | VaultAeadOperation 自有 AAD/input 副本；准备阶段校验算法、12 字节 IV、AAD 内的长度和 nonce。completeBound 在同步锁内先比较原生期望的完整 AAD/ciphertext，任何不等即消费并清理；complete 必须是同一个 Cipher，随后 updateAAD/doFinal，检查期限和准确输出长度，finally 清理；异常后的临时明文也清零。Android 适配器要求真实 AuthenticationResult 携带原 CryptoObject，而非 bool，再取得同 Cipher。旧通用 complete 方法仍受 Cipher/Keystore 约束，当前 JNI 仅调用 completeBound。 |
| JNI 明文边界 | android/jni/custody_host_jni.c:13–45、104–153 | nativeVerify 固定复制 wallet/blob；unseal_java 校验最终 AndroidVaultAead 类型，按真实签名传递 AuthenticationResult 及 native record 的 AAD/ciphertext。返回私有 Java 明文受 capacity 限制，复制到 native 后 wipe_java 全数组；正常/返回过长/异常路径都有擦除调用和 local ref 释放。已有 Java 异常先清掉以便清理，OOM 映射 MEMORY，其他解密/绑定错误归入 AUTH；未发布任何明文。native 最后只打包 121 字节公共身份。JNI 清理没有被实机执行；VM/provider 内部副本、致命 VM 故障不被证明可擦除。 |
| Java owner 生命周期 | NativeVaultHost.java:46–79、82–129 | prepareOpen worker-only，只打开已有系统 key；注册 attempt 后二次检查 host.closed，覆盖 close 与注册竞争。attempted CAS 决定唯一 complete 或 idle cancel 的清理者，运行 worker 的数组不会被 cancel 提前填零。cancel 先标记、nativeCancel 快速撤销，再尝试清理；结果发布还受 publication 锁及 cancelled/closed 检查。complete finally 取消 native handle 并清理。host.close 的关闭位阻止继续准备/发布，并遍历撤销当前 attempt。若 complete 的终检在线性化先于 close，公共结果可已发布，不是取消后复活。未连接 AppState/失焦/原生 UI 定时关闭，明示仍需 owner 接线。 |
| Context 与系统 key | NativeVaultHost.java:31–43、53–56；AndroidVaultKeys.java:250–257、302–348、376–400 | 只接框架受信任的 credential-protected application Context，验证 UID 等于本进程，canonical no_backup 必须是 canonical dataDir 的固定子目录。没有来自 RN/用户的路径参数。open/prepare 均检查 API>=30、真实设备安全锁与已有 key 属性；KeyInfo 校验 alias、AES256、生成来源、用途/GCM/无填充、不可导出、逐次认证和 AUTH_TYPES，未降低锁定要求。实现观察安全硬件事实，但没有声称全部设备必须是 StrongBox 或硬件侧信道安全。任意同进程恶意 Context/反射/原生代码隔离不在合同。 |
| 路径与 FD | host/custody_directory.c:19–77；.h:4–8；custody_host_jni.c:47–80 | 复制绝对 ASCII 路径并拒绝空/./.. 组件；逐层 openat NOFOLLOW/DIRECTORY/CLOEXEC 走目录。data/no_backup 验证 UID/GID 和非 other-write；它们并非被声称强制 0700。固定 child 新建 0700，仅新建 inode 可 fchmod，现有错误权限不修复；检查前后 inode、owner/group、exact0700、命名入口与 pin 一致。所有出口把已经 pin 的 FD 留给 caller mandatory cleanup；JNI 总会 vs_close/nd_close，目录 close 错误阻止返回成功。fsync parent 对新入口耐久有帮助，但路径整体反回滚/同 UID 恶意替换没有被承诺。 |
| 复用存储组合 | store/vault_store.c:19–87；native/wallet-task-journal/task_journal.c:47–149、359–385 | vs_open DUPFD_CLOEXEC，拥有独立 FD；读取期间锁住 store，journal 仍核验目录、ext/f2fs 文件系统、0600/单链接/owner、NOFOLLOW/命名与打开 inode、完整记录与 CRC。tj_load 的复开结果 durable=0，vs_load 不伪造新发布 ACK。nativeLoad 返回的仅为待认证密文；store 解析不授予身份或资金权限。此 v1 JNI 不调用 vs_create；不评定后续异步发布/备份 UI 成功语义。 |
| 构建/测试隔离 | host/CMakeLists.txt:5–19、20–42 | normal custody_host/JNI 不链接 public_gcm；NH_PUBLIC_TEST 只给独立 nh_test_host。公开软件 AES 已知 key 不是产品提供方。原 closure 的正常库无 seam 检查被引用，不以本次 source/hash 核对冒充重新 nm 或双 ABI 构建。JNI library 尚未产品注册。 |

## 原始证据及未运行项

本次实际执行的是源码及原始哈希核对、受保护依赖关联核对、节点 61 份的开末一致性检查及交接命令。`validation.json` 给出命令/退出码和 raw 文件。旧 closure 记录的 30 C 组、9 JDK 组、205/16 断言、双 ABI 编译继续保持原日期/原运行范围；它们不是本次新测试数。旧 72 恢复身份、完整 Unicode/恢复、AEAD/store 和 runtime 套件均未重跑。

没有发现值得新增探针的具体缺证据风险；普通分支、已覆盖的重复/取消/容量或旧源码行为不重复写镜像测试。本审的新增运行探针数、业务测试数、构建数均为 0。所有判断是源码推理加既有同版证据身份关联，不提升为动态平台证明。

以下均为 **not_run**：Android Context/JNI/AppUID 实际执行；真实 Keystore 逐次认证及原 CryptoObject 回调；设备睡眠/后台、取消与 provider 操作实测；Android 内核取熵与熵故障；iOS；远程 CI；专业/具名外部审查与侧信道。原 closure 的 WSL/Bionic 公开运行也不是 Android 用户态认证证明。

v1 明示 **not_implemented**：跨异步认证创建草稿、创建 seal JNI、备份确认与密文发布 UI、受保护创建/导入与 owner AppState 接线、逐笔签名与资金授权。不把这些缺项列成 v1 已实现后失败，也不从当前 WIP 借用后续实现。

补充 primary 核对：Android 官方 Context 文档只证明 noBackup 框架语义，固定子目录另由本代码验证；SystemClock 文档确认 elapsedRealtime 包括睡眠，Java 的 120s 与 native 的 CLOCK_MONOTONIC 各自检查，不能宣称两个 clock 是同一个源。AOSP Android16 r1 BiometricPrompt 的 authenticateInternal 保存输入 crypto，成功回调以该成员构建 AuthenticationResult；getCryptoObject 返回关联对象。这支持本源码的对象绑定设计，不是对实体手机框架版本或回调的实测。原生恢复与宿主确实共用 nr_monotonic_ms。引用与检索限制保存在 `primary/sources.json`。

初次 `handoff:check` 因全局生成视图过期失败；这是钱包全局状态的并发观察，不改 MILESTONES/current 或执行 sync 来掩盖。原始失败保留。本次读源码未使用设备、ADB、凭据或真实钱包材料。用户最新 API 语音确认按既有明确转交授权同步给钱包对话；与本审源码/结论独立。

## 下一步与边界

管理者/钱包集成者可以关联这份 v1 的独立工程复核；005 需要其独立版本证据与审阅，不能套用本结论。本次无具体修复请求，无全局接口变更请求。节点 runtime 61 份开末哈希不变；旧 35 份 protected 基线不刷新，之前授权的 shared helper 变化仍单独关联（34 不变，1 项 journal.go 授权变化及旧快照）。全局登记、版本、提交/tag 仍由集成者处理，不宣称里程碑、完整冻结、安全或资金前置通过。

Primary：

- [Android Context](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir())
- [Android SystemClock](https://developer.android.com/reference/android/os/SystemClock#elapsedRealtime())
- [AuthenticationResult](https://developer.android.com/reference/android/hardware/biometrics/BiometricPrompt.AuthenticationResult#getCryptoObject())
- [AOSP Android16 r1 BiometricPrompt](https://raw.githubusercontent.com/aosp-mirror/platform_frameworks_base/refs/tags/android-16.0.0_r1/core/java/android/hardware/biometrics/BiometricPrompt.java)
