# 公开观察 Java 检查入口与独立 CI

2026-10-16，MANAGER-WALLET-009。新增可移植check.cjs、独立workflow，根package仅加`test:custody:observation-summary`。正常入口为`npm run test:custody:observation-summary`；可明确传`-- --java-home <JDK21> --android-sdk <SDK>`，否则使用JAVA_HOME/真实javac位置及ANDROID_HOME/ANDROID_SDK_ROOT。缺真实工具或API36平台明确失败，不下载、安装或静默跳过。

新入口只从当前7份必要真实Java声明和既有公开test编译，校验JDK21/API36 jar与source.properties，使用shell-free参数数组、平台classpath分隔符、全新自有run/class/空sourcepath目录。没有历史closure/class依赖、实现复制或伪Android stub；不覆盖原run.cjs和历史证据。子进程不继承classpath/JVM注入选项，全局环境与用户配置不改。每次原始命令、退出码、stderr/stdout、SDK/source/class hash记录在独立输出。

Windows新入口实际运行一次：8当前源干净编译21class，仅运行原ObservationSummaryPublicTest.main。原10组153断言通过，只计本次新入口的可重现性验收，不加算业务功能或独立安全验证。显式不存在JDK的负例exit1，未运行任何JVM、未回退；失败raw保留。现有Ubuntu-22.04 PATH未找到Linux java/javac/node，SDK环境未定位API36，Linux入口未运行，不为此安装工具。

独立CI只配置Node24.16/JDK21/API36，路径精确覆盖实际Java依赖、公开test、runner、package和workflow。只有API36平台准备与同一项目脚本，未拉NDK/crypto或膨胀原native/Go任务。语法、格式、YAML及路径/执行范围静态核对通过；远程CI未触发，未push。

008三组件、原PublicTest/run/observer及旧5源、7class、31旧class、4raw、execution原hash保持；没有Android/JNI/Panel/controller/auth/native fixture或原015执行，未重跑原23/279/8kill、旧六race或旧原生套件。没有APK/设备/配置/数据/凭据/PIN/Windows交付操作。

candidate0.66.1/542项draft，2新项+package patch，539旧对象/内容保持；软件0.0.1，无完成里程碑、提交或tag。020对008的只读源审继续由其所有者交付。F001、真实Android/专业/完整冻结、可信账户/模拟、逐笔签名、真实最终回执与资金仍未完成。原015运行据管理者被平台以possible cybersecurity risk拦截，未重试或绕过。

机器证据见同名目录closure、verification、local-execution、原始编译/运行raw、package前像、登记/所有权和handoff；实际class位于新入口唯一run目录，精确hash已绑定。

收尾登记检查通过、ready仍false；handoff:sync/check通过，833源，摘要2ee5492405114732bfa6b5c52f293240e7203b01181c8381ade931dd54b49a02。原始登记输出及交接返回见freeze-check.raw.txt/closing-handoff.json。
