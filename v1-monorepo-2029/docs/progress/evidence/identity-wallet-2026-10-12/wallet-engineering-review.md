# 钱包单笔授权候选独立工程审查

批次 F2-IDENTITY-WALLET-20261012，2026-10-12。审查者 `/root/stake_candidate`，审查另一 owner 的钱包实现，不审自己的 stakeview。结论 `passed_with_scope_limits`，没有本范围内尚未处理的 actionable finding。此为独立 AI 工程审查，不是具名专业授权、安全或原生验收。

## 核对范围

静态阅读 `packages/wallet-ui/src/authorization.ts`、`tests/wallet-authorization.test.cjs`、`docs/protocol-freeze/wallet-authorization-candidate.md`、`tsconfig.shared.json` 及其基础 `tsconfig.json`；读取既有 `wallet-native.json` 和全部四份原始 stdout/stderr，不重复编译或运行已经通过的同版本测试。

原始 unsigned 字节、网络、创世、完整 32 字节 chainID、规则、账户载体、显示/模拟载体、修订及到期值全部私有复制并逐项比较。治理或管理登录、AI 布尔值和旧记忆没有授权入口。handles 只由实例私有 WeakMap 认可，同形对象、克隆、继承、序列化和跨实例都不能构造权限。成功确认删除 review；合法 consume 尝试在读取时钟与外部准备内容前删除 permit，异常也通过 finally 清除重入产生的状态，不能把失败尝试用于重签或下一笔。

新准备、取消、账户/网络改变、后台和重置通过 epoch 撤销；二次时效检查覆盖复制期间的变化。时间倒退、非法值、时钟异常及递归时间检查永久关闭实例。分配前固定字段描述器拒绝 accessor，intrinsic typed-array length 不受 own length 覆盖影响，共享/可扩张/分离载体不能绕过预算；局部预算只可收紧，返回内容均是副本。

文档正确限定可信 UI、时钟和宿主：confirm 本身不能证明真实用户动作；不透明 evidence 不证明模拟或链事实。Agent 不得取得 session 或 handles。同 realm 任意恶意代码或篡改全局 JavaScript intrinsic 不在本组件的沙箱范围；宿主必须主动通知外部状态及真实生命周期变化。检查现有导出与调用位置，没有将新 API 接到 UI、实际签名、广播或 Agent。

## 实际证据关联

`wallet-native.json` 记录 Node v24.16.0 / Windows host、TypeScript 5.9.3，两条真实命令均 exit 0。原始 TAP 14 个顶层、45 个通过项，fail/cancelled/skipped/todo 均 0，和 JSON 声明一致。五个当前 LF 源码摘要与原记录前后值完全相同，四份 raw 流 SHA256 及 compiled JavaScript SHA256 均匹配；逐项摘要保存在相邻 `wallet-engineering-review.json`。这确认既有局部执行结果绑定当前版本，不是新的业务、原生或专业审批。

首次仅用于关联核查的忽略目录脚本在 Markdown template string 转义上发生语法错误，尚未读取证据或写入 review；修正审查 helper 后核查通过。未修改产品源码，未重跑编译或运行测试，失败 helper 保留在 `.build/stake-wallet-review.cjs`。

## 未完成门槛

完整 unsigned/account/display/simulation schema、网络与历史认证、真实展示与用户动作、native 安全存储/签名、APP 生命周期及 wallet/admin 复用、Agent 权限隔离、签名后原子记录/广播恢复、资金守恒、Android/iOS/Hermes 均尚未验收。完整 F1–F8 冻结、依赖安全阻断和具名专业授权审查仍开放，本次 review 不关闭这些门槛。
