# 005 C timer 失败定向事实

MANAGER-NODE-014，2026-10-16。仅补005此前未运行的timer失败路径，**四项事实通过，未发现新实现缺陷**。F001仍open，本批没有修复证据，不评定006，也不关闭005控制器needs_changes。

版本入口为publication005 closure，raw `281c957d7562403004621cc9187a254325c2a7a412318fd24dad07245a0b6b7a`。从013的locked-source再次校验并复制37份精确源；host C raw `592c4087b21ed543d36679c368da82c4f0e9d5f0ce431f89e4f0aadd87417a17`，header raw `a2c81df41d54482292d799c57184e7b1bd25a666ff9e92e1a6bc6dfed8c7e335`。不使用钱包当前WIP。

## 实际实现与覆盖选择

host/custody_host.c:81–91以pthread_once建立process-owned reaper；276–281检查ready/broken，初始化失败必须撤销本次secret-free id。55–79循环等待并处理非ETIMEDOUT错误：idle直接erase，running只revoke，broken后后续draft拒绝。323–361的worker在同步provider返回后检查停止原因、清理自有payload并决定是否进入store。

旧23组公开消费者已有普通取消、自然到期、AEAD/持久化及IO边界组合，未定向触发这些pthread失败。本批仅四个新进程，每个拥有全新的pthread_once状态，不重跑旧23C/14JDK/compat、v1、恢复/Unicode、AEAD/store、Linux race或F001的A/B反例。

| 新进程事实 | 注入和断言 | 实际结果 |
| --- | --- | --- |
| create-init-error | host的第一次reaper pthread_create返回EAGAIN，保留真实detached attr。显式nh_begin后prepare_existing返回NH_CLOCK、整个info清零、本次id失效、没有owned payload分配；下一次prepare仍拒绝，once没有重试初始化。 | exit0 |
| condition-init-error | 识别设置CLOCK_MONOTONIC的host cond初始化，返回ENOMEM。无pthread_create；同样NH_CLOCK/零输出/id失效/无payload；后续prepare拒绝且初始化次数仍1。 | exit0 |
| idle-wait-error | 先准备一个真实owned native draft，主线程在关联的真实registry mutex下置注入谓词并signal。真实wait返回且重新持锁后，wrapper把返回值改成EINVAL。无需再次调用secret API，观察reaper退出、该payload完整清零后释放；原id失效，后续draft拒绝。 | exit0 |
| worker-wait-error | worker在受控公开seal回调中阻塞，持有仍存活的本次payload。对reaper实施同样wait错误；等待reaper实际退出后确认payload既未清理也未free。释放callback后才执行公开AEAD，worker返回NH_CLOCK/NONE/全部零输出，payload随后清零/free；实际固定record路径ENOENT，后续draft拒绝。 | exit0 |

worker故障刻意发生在seal等待、vs_create开始之前；因此这一条“不发布”只针对该窗口，不推定在已启动IO之后也能阻止落盘。此批未制造/验证进行中的存储IO故障，不能将其UNKNOWN/DURABLE_REVOKED事实替换为NONE。

## 链接、平台与边界合法性

只编译新的 `timer_faults.c`，不复制/重编C custody或recovery实现。链接005正常 `libcustody_host.a`、正常storage/recovery/primitives、producer原链接的secp256k1库，以及已存在的公开已知key GCM fixture库。前5项closure已列归档的原字节都匹配；辅助secp归档未被005 closure单独列入，明确标为producer build.ninja相同路径的辅助关联，其原始hash及固定源码commit `6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d`单独保存，不冒充closure自带hash。六个归档开末不变。

复用NDK27.1.12297006，target x86_64-none-linux-android24，C11、static Bionic、16384最大page。正常host归档符号核对不含nh_test/nr_test/nrf_test或公开AEAD seam；没有链接nh_test_host。新增故障/观测只在本consumer的linker --wrap中，正常生产archive保持原hash。完整链接参数、工具版本、ELF header与segment、producer link/CMake来源、NDK身份、归档摘要见baseline/producer-link-association/execution/commands。

最终ELF raw SHA256 `52a5310fa3ea4aeb77febe2f8235c32af41b375bffe00617c9057326d5350caa`，4122712字节。实际在WSL Ubuntu-22.04的Linux内核执行，现场 `/tmp/superfast-custody-timer-20261016-3r8Ooa`；不是Android用户态、真实手机/AppUID或Keystore认证。本批没有下载/安装工具，没有Windows产品构建、设备/ADB或真实钱包访问。

注入不把condition API伪造成错误的锁状态：调用真正pthread_cond_wait/timedwait，使用其关联的真实mutex发signal，待真实wait重新持锁后才替换返回码；host仍按原契约持锁处理failure。reaper trampoline只记录原函数确已返回，不改变running/registry/取消字段。callback同步gate也使用真实pthread，且wrapper仅针对捕获的host condition。

calloc只标记本次sizeof(vr_payload)的独立owned分配；vr_clear/free观测均由仍拥有存活缓冲的线程检查，free前核对全零，不保留/读取已释放内存。主线程只读atomic事件计数。若worker缓冲被过早释放，consumer先失败退出，绝不继续解引用制造UAF。没有外部篡改C对象、重叠缓冲或不稳定callback；公开测试key/nonce来自已有fixture，恢复材料只在native临时生成并按路径清理，未输出entropy/mnemonic/seed/scalar或任何凭据。

## 失败记录与证据边界

第一次consumer加了不必要的全局syscall计数包装，Bionic内部也使用syscall，导致第一条进入计时器前触发测试guard。该guard在读取可变参数前失败退出，未制造错误参数读取。原source/runner、失败命令、stderr及初次ELF现场均保留；移除此旁支计数，没有改变生产代码或目标timer注入。后续四项全部exit0，共13条最终命令exit0。动态结论是“未分配owned payload”，初始化拒绝早于取熵的控制流见源码，不再声称动态统计了全部getrandom调用。

原失败在目录根，最终原命令与raw在 `runs/attempt02/`；`execution.json`指向最终四项输出，不能用初次失败raw冒充最终通过。最终只新增四项合同事实，没有为清零次数凑业务用例。

清零仅证明受控native buffer在观测点为零，不证明寄存器、全部库副本、OS/物理存储擦除或侧信道安全。注入errno不是物理硬件/内核故障。**not_run**：其他attr/clock设置或线程属性失败、nr_monotonic_ms真实失败、所有错误码/调度穷举、C data-race检测、已开始IO中的timer故障、Android/AppUID/认证、iOS、远程CI、具名专业及侧信道审查。同步provider/KDF/IO仍不可强制中断；本测试只表明它返回之后正确拒绝并清理。

收尾核对节点61源、旧35保护的34不变+1既有授权shared delta、37锁定源与六归档不变；不刷新旧保护摘要。两个公开临时现场保留，相关consumer/reaper/worker进程均已退出，无后台进程。rootCI/global/manifest/版本和钱包源不写。

本批无新修复请求。管理者可把这四项有限动态事实关联005，不能据此关闭F001或把结果套到006、专业/完整冻结/资金/里程碑。
