# 2026-10-14 Android Java/JNI 任务日志宿主

F8-ANDROID-JOURNAL-HOST-20261014，M0.04 仍未完成。本批将旧 C load/CAS 接到真实 Java/JNI 和独立 Android APP UID 的 noBackup 私有子目录。新增内部宿主及公开小测试包，不是产品钱包、严格金融记录端口或已完成的资金业务。

| 要求 | 实现和实际覆盖 |
| --- | --- |
| 真实内部 JNI，无脚本 native 替身 | NativeTaskJournal.java 与 task_journal_jni.c 真实调用原 task_journal.c；不另写 CRC/CAS/锁算法、不注册 RN/AI tools。11新增源；旧377 source objects/raw/LF保护。 |
| trusted credential Context 与 private 目录 | Context 数据/noBackup 路径 canonical 解释平台alias；中间 O_PATH search-only/final NOFOLLOW/own UID/GID；固定 superfast-task-journal-v1 仅新建inode可700，既有坏child拒绝不repair。appdata/noBackup父目录sync，旧C再文件/子目录sync。 |
| 拥有、预算与失败 | 全输入ASCII/固定16bytes nonzero ID/JavaLong安全整数、1..140000；释放JNI借用后IO；immutable5字段（4record+固定error），预分配CAS结果且全raw/修订/关闭关联后才返回local ACK，未知写入停用/新实例load，不假称未写或恢复批准。 |
| 实际运行覆盖 | Android API36/x86_64独立probe APPUID10224，与run-as读者相符；正常framework noBackup实测0771，固定child0700、文件0600/单链接。14suite组+两个独立child阶段共16组通过，无native case失败。不是shell UID2000旧CLI或钱包APP UID验收。 |

执行前独立审查发现原直接noBackup0700设计与平台不符，且APP祖先可能仅search、系统user0可为alias。依据[AOSP ContextImpl](https://android.googlesource.com/platform/frameworks/base/+/HEAD/core/java/android/app/ContextImpl.java)和[Android backup说明](https://developer.android.com/identity/data/autobackup)，在未编译/执行前改为trusted canonical/O_PATH/固定700child与完整父目录同步；旧C/格式/向量/旧测试不改，没有伪造runtime失败。原初稿hash仅作者当时报告，无独立原raw snapshot，不重建历史。

构建仅现有 SDK36/NDK27.1.12297006/CMake3.22.1/JDK21，20命令全0；Java/D8/aapt2/签名检查和两ABI PIC C99 shared ELF实际完成，APK 98962B SHA e8feaf42d2274a0978795a8d705c2578a2419376fa1f0fdaf0b6e0a617f01acc。x86 ELF 92856B/2e76af1e4c7f3172f7c08db4ac26b0d9aa80e70954f30a9f05b18055af619ab5，ARM ELF 101544B/6cabd291a177c6fe0a957c9404a6d3fee65c4af274ccd17475a1c0f656492960。链接16384页属性与实际设备4096页分开，ARM只有build/not_run，未操作实体手机。117份Ninja报出的header/dependency元数据仅build后观察，不构造before或编译器读取trace；11source/18工具和旧C/SDK before-after稳定。

真实测试包 com.superfast.taskjournalprobe 无Activity/launcher/网络权限，testOnly/debuggable，仅shell DUMP权限receiver和有限worker；shell真实DUMP granted。14组覆盖UI-thread gate、真实UID/目录/结果fields、missing/create0/update1/load非ACK/stale无写、输入预算/ASCII/NUL/surrogate、安全修订、完整140000payload/旧结果不变及两实例竞争。实际race ACK1/BUSY1/CONFLICT0，随后stale CONFLICT另验，不把BUSY算冲突。原126 C/67 delivery/codec/crypto套件不重复。

child_prepare 的完整local ACK后实际对已核测试包PID4412发SIGKILL，pidof无进程预期exit1；新PID4523同UID重开完整payload/revision0/durable=false且全68文件字节相等。没有单凭JSON写报告冒充原C ACK或签名权限。测试全程钱包preview同一foreground/PID3975，未变更用户API/数据/PIN；实际APPUID/noBackup是这个独立probe，不是产品发行/同一钱包UID。

原device-first报告整体failed并保留：24设备命令均符合预期，16实际组已pass；失败在最后root审计器把完整dumpsys动态时间字段作字符串比较。wrapper已保存两份filtered topResumed raw但错误返回fullbuffer。foreground-association-correction.json独立提取原full字段关联保存raw、核同top/PID，用已有记录补device-associated.json；0新设备调用、0行为重跑、未改实现/事实/有效断言。原helper/sources/失败流不覆盖，不能把这称作native失败修复重跑。

设备起初不在。root首按SDK库存误启动Pixel9，随后查历史AI安装证据确定task-owned .build/emulator-avd/superfast-m0-preview；只停止自己启动的Pixel9，重叠guard曾拒绝1次，退出后恢复正确AVD和既有walletpreview前台。没有wipe、迁移userdata、启用PIN、提权、SELinux修改、phone操作或全局ADB重启；过程错误保存在日志和启动原流。

当前 noBackup放置和禁止备份配置是观察，不是实际云备份/设备迁移/恢复验收。严格DeliveryRecord/本地与payload修订绑定仍由已有sharedadapter负责，JNI/RN 5→4字段端口适配和两产品接线未实现。本批没有设备秘密/本笔认证/签名/可信链/资金回执/反回滚或fencing；新child坏权限/alias替换/所有IO cuts/物理掉电/race工具及原hardlink缺口保持未完成。完整F1-F8与专业门槛仍开，软件0.0.1，无完成milestone/tag/push/release，Windows交付取消保持。
