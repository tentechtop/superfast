# 共享原生账户核对生命周期候选

版本 `0.1.0`，draft，F8/M0.04，2026-10-13。本批独立于账户序列方向；用户现已实际选择 A，依据另存 ADR 0005，本只读适配不据此扩大资金能力，也不改变旧222产物。连接既有 accountReview 的只读声明核对到 RN AppState 和原生单调时钟；公开接口没有 confirm/consume/Sign/广播或可信账户状态。

## API 与输入

内部 `accountReviewLifecycle.ts` 的 `createAccountDeclarationLifecycleController(limits,runtime)` 接受仅供平台适配/测试的端口；不从共享 index 导出。runtime 固定类型：`readNativeNow()`、`available()`、`readState()`、`subscribe(event,listener)`，以及 `supportsInteractionFocus:boolean`。event 为 change/blur/focus，订阅返回有 remove 的 handle。端口不是 JS 同 realm 安全沙箱，更不是签名权限。

生产只从 index 导出 `accountReviewNative.ts` 的 `createNativeAccountDeclarationReviewController(limits)`、对应错误/类型；factory 不接受 caller AppState、clock、前台开关或额外参数。返回 frozen controller，仅 `review / inspect / invalidate / dispose`。handle/snapshot 沿用旧 opaque 声明核对；没有 public setForeground 或 prepared/session/permit。两个 APP 共享导出，当前产品尚无真实交易输入，因此不往首页挂 fixture 或重新绘制 UI。

review input 恰好五个 own enumerable data 字段的 plain/null-prototype record：unsignedBytes、expectation、sourceID、revision、`validForMs`。前四沿用旧完整独立解码/严格 host，TTL 为正 safe integer，最多 limits.maxReviewAgeMs。任何新 review 尝试先清除旧核对，再检查 input/TTL/foreground/时钟/原始声明；非法替换不保留旧 handle。不接收 caller 的绝对 expiresAtMs；expiry 在同一原生时钟坐标中生成，检查加法安全整数与剩余时效。

## 原生单调时钟

捕获一次 RN JSI `global.nativePerformanceNow`，直接调用。缺失时 CLOCK_UNAVAILABLE，不静默降为 Date.now 或任意 performance.now。源码依据是锁定 RN0.84.1：Libraries/Core/setUpPerformance.js 可退到 Date.now；ReactCommon/jsitooling/react/runtime/JSRuntimeBindings.cpp 将 hook 绑定 HighResTimeStamp::now；ReactCommon/react/timing/primitives.h 使用 std::chrono::steady_clock。源码核对是来源依据，实际 Android hook/engine/时钟样本和运行结果另行记录。

每次原始读数必须 number、finite、非负、不大于 MAX_SAFE_INTEGER，且相对上次原始浮点不回拨，随后 floor 成旧 authorization 需要的整数毫秒。不足1ms的回拨也拒绝。异常永久关闭本 controller 的核对；不得因恢复读数或返回前台复活旧状态。TTL 和旧 session 的 elapsed/expiry 使用该坐标；实际调度晚于到期会拒绝，不保证 timer 精确运行。

## AppState、重入与销毁

先确认 AppState 可用、校验时钟并订阅，再读取 currentState；初始化失败尝试移除已获得的全部订阅，不返回半初始化 controller。只有 active 且未 blur 可准备新核对；null/unknown/inactive/background 清除旧对象。Android 另监听 blur/focus，通知栏失去交互焦点也清除。focus/active 仅允许新核对，不恢复旧 handle；若读取状态出错，关闭而非假装前台。

事件在输入 descriptor trap 或时钟回调重入时，私有 busy/epoch 使外层不能产生或恢复 handle；即使 active/focus 或捕获了内层错误也如此。回调不泄漏异常文本。未知不可用生命周期永久失败；常规后台/focus 回来可重新准备，旧对象始终失效。

dispose 先永久置为关闭/失效，再尝试移除全部 listener；即便某个 remove 失败或已排队事件仍到达，也不能复活。正常 dispose 幂等；之后所有 review/inspect/invalidate 均 DISPOSED，不产生新核对。无 React hook/effect 自动重用已销毁实例；以后每次 effect setup 拥有新 controller，cleanup 销毁其本次资源。

## 固定错误与验收边界

`NativeAccountReviewError` 固定 code/message，不包含 caller/native异常文本。代码：HOST_LIMITS、HOST_INPUT、TTL、CLOCK_UNAVAILABLE、CLOCK_INVALID、LIFECYCLE_UNAVAILABLE、LIFECYCLE_FAILURE、DISPOSED、REENTRANT、REVIEW_INVALIDATED，旧错误转换为 `DECL_<AccountDeclarationReviewError.code>`。公开 factory 多余参数拒绝 HOST_INPUT；内部端口失败不授前台/资金。

Node 只测试新生命周期消费者的 TTL、fractional clock、初始化/清理、未知 state、blur/focus、排队事件、非法替换、重入和 native factory 的 hook/固定端口边界，不重跑旧 codec/crypto/review 套件。RN Babel/类型和 actual Android 独立诊断分别记录。

独立 Android AppId 的诊断使用少量公开静态 raw，只运行新控制器：实际原生 clock expiry；通过真实 AppState 后台/返回前台验证旧 handle 永久失效和新准备；诊断按钮实际 dispose，随后事件/调用不复活。APK/HBC/源码/实际安装/PID/log/截图均同源，不能只凭合成端口测试称真实生命周期通过。没有 INTERNET、设备秘密、资金确认/提交；不替换两个产品 APK 或旧诊断。不支持/未运行平台与具名专业、真实可信状态/设备签名均未完成。
