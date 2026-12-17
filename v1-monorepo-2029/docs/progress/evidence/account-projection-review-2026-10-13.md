# 账户计算结果与原生核对接线

2026-10-13，F8-ACCOUNT-PROJECTION-REVIEW-20261013，M0.04。新增共享组合模块，将未认证给定账户的精确计算与原生核对生命周期连接；钱包和管理端复用固定RN入口。产品首页仍没有固定余额/交易测试资料，未接RPC扣款、真实用户逐笔确认或设备签名。

## 要求、实现与范围

[accountProjectionReview.ts](../../../packages/wallet-ui/src/accountProjectionReview.ts)复用既有strict codec、精确计算器和原生生命周期controller，保持四方法review/inspect/invalidate/dispose。六字段输入不接收caller projection/trusted标记；先清旧句柄、拥有完整raw及预算，再创建私有child核对、按ownedraw计算完整projection。共同runtime订阅每个change/blur/focus先清组合epoch，再传旧child；最终childinspect与epoch同时检查，重入/无效替换/后台/TTL/dispose不能复活旧对象。

本地592字节投影完整包含scope/height、六参数、前后四账户/永久nonce代际、四分类、费用/转出额及四固定候选标志。三domain carrier分别SFPVIEW1/SFPACCT1/SFPCALC1，完整raw/source加投影，转账955/关闭923；先预算后分配，不用digest或JSON省略数据。原SFDNSIM1仍明确未提供模拟。[固定RN入口](../../../packages/wallet-ui/src/accountProjectionReviewNative.ts)只有一个limits参数，直接捕获nativePerformanceNow并使用真实AppState端口。共享index不导出内部runtime factory。

inspect仅返回本实例活动句柄的完整17项详情、冻结值projection和每次新数组副本；固定trust=unverified_given_state、simulation=not_provided、signing=unavailable。完整规范为[account-projection-review-candidate](../../protocol-freeze/account-projection-review-candidate.md)。A方向和旧账务语义不变；组合raw先于参数检查的单个拒绝优先级差异明确列出，旧75资料原封不动。

## 实际验证与修订

新Node消费者110/110，0失败/跳过/取消/todo；16成功投影/17详情/三个完整carrier用独立Buffer/BigInt oracle逐字节核对，59拒绝新组合路径，另有来源/高度/价格/余额/nonce/代际敏感性、严格host/预算、时钟/事件/重入和别名边界。[最终验证](account-projection-review-2026-10-13/final-validation.json)9条实际exit0，由初轮六条格式/类型/RNBabel消费者、单点native类型补验、严格TTL诊断格式/类型组成。旧codec、计算器、密码学、生命周期、Go/Python套件没有重跑。

[初轮](account-projection-review-2026-10-13/initial-validation.json)六条命令exit0/110PASS，但作者在运行期间更改native Fact四项静态类型，末尾sourceStable失败，整体exit1。只有runner漂移，20其他来源、8Babel模块和Node测试源保持精确；修订单点native类型0后恢复21绑定，不重跑Node110。初轮runner原bytes缺失明确保留，类型收敛是作者记录，未伪造source diff。代码作者首次TS2345→constructor类型修复→targetedtypes0见[观察](account-projection-review-2026-10-13/code-author-observations.json)，作者当时没有保存raw，明确标记未保存。

独立审查指出原生TTL诊断曾同时接受EXPIRED及其他INVALIDATED，不能据此区分过期和启动AppState事件。第一包实际构建6cmd0，但未安装；[first-native-build](account-projection-review-2026-10-13/first-native-build.json)及[修订前实际runner](account-projection-review-2026-10-13/native-runner-before-ttl-tightening.ts)保留。只收紧新诊断为具体NATIVE_DECL_AUTH_EXPIRED，创建700ms句柄前yield120ms让已排队启动事件运行，之后任意其他失效不算TTL通过。该修订提高观察精度，不称产品逻辑漏洞；完整before/current差异和修订前验证均保留。

[最终b构建](account-projection-review-2026-10-13/native-build.json)6cmd0，APK17440305B/SHA2567f5f665e49e4a809413208dd8e8bb473ae3fb609ff0809d970921aa9cd0c2fdc；HBC98/1216636B/SHA256eca240d925fcde6eba7bb69e64a57043b960a047029d7b825c4fcac5cf155024。10actualsources及packager/compiler/composed地图匹配，x86_64 libs/v2公开debug签名/无INTERNET，原产品配置保持。使用现有Android/JDK离线工具，没有Windows交付或工具链安装。

[模拟器实跑](account-projection-review-2026-10-13/native-run.json)Android16/API36/x86_64/emulator-5554，独立AppId com.superfastwallet.projectionreviewdiagnosticb，PID6452。16ADB命令15exit0，首次pm path预期absence1；安装pull字节与构建一致。实际Hermes78/78、2797断言，75计划16成功59拒绝；native clock12882226.254→12883341.7101，具体EXPIRED拒绝及新的核对实际通过。成功case名字明确省略以适应日志上限，错误完整保留0。[截图](account-projection-review-2026-10-13/diagnostic-screen.png)协调者实际查看，与日志一致。实体手机仅inventory未操作。

[源码审查](account-projection-review-2026-10-13/source-review.json)与[证据审查](account-projection-review-2026-10-13/engineering-review.json)来自独立作者，只读新scope/版本与raw/APK/HBC/maps/安装/PID关联，不追加功能重跑；专业false。新组合的真实HOME/blur/focus本批没有操作，Node端口覆盖不冒充实际事件；既有真实lifecycle117断言的旧结果仅按原版本引用。

## 登记和接续

6新F8draft→candidate0.33/247，旧241元数据/摘要保持，完整41pending/readyfalse/M0.04inprogress。软件版不变，未打完成commit/tag；节点对话的owned源码/状态保持。可信状态证明/模拟上下文、完整A资金封装、持久链恢复、逐笔UI确认和设备安全签名仍未完成，ARM/iOS/完整专业另待。后续集中可信账户与模拟的完整schema/来源/新鲜性和逐笔确认接线，已过新110/78同版直接引用，不重复旧套件。实际收尾见[final-closing](account-projection-review-2026-10-13/final-closing.json)。
