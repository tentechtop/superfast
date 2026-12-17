# 共享原生账户核对生命周期 · 2026-10-13

批次 `F8-NATIVE-REVIEW-LIFECYCLE-20261013`，归属 M0.04。按双对话协作计划完成本对话的钱包共享模块与 Android 生命周期分项。两个产品复用同一导出；没有真实交易输入，产品首页继续显示实际空状态。完整链、设备签名与转账仍未完成。

## 实现与验收对应

| 要求                                     | 实现                                                                                                            | 实际验证与结果                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 原生单调时钟、内部 TTL、时钟异常拒绝     | `accountReviewNative.ts` 捕获 RN JSI `nativePerformanceNow`；`accountReviewLifecycle.ts` 检查浮点回拨和安全整数 | Node 时钟异常/回拨边界通过；Android Hermes 原生时钟达到期限后明确返回 `DECL_AUTH_EXPIRED` |
| 后台和交互焦点丢失撤销，回来只允许新核对 | 真实 RN AppState change，Android blur/focus；复用旧声明核对模块的失效逻辑                                       | 同一 PID 的 Home/返回及通知栏展开/关闭，旧对象拒绝、新对象可创建                          |
| 初始化清理、重入、非法替换、销毁         | 私有 epoch/状态与 listener 所有权；四方法 frozen controller                                                     | Node 65/65；实际触摸销毁后所有方法拒绝、重复销毁幂等，后续后台/返回不复活                 |
| wallet/admin 共用，测试数据与产品分开    | 共享 index 和 TS 构建入口，独立 `tests/native/wallet-account-review-lifecycle`                                  | 共享、产品及新 runner 类型检查通过；独立 Android AppId，无 INTERNET/备份/DevSupport       |

模块规范见 [native-account-review-lifecycle.md](../../protocol-freeze/native-account-review-lifecycle.md)。公开能力只有 `review / inspect / invalidate / dispose`；详情仍标记 unverified declaration、无模拟、签名不可用。生命周期处理不认证账户余额或链历史。

## 原有代码验证与真实失败修复

此前的 [首次验证](native-review-lifecycle-2026-10-13/first-validation.json) 保留 Node 64/65 和测试自身的浮点时钟回拨失败；[修订验证](native-review-lifecycle-2026-10-13/final-validation.json) 已修复测试时间并通过 65/65。既有独立源码审查与补充记录保留，不把它们扩展成后续诊断修改的独立批准。

本次实际设备发现三个问题，均保留原报告、源码快照、包与日志：

1. [首次运行](native-review-lifecycle-2026-10-13/native-run.json)：启动的真实 active 事件已撤销对象，诊断把这个拒绝按过期错误检查，失败 `ERROR_CODE`。控制器拒绝行为正确。诊断现分别检查启动事件撤销，并从新对象开始 TTL 验证。
2. [第二次运行](native-review-lifecycle-2026-10-13/attempt-b/native-run.json)：延后观察连续 active/focus，第二个观察误检查第一个观察之后创建的新对象，失败 `EXPECTED_REFUSAL`。现直接在控制器 listener 之后同步观察每个事件；TTL 只接受明确 EXPIRED，未放宽为一般失效。
3. [第三次运行的主机检查](native-review-lifecycle-2026-10-13/attempt-c/native-run.json)：通知栏收起动画尚未稳定，UIAutomator 抓到 SystemUI，严格拒绝没有目标包的按钮。此时原生 TTL、前后台、blur/focus 均已执行，控制器 PID 5614 保持。随后仅等待实际界面稳定并[接续剩余步骤](native-review-lifecycle-2026-10-13/attempt-c/continuation/native-run.json)，没有重启 APP、重新创建控制器或跳过触摸与销毁检查。

两次诊断源码修复只改新 runner；生命周期核心、固定 RN 适配、旧 codec/review/authorization 均保持原字节。新 [类型与行为记录](native-review-lifecycle-2026-10-13/attempt-c/final-validation.json) 五个命令实际 exit 0，RN Babel Node **65/65**，无 fail/cancelled/skipped/todo。没有重跑旧 codec、密码学或完整业务套件。

## Android 实际结果

