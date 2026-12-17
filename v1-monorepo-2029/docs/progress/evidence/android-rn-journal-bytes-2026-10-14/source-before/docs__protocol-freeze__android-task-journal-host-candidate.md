# F8 Android APP UID 的任务日志宿主候选

候选 `0.1.0`，2026-10-14，M0.04 未完成。新增 Java/JNI trusted host，原 C
task journal、文件格式、CRC、CAS、向量、测试与锁定依赖不改。它只保存非秘密
opaque ASCII task bytes，不冒称严格 DeliveryRecord、钱包保管、签名、可信链结果
或生产产品集成。

## 1. 最小 API 与完整结果

```java
package com.superfast.taskjournal;
public final class NativeTaskJournal {
  public NativeTaskJournal(android.content.Context context);
  public Result load(String journalIDHex);
  public Result compareAndSwap(String journalIDHex, Long expectedRevision, String payload);
  public static final class Result {
    public final boolean present;
    public final Long revision;
    public final String payload;
    public final boolean durable;
    public final String errorCode;
  }
}
```

Result 恰好五个 public final 数据字段，没有可改 buffer 或授权 token。成功
errorCode=null；失败只含固定 errorCode，record 字段全 false/null/null/false。
load 不存在为 false/null/null/false；存在为 true/安全 Long/完整自有 ASCII String/
false。CAS 创建 revision0，更新 expected+1，精确完整 payload，只有旧 C 完整
同步及宿主全部 FD close/输出关联成功才 true/revision/payload/true。读取不制造 ACK。

ID 必须恰好 32 lowercase hex，解码 16 bytes 非全零；不是 caller 文件名或路径。
Long null 只表示 expected absent，否则 0..9007199254740991。payload 恰好 ASCII
0x20..0x7e、1..140000；NUL、控制符、非 ASCII/surrogate、空和超限拒绝，String
长度等于字节数。ASCII 不识别秘密或金融 schema，调用方仍禁止输入助记词、
私钥/API key/permit/已批准恢复状态。严谨 DeliveryRecord/revision/身份检查复用
现有 shared adapter，产品接线是后续工作，本批不另写金融 JSON 校验器。

## 2. trusted Context 与固定目录

构造只使用 supplied Context 的 getApplicationContext()；null/底层异常或
device-protected context 均固定 CONTEXT。application 必须 credential-protected，
同时取 getDataDir() 与 getNoBackupFilesDir()，只 canonicalize 这两个 framework
给定路径以解释 Android 系统 user0 路径别名；canonical noBackup 必须恰好
canonical dataDir 的固定 `no_backup` child。不使用外部目录、caller path、caller
FD 或任意 filename。唯一 host child 固定 `superfast-task-journal-v1`。
构造推荐在 worker；所有 load/CAS 严格禁止 main Looper，
先 THREAD 拒绝再取得操作 mutex，避免 UI 等待正在执行的宿主 IO。

Java private JNI 只传从 Context 捕获的 canonical app-data 路径，JNI 通过绝对路径
的逐段 O_PATH|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC walk 中间目录（只需 search 权限），
最后 O_RDONLY|O_DIRECTORY|NOFOLLOW pin 自有 app-data FD。拒绝空/重复组件、dot/dotdot、
相对/NUL/超 4096/non-ASCII path，不在 JNI 再解释 symlink。app-data 与固定 noBackup
父目录必须当前 effective UID 所有、directory、group=调用 effective GID 且
非 others-write；不冒称 framework noBackup 是 0700（它可正常为 0771）。然后只对
固定 `superfast-task-journal-v1` 尝试 mkdirat0700；本次新建成功后记录 named inode、
NOFOLLOW 打开并核同一 dev/ino/own UID，再只对该 pinned 新 inode fchmod0700。
随后核 named/pinned identity 仍一致、exact0700。既有 child 坏权限/UID/type/link
直接拒绝，不 repair。宿主不改 app-data/noBackup 权限、不删除/修旧 child。
两个最终目录 FD 都 O_RDONLY|O_DIRECTORY|NOFOLLOW|CLOEXEC。多 compliant 宿主只
创建同一固定 child；同 UID 恶意在 mkdir 与首次 stat 之间替换仍属下述排除前提，
不能声称 mkdirat 原子返回新 inode FD。

在每次旧 C load/CAS 前同步已 pin 的 app-data 父 FD（no_backup 目录项）和 noBackup
父 FD（host child 目录项），即便 child 既有也同步。旧 C 只拿 exact0700 host child
FD，继续原 fstat/fstatfs/file/lock/dir 同步。只允许旧 ext2/3/4 magic family 或
F2FS，不能另选更宽松 FS。
app-data 安装及祖先目录的既有稳定性仍是平台前提，不能据局部 fsync 宣称全祖先
物理掉电保证。FD 只在同一次同步调用内拥有，所有路径每个 FD 尝试 close 一次，
不 retry close，不持有可公开移交的长期句柄。same UID/root 恶意改名或删除/
挂载、advisory lock 绕过与反回滚不由本宿主解决。

