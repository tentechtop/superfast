# Native 创建草稿与密文发布前置

2026-10-16，MANAGER-WALLET-005，M0.04，候选分项。软件仍为0.0.1，完整冻结、创建/导入产品和真实资金闭环仍未完成。

新增原生持有的异步创建草稿：内部取熵、派生和材料编码后，仅公开身份可离开准备阶段。秘密由native保管到实际认证完成，固定原有期限，不因绑定nonce或回调续期。空闲超期由native线程清理，运行中的工作由撤销标志阻止发布并自行清理。没有明文getter、外部熵、JS秘密字符串或认证/备份布尔授权。当前仅256-bit、index0、空附加口令的最小创建前置；没有导入或受保护备份UI。

Java/JNI固定使用可信Context/noBackup和实际AuthenticationResult/原CryptoObject。认证后的工作线程将native材料交给原一次性AEAD，完整绑定原生walletID/profile/index/pub/address/length及系统nonce；随后清除材料，仅调用原vs_create进行create-only密文发布。控制器接收durable/conflict/write-unknown/durable-after-revocation的不同结果；取消不能保证已经开始的同步IO没有落盘，未知或撤销后耐久结果不冒充成功，不自动重试或覆盖。

新增适用验证：

- WSL Linux运行新组合23组、268断言；1658是清零调用观测数，不是独立业务案例。覆盖取熵短IO/EINTR/EAGAIN、生成/等待/提供商期间取消或过期、无人回调的空闲清除、重复绑定/回调、7类AAD替换、真实公开测试AES-GCM、create/reopen、保留冲突旧记录、rename后同步错误及实际同步后取消/过期。错误由注入构造，不是物理掉电或真实磁盘EIO。
- 新JDK消费者14项，包含实际AES-GCM与原公开fixture核对、结果分类/所有者撤销/未知结果，不是Android认证。
- 重构所影响的旧同步生成/打开入口另运行一次正常production archive组合；旧30组host、恢复/AEAD/store套件没有重跑。
- API24 ARM64/x86_64 native库/JNI及两个新消费者编译；API36 Java编译。正常库符号不含测试钩子或软件GCM。新CI仅格式/静态计划核对，远程未执行。

旧v1的精确源码/产物保留。两份独立作者AI工程复核仅分别适用于锁定的minimum/full recovery与旧host v1，不能套用到本批异步发布。NODE010的61份源码、7份交付、2份二进制及原10条命令核对，直接消费既有DevelopmentIdentity；根CI已补新消费者选择器，只核语法/格式/plan，未重跑生产者验证。详情见external-review-association.json。

Android实际Context/JNI/AppUID/Keystore认证、后台/睡眠与owner UI、备份确认、导入、逐笔签名、可信账户/模拟/节点提交和真实回执、侧信道/具名专业审查均未完成。本批仅自审，无本版本独立工程批准。Java elapsedRealtime与C CLOCK_MONOTONIC分别检查，不能称为同一时间源。取消或准备失败可能留系统包装key别名，本前置不删除/重建它。

ADB实际只读观测11785d69为offline；没有设备安装、配置/数据/凭据/PIN操作或APK重打包，原已安装版本及UID数据保留。WSL两个公开消费者已退出，临时目录保留。初次构建runner的shell引用/文件缺失问题仅存工具历史，随后以保存的build.cjs实际编译通过；不伪造初次raw，不计为产品运行失败或测试通过。

机器入口：本目录closure.json、handoff.json、manifest-revisions.json、ownership-audit.json、external-review-association.json、execution.json和compatibility-execution.json；命令输出与前版本snapshot保留。candidate0.63.0/514draft，不完成里程碑、不提交/tag或推送。下一先补受保护native owner/备份/导入与真实Android认证验证，保持安全锁和完整冻结前置，再接资金执行闭环。
