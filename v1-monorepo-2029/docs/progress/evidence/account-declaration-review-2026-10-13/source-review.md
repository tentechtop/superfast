# 共享账户声明核对源码审查

日期：2026-10-13。审查者：`/root/declaration_reviewer`。结果：`passed`，`unresolvedFindings: []`，`professionalApproval: false`。十个规范、源码、配置、测试及既有依赖的当前 LF SHA256 见 [source-review.json](source-review.json)。

这是其他作者代码的独立 AI 工程静态审查。审查者读取了完整当前源码、契约和测试，只计算文件哈希及四份公开 JSON 的整数事实，未执行钱包函数、业务测试、构建、ADB 或设备操作。共享导出与类型入口已核对；旧 codec/authorization 仅核对本批依赖的 API 及失效语义，旧算法不重新验收。

## 源码核对

公开 frozen session 只有四个核对/生命周期方法，私有 WeakMap handle 不包含 prepared 数据。旧 confirm、consume、permit、签名和提交能力不对外暴露。严格 descriptor records、raw 预算和拒绝顺序、七个完整期望字段、严格 sourceID 与 owned canonical raw 一致；验证期望/来源的 scratch 声明不会替换真实核对原文。

全部 17 个详情及三个 raw+46 载体从同一 owned raw 产生。完整小写 hex、规范 u64 字符串和精确 LE256 最小单位保留；关闭金额为 null/all_releasable，不将 unused zero 当作实际关闭转出额。固定 trust/simulation/signing 标记明确保持未认证、未模拟、不可签名。

每次 review 先烧掉旧核对；输入 trap、clock callback、被捕获的嵌套操作及忙碌期间 foreground=true 都不能复活外层状态。后台、取消、重置、到期、时钟异常清除当前对象；回到前台不恢复。伪造/跨实例/已退役 handle 的纯查找不消耗其他当前有效核对。输入与输出可变数组不与私有状态别名，错误仅为固定 code/message。

Node 新消费者测试独立计算金额和完整载体，覆盖 4 个 raw、17 字段、7 个期望不匹配、预算/host/失效/ownership/reentry。原生诊断源码固定四份整数事实和字面域/长度，设计 14 个案例，使用独立入口并明确无节点、签名或提交。本段是源码覆盖说明，不宣称审查者运行了 Node 或原生诊断。

## 首次失败的分类

根执行证据保留首次新消费者 75 项中 74 通过、1 失败及原测试快照。失败探针同时替换全局 TypedArray.prototype.length/iterator 并要求存活，收到固定 REVIEW_INVALIDATED。任意同 realm 全局 intrinsic 篡改超出严格 own-input host 契约；既有 codec 的 owned 快照后 length 访问可以失败。修订只将测试拆成 iterator-only 的完整输出核对与 inherited-length 篡改的失败闭合/无新 handle/旧 handle 失效，既有登记源码不改。修订根日志显示 21 个顶层、76 项全部通过；这是读取根执行记录，非审查者测试。两次记录分别为 [首次记录](final-validation.json)、[修订记录](revised-validation.json)，失败历史未改写。

## 保留边界

本模块仍是未认证声明核对，不证明余额、当前 nonce/代际、可信模拟、本笔真实用户动作或账本生效。产品 AppState、设备密钥、真实逐笔签名、可信链状态/模拟、账户原子执行与完整协议冻结尚未完成。AI 工程静态审查不替代具名专业资金/授权审查，未从诊断源码推定 Android/Hermes/APK/ADB 已运行，也不恢复 Windows 产品交付。
