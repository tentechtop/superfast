# Protected native owner / backup / import · 2026-10-16

MANAGER-WALLET-006，M0.04内部前置。已实现受保护native Activity、唯一owner/epoch/目的、当前草稿备份显示与三词核对、原生输入键盘和导入/身份预览、真实系统认证适配与既有密文发布链。正常库复用旧恢复/encoder/AEAD/noBackup/store，没有新秘密容器或资金签名入口。产品桥/Activity manifest未接入wallet/admin，设备/professional门槛未满足时入口保持关闭，不重打APK。

备份核对来自该页本次草稿，错误即失效；原生gate拒绝未核对的绑定/提交。导入复用BIP39/checksum/Unicode15 pure NFKD、原口令字节及精确index；7个既有固定公开身份包括composed/decomposed、空口令/index0/1/2^31-1和首尾空格，真实GCM发布后重开身份符合、密文内原口令保持。UI有FLAG_SECURE、遮盖触摸/叠层限制、自绘秘密字段/键盘、U+输入、禁IME/选择/剪贴板/自动填充/内容捕获/秘密保存状态，实际布局/系统保护仍未验。缓冲清理不保证VM/Canvas/IME/GC/OS副本彻底擦除。

18个新native组合、226断言和16次payload清除观测在WSL/Bionic通过；16不是独立案例数。新增JDK buffer/epoch/晚结果26项通过，Android两ABI/正常库/JNI/new consumer及API36 Java编译通过；正常符号无test seams/softwareGCM。旧23/14/1、72、95k/101等同版恢复/AEAD/store套件未重跑。UI密度/编号及safe-insets代码追加后只重编受影响Java，未重跑已经通过且源未变的JDK/native组合。

本批必要修复F001：节点013针对旧005/candidate0.63.0发现同host A未知停用后已ready B仍可发布。旧review保留needs_changes。当前以creationGate线性化登记/开始发布和观测停用，不跨IO持锁；停用撤销其他ID，真正已开始IO的回执事实不抹去。新实际controller回归4组18检查通过，包含UNKNOWN/DURABLE_REVOKED两个分支、A/B、新prepare拒绝、并发阻塞IO/快速close与晚ACK无identity。仅5个JNI声明由原公开ASM fixture替代，Android/context/key/磁盘为stub；没有改旧probe/期望，自测通过后仍待独立修后复核。

节点012的Linux Go1.24.6/CGO1/Zig0.14.1真实-race三ELF/六个具名消费者、158local+158staged/3ELF/6raw及360交付精确关联，未重跑。仅此六项实际调度未报race；guard-poison是串行instrumented control，Go检测器不证明C内部/全部窗口/整链无竞争。foundation仅补请求的两个signedjournal race消费者，storage/runtime已有步骤不重复加，远程CI仍未运行。

开始先核ADB：实体11785d69 offline。无安装、配置/数据/凭据/PIN改动、系统/Windows工具链安装或诊断新App；无后台测试进程。旧005精确源码preimage、42旧产物及原review/probe保留。一次PowerShell拆分javac参数使exit2，原raw留存；改用参数数组后编译通过，不冒充源码失败或擦去历史。Java对旧生命周期兼容API有deprecated提示，编译退出0。

未验：真实Android Activity/窗口/触摸/assist/截图/键盘/系统认证（含device credential生命周期）、AppUID/noBackup、后台/睡眠/owner销毁、真实人类备份、iOS、当前版独立/具名专业/侧信道、崩溃后孤儿key/未知文件恢复、完整冻结及可信账户/模拟/逐笔签名/真实节点回执。正常系统prompt仅忽略预期focus丢失，pause/stop/HOME/锁屏仍取消，不能用后台放宽取得通过。

机器交付：同名目录closure.json/handoff.json、preimages.json、manifest-revisions.json、external-association.json、ownership-audit.json及原命令/raw。candidate0.64.0/525draft，软件0.0.1，未完成里程碑，不提交/tag/推送。下一先修后独立复核和真实Android内受保护路径验证/生命周期审计，再按完整阶段和认证前置接产品及资金闭环；不恢复Windows交付。
