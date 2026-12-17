# F8 原生已签任务日志候选

版本 `0.1.0`，状态 `draft`，M0.04。承接 [提交与恢复执行器](transaction-delivery-candidate.md) 的 journal 义务；本批实现原生私有目录中的原子 compare-and-swap 与重开，不实现钱包秘密保管、签名、RPC 或最终性。

## 接口、权限与数据

`native/wallet-task-journal/` 提供 Android API24+ POSIX C 内部库。可信宿主传入已打开的私有目录 FD；每次检查目录是调用 UID 所有、权限 0700。产品须从自己 noBackupFilesDir 打开目录，本批没有 JNI/RN/产品接线。测试使用 shell UID 自有 0700 公共试验目录，不据此声称真实 APP UID 私有目录验收。

本候选只接受 `fstatfs` 观察为 EXT2/3/4 共享 magic `0xef53` 的本地文件系统族或 F2FS `0xf2f52010`，其余返回 UNSUPPORTED_FS；共享 magic 不能单独区分 EXT4。不在 tmpfs/网络文件系统上把同步返回当作本地持久盘完成；具体平台的同步/存储设备承诺及真实掉电仍另验。Linux `flock` 是 advisory open-file-description 锁；相同UID忽略锁的外部写者不受它保护。文件fsync不能代替目录项同步。依据见 [Linux flock](https://man7.org/linux/man-pages/man2/flock.2.html)、[Linux fsync](https://man7.org/linux/man-pages/man2/fsync.2.html)和[Android noBackupFilesDir](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir())；这些文档不是本产品实际平台验收。

一个 16 字节非零 journalID 对应固定 `task-<32hex>.sft`、`.lock`、`.pending`。不接收任意文件名或路径。记录为非秘密 opaque payload（1..140000 字节），只允许已签交易、公开 proof 和任务元数据；禁止恢复秘密、API 密钥、permit 或 `approved` 恢复授权。库不解析金融 JSON；后续可信桥须严格验证 DeliveryRecord 并绑定其中 revision。文件明文但限制 UID/0600 且产品须排除系统备份；不宣称应用级加密、root/同 UID 恶意代码隔离或反回滚。

固定本地文件格式为：magic `SFTASK01` 8 字节；u16LE version=1；u16LE reserved=0；journalID16；u64LE revision（0..9007199254740991）；u32LE payloadLength；u32LE IEEE CRC32（前40字节＋完整payload）；然后完整payload，总44+payloadLength。CRC仅检测意外损坏，不证明真实性、新鲜性或资金权限。这不是 P2P/RPC 协议，不改变已有交易字节。

## 原子与失败边界

- load 与 CAS 通过同一固定 lockfile 的 `flock(LOCK_EX|LOCK_NB)` 串行，忙返回 BUSY，不无界阻塞。lockfile不删除。所有普通文件检查 NOFOLLOW、regular、当前 UID、0600、nlink=1；坏链接/权限/类型明确拒绝。
- CAS 先完整读取并验证当前记录，再比较 expectedPresent/revision。创建只接受不存在并生成 revision0；已有记录成功更新为旧revision+1，最大安全整数拒绝。冲突不写入。
- payload在进入IO前有界复制。固定pending文件写完整header/payload，文件fsync、关闭、renameat到最终名，再目录fsync，全部成功才返回OK。目录同步包含首次lockfile创建；遇到IO不明确不能发放耐久ACK。
- 崩溃遗留pending不作为正式记录。持有同锁的下一次CAS只清理同ID、own UID、0600、单链接普通pending，然后重新准备；不删除未知文件。load只读取正式文件。进程/磁盘故障后的结果可为旧或新完整记录，调用方收到失败必须重开查询，不盲目继续发送。
- 任一正常失败将完整输出清零，错误只有固定枚举，不输出path/payload/平台错误文本。C调用方必须提供有效、稳定、非重叠缓冲；不保证恶意指针、同UID外部改名/删除lockfile、root篡改或掉电后的反回滚。

## 本批验收与留项

另一作者提供公开固定文件字节/CRC事实与独立消费者。Android x86_64 原生实际测试创建、重开、完整payload/CRC、CAS冲突、损坏/尾字节/权限/链接拒绝、两进程同revision竞争、durable ACK后SIGKILL重开及pending遗留。ARM64构建与未执行分开记；不重跑旧签名/codec/Go store/67交付测试，不安装新诊断APP，不改变用户安全锁、AI配置或钱包前台。

IO故障注入、rename前后每个崩溃切点、实际掉电/Android APP UID/noBackup排除、桥的JSON/revision严格绑定、手机平台全矩阵、iOS、加密/隐私审查、production资金/可信回执与完整冻结/专业批准仍未完成。本地primitive通过不等于 production journal 集成通过。软件仍0.0.1，Windows交付继续取消。