[最终构建](native-review-lifecycle-2026-10-13/attempt-c/native-build.json) 六个命令实际 exit 0：autolink、offline Gradle、APK/HBC、aapt 身份/权限与 apksigner。七份 JS/TS map 内容和当前源码精确一致；packager/compiler 合成等于生成 map；产品构建配置保持原字节。

最终独立 AppId `com.superfastwallet.lifecyclediagnosticc`。APK 17,391,645 bytes，SHA256 `89a4c258946b20b4a7067e2c37268ea9ebfd41955394dff47ca0441727a67e05`；HBC98 1,167,988 bytes，SHA256 `d675ba19e5a7fb0fee13e909d38a486bbacde133b39a1dac4abe065897c89fd5`。实际 installed base.apk 与构建 APK 完全相同。

仅操作 `superfast-m0-preview` / emulator-5554：Android 16、API36、x86_64、Hermes Release。原始安装/流程 29 个命令加同进程接续 16 个命令；独立包未安装时的 pm path exit 1 是明确预期，其余 exit 0。未操作实体手机、清除全局日志或改动 ADB 信任。

[最终设备报告](native-review-lifecycle-2026-10-13/attempt-c/continuation/native-result.json) **passed，117 assertions、13 个真实生命周期事件、12 条阶段记录、0 errors**。阶段记录包含重复启动/焦点事件，不能当作 12 项独立业务验收。原生样本单调；明确过期、Home 撤销/回来新建、通知栏 blur/focus、实际按钮触摸销毁、销毁后再次后台/返回均通过。接续前后 PID 均为 5614。

协调者实际查看 [触摸前画面](native-review-lifecycle-2026-10-13/attempt-c/continuation/before-dispose.png)，核对目标包和 UIAutomator 按钮 bounds 后执行触摸；[最终画面](native-review-lifecycle-2026-10-13/attempt-c/continuation/diagnostic-screen.png) 显示 final/passed。源码、原始命令流、安装字节、PID/结果日志与失败记录的核对见 [工程复核](native-review-lifecycle-2026-10-13/engineering-review.json)。既有其他作者核心审查保持有效；本次诊断修订由协调者自查与实际执行，不冒充独立审查或专业批准。

## 协作、版本与下一步

本对话的钱包生命周期有限批次完成。节点负责人 `docs/progress/collaboration/node-ledger/` 交付尚未观察到；没有代写其状态、占用其文件或虚构集成通过。读取其实际源码/证据后，再集中账户状态、模拟上下文、共同序列和钱包准备接口。

六个新 F8 产物以 draft 单独登记，旧 222 个登记对象与源码摘要不覆盖。软件版本保持原值；M0/M0.04、完整 F1–F8 冻结、安全和专业前置未通过，因此不创建完成里程碑标签。Android ARM/iOS、可信账户/模拟、安全存储/逐笔设备签名/提交均保留未完成；Windows 交付继续取消。

全局状态、会话日志和生成交接由协调者单一维护；实际收尾命令和登记结果见同目录 `closing.json`。

## 协调者接回与独立复核

原协调对话“继续执行 NEXT_TASK”（01a12b45）实现了共享模块、受影响行为检查与首次构建；新对话“维护协作计划任务”（01a13353）此前误认协调者，执行了原生诊断及两处新runner修订和c同进程续跑。用户自己通知分工，角色现按协作计划的固定ID识别，新对话已创建node-ledger专属状态并转入节点任务。所有原有来源和失败记录保留，没有工具跨对话发消息或重复设备操作。

[独立工程复核](native-review-lifecycle-2026-10-13/engineering-review-independent.json)由另一审查者只读关联当前20源/c16快照、APK/HBC/maps/安装字节、56条相关producer命令及samePID5614结果；117断言/13事件/12阶段和原始完整RESULT一致，三次首次失败保持。原始engineering-review是producer自评，其自身不被称为独立审查；新的复核补齐当前诊断修订的独立工程证据，专业/全协议/资金仍未完成。协调对话查看了两张c接续截图。最终全局元数据/冻结/交接检查见[coordinator-closing](native-review-lifecycle-2026-10-13/coordinator-closing.json)，不复跑已过行为或原生检查。