## 3. JNI 拥有与真实旧 C

库名 `superfast_task_journal_jni`，只 worker 懒加载，不注册 RN NativeModules/
JS tools 或新产品 API。JNI 调用前完整预算并复制 path/ID/payload，释放所有
GetStringChars pins 后才真实文件 IO；jni 不保存 JNIEnv/借用字符串或 array。
tj_record 用有界 malloc 并完整清零，唯一 IO 是旧 tj_load/tj_compare_and_swap 与
上述 trusted FD/parent sync，不复制 native journal/CRC/锁/CAS 算法。

JNI 使用旧 C 的固定 tj_code_name，不带 errno/path/provider/payload 文本。对旧 C
成功结果检查 present/durable/revision/payload 长度及 ASCII；CAS 的 revision/完整
payload 必须与本次给定一致。结果必须来自同一个旧 tj_record；没有金融 JSON
解析，也不从读取或外部 bool 构造成功 ACK。

固定 error Result 在 Java 类初始化时准备；JNI 尽量在 IO 前取得这些对象、method
信息、完整 owned buffer，并预构造 CAS 成功的 immutable String/Long/Result，
该 provisional 对象不暴露给调用方。只有旧 C 完整成功、关联检查及三个 FD close
均通过才返回它。load 的未知 revision/payload 输出构造在读取后，失败不给 partial。
失败完整清零 native record 后释放，所有 native owned buffers 结束即释放。

Java/VM 输出资源失败不能变成“没有写”。CAS 已尝试后若出现不完整/异常输出、
成功 C 结果关联不符或成功后 close 失败，返回 WRITE_UNKNOWN、零 record 并停止
该宿主。旧 CAS IO/MEMORY/INTERNAL 同样保守停用；之后 load/CAS 返回 STOPPED。
恢复必须新建宿主并 load 核对实际文件，不能盲重试、广播或恢复批准。已知输入/
CONFLICT/BUSY 等拒绝没有 fake receipt；本层不声称全栈 OOM/VM 崩溃保证，致命 VM
无法构造/返回对象的情况仍为未知，绝不能当成功或未写证据。

## 4. 失败顺序与平台预算

Java 顺序：THREAD → CONTEXT → STOPPED → JOURNAL_ID → EXPECTED（CAS） →
PAYLOAD_LENGTH → PAYLOAD_ASCII（CAS） → NATIVE_LIBRARY → JNI/旧 C 固定失败。
JNI 再独立预算/copy/校验 ID/expected/payload/path、分配 owned output，才 open/
policy/parent sync/旧 C；所有常规失败只有固定 code，输出不含底层异常 cause。
旧 code 原样，包括 DIRECTORY_POLICY/UNSUPPORTED_FS/FILE_POLICY/BUSY/IO/CONFLICT/
REVISION_EXHAUSTED/格式与 CRC 错误。新增 THREAD/CONTEXT/STOPPED/NATIVE_LIBRARY/
PAYLOAD_ASCII/WRITE_UNKNOWN；内部不可用固定 INTERNAL/MEMORY，不接外部 verified bool。

新 CMake 直接编译原 C source 和 JNI，PIC C99、-Wall -Wextra -Werror；Android API24，
只 x86_64/arm64-v8a。shared ELF link max/common page size 16384；这只建立 build
目标，实际 ELF、安装、运行与 app UID 观察由根另验，不安装依赖或修改旧 CMake。

## 5. 有界验收与未完成

独立作者新 probe 只 shell-DUMP-protected receiver 和有界 worker，使用当前 APP
Context/UID 的真实 noBackup，记录 actual directory mode/owner 与固定结果全字段。
公开合成数据覆盖 missing/create/update/stale/reopen、输入拒绝/边界140000及两实例
CAS；真实 child durable ACK→process kill→重开查询，load durable 必须 false。
shell UID 的旧 native tests 不冒充 APP UID，此批不重跑原 C/Delivery suites。
backup 排除配置可检查，不冒称实际 cloud backup/restore/物理掉电验收。

作者只写新宿主/规范、可格式化，不构建/运行/安装/操作模拟器或 PIN。根唯一
实际 build/ELF/APP UID 验证；设备不存在或授权阻断保持真实未运行并继续不依赖
设备的工作。RN/product/AI tool 接线、严格 shared DeliveryRecord port、secret
custody、逐笔签名、完整回执/资金、crypto schema、其他平台、IO 注入、每崩溃切点/
真实掉电、反回滚/专业审查/完整 F8 冻结均未完成。Windows 交付取消继续适用。
