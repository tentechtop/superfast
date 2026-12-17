# 原生账户核对生命周期源码审查

版本 0.1.0，2026-10-13T03:21:41.380Z，审查者 /root/native_review_lifecycle_review，状态 passed。仅为其他作者代码的独立 AI 工程静态审查；具名专业协议、密钥、资金与授权批准仍未完成。

检查新 lifecycle/native controller、严格 TTL 输入、直接 RN JSI 单调时钟、AppState/Android 焦点、初始化清理、重入与 dispose；公开接口仍只有 review、inspect、invalidate、dispose，没有确认、签名、广播或可信账户状态。读取旧声明模块及锁定 RN0.84.1 平台源码用于接口依据，没有执行钱包函数、业务测试、构建、ADB、设备或产品操作。

正式执行前发现并解决两项源码问题：Home 返回的 active 可以早于焦点，诊断现等待真实 focus 且不混入通知栏用例；可变错误对象不能充当固定 code 存储，核心现用私有 WeakMap 保留原始 code 并创建 fresh 固定错误。复读修订源码与相应用例后没有未解决发现。

20 个源码/依赖/旧 manifest/方向依据完整 LF SHA256、原始哈希、字节数与逐项检查见 [source-review.json](source-review.json)。绑定摘要 `f178a3627295db8c958d0132bdfe5c4e6c850990c0e710dd3eea328dd3065c05`。旧 222 个产物源码哈希和注册对象在本观察保持不变。

父任务已确认本批先保存 implementation WIP：类型编译、新 Node 功能执行、RN Babel、Android 构建/包检查和真实原生生命周期均为 not_run。本文件的 source passed 不是这些运行检查通过；实际安装/PID/日志/截图及 Home/通知栏/按钮结果留到后续执行。未运行平台、专业审查、真实可信状态和逐笔设备签名不因本审查转为通过。账户序列 A 由单独的真实用户决定记录维护，本只读包不实现该方向，也不完成里程碑或正式发行。
