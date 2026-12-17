# Android 原生任务日志前置：2026-10-13 实现，2026-10-14 接续收尾

批次 `F8-NATIVE-TASK-JOURNAL-20261013`，归属 M0.04。新增真实 C 文件日志候选，供已签任务步骤在提交前保存原字节并在重开后查询；尚未接入钱包产品。全套原生验收失败，硬链接拒绝路径仍未运行，不标记里程碑完成。

## 实现及约束

`native/wallet-task-journal/` 提供 `tj_load`、`tj_compare_and_swap`：固定非零 16 字节任务 ID、固定文件名、140000 字节上限、自有输出和安全整数修订。每次操作打开独立锁描述符，以非阻塞排他 flock 串行化；严格检查目录 UID/0700、文件 UID/0600/regular/nlink=1、无符号链接及 inode 一致性。CAS 将完整记录写入 pending，依次同步文件、重命名、同步目录，只有收尾全部成功才返回 durable；失败输出清零，IO 未知结果要求重开查询。

本地 SFTASK01 记录包含版本、ID、修订、长度、CRC32 与完整 payload。CRC 只检测意外损坏，不提供认证、反回滚、新鲜性或资金权限。payload 仍是调用者给定的公开非秘密字节；严格 DeliveryRecord 校验及原生修订绑定须由后续桥接实现。不得写入助记词、私钥、API 密钥或用户确认许可。

文件系统允许 0xef53 家族和 F2FS；安装的 NDK `linux/magic.h` 表明 EXT2/3/4 共用 0xef53，实际观测不能单独证明 ext4。规范及 README 已作澄清，旧文档快照保存。锁和同步语义参考 [flock](https://man7.org/linux/man-pages/man2/flock.2.html)、[fsync](https://man7.org/linux/man-pages/man2/fsync.2.html)。未来宿主须从自身 [noBackupFilesDir](https://developer.android.com/reference/android/content/Context#getNoBackupFilesDir()) 打开目录；本批没有实际 APP UID/noBackup 验证。

## 实际结果

全部原始命令、stdout/stderr、源码、生成头、构建缓存及 ELF 关联位于同名证据目录。

| 分项 | 实际结果 | 覆盖边界 |
| --- | --- | --- |
| 独立 Python 资料 | 一次生成并自核对，exit 0；16 全文件事实、5 字面锚点 | 4 正例、12 拒绝；公开合成字节，不运行候选 C |
| Android 双 ABI | x86_64 与 arm64-v8a 编译成功，ELF LOAD 对齐 16KB | ARM64 未运行；既有 Windows 主机交叉工具，不构建 Windows 产品 |
| 首次 x86_64 全套 | 原始 19 命令中 18 exit 0，运行 exit 1；126 案例，120 通过、6 失败 | PID 8658/UID 2000/0xef53；整套为 failed |
| 并发与恢复分项 | 两个真实 fork 同修订竞争，观察到 BUSY/OK；耐久 ACK 后 SIGKILL、关闭并重开读取通过 | 不证明全部调度、全部崩溃切点或物理掉电 |
| 新硬链接探测 | 9 新命令；诊断运行 exit 2/result blocked，3 blocked/3 guard not_run/0 passed | PID 8806/UID 2000；复用原 archive，不重编 core、不重跑原 126 |

首套 6 失败为三处硬链接样本创建失败，以及随后对不存在目标调用产生的 OK 与预期 FILE_POLICY 不同。原套未记录 errno，具体原因未知；没有证据表明候选接受了真实硬链接。完整原消费者保持不变，未删测试或将 120 单独改成全套通过。

新增 `hardlink_probe.c` 只在实际构造出相同 inode 的多链接 regular 文件后执行三个拒绝检查。新的实际 linkat 均立即返回 -1/errno 13 EACCES，目标 stat 为 ENOENT，源仍 own UID/0600/regular/nlink 1。因此三个 guard 保持 not_run。此观测不回填原运行 errno，也不证明具体 SELinux 原因。没有提权、修改 SELinux、降低权限规则或伪造 nlink。

首 helper 运行失败提前退出，旧报告中的 x86 actualRun 初始化值 not_run 未改写；原始运行命令、marker 与后续独立关联报告确认为 executed_failed。原 helper 没有到达前后台比较，独立追加的被动前台读取与新 probe 的前后读取都显示钱包前台保持。没有安装或启动诊断 APP，没有操作 API 配置、安全锁或真实秘密。

## 审查与接续

另一作者的 `source-review.json`、`probe-source-review.json` 已完成静态工程审查；其 `first-association.json` 保存中断前实际完成的首套源码/双 ELF/38 原始流/生成头关联，结论为 passed-evidence-association、nativeAcceptance failed、professionalApproval false。依赖文件及工具哈希仅为审查时观察，不伪称构建前后历史锁定。

接续时原 reviewer 不在可用代理列表，最终 probe 独立证据审查未交付，保留 not_run；协调者的 `continuation-association.json` 只是当前文件哈希与已捕获 probe 输出关联，不能充当独立或专业批准。重新接手的 handoff status/check 均因上一批日志未收尾而 exit 1，实际结果保存在接续记录；本次补齐日志、登记和恢复点后再执行 sync/check。

后续必须验证实际 APP UID/noBackup、JNI/RN 严格记录与修订适配、可真实构造硬链接的平台、IO 故障/所有崩溃边界、可信链结果接线及完整资金专业审查。无加密、root/同 UID 恶意程序隔离、反回滚、可信模拟、原生钱包签名、真实链最终回执或 iOS 验收。本批复用旧 codec、签名、账户 store、67 项 delivery 检查，不重复运行。

候选仅登记为 0.42.0/318 draft，41 pending/ready false；软件仍 0.0.1、M0.04 in_progress。没有完成里程碑提交/tag、推送或发布。用户暂不设置安全锁及取消 Windows 交付的决定保持，节点另一对话文件保留。
