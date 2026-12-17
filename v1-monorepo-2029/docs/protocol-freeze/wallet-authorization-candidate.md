# 单笔钱包确认前置候选

版本：0.1.0。状态：draft，归属 F8 客户端与授权；F7 的存储、P2P 和同步信任是其外部依赖。本候选实现 `packages/wallet-ui/src/authorization.ts` 中的易失授权状态，不接入 APP、真实签名、密钥、账户资金、节点广播或 Agent 工具。完整 F1–F8 冻结、安全依赖、原生和专业审查门槛仍然适用。

依据根 AGENTS 的“每笔查看详情并确认”约束、[统一协议第 13 节](../protocol-v1.md#13-rpc钱包与-agent)及[钱包 Agent 设计](../wallet-agent-design.md#建议的交易流程)，钱包与管理端的钱包工作区后续复用这个模块。不能复制两套确认/资金逻辑，也不能以管理登录、模型输出、旧任务或恢复记忆替代本笔授权。

## 边界与必要前置

可信钱包准备器须先依生效 schema 解码并校验实际 unsigned bytes，核对网络、创世、chainID、规则和签名账户；按真实当前状态取得并校验模拟证据。可信确认界面须依据这些字节独立生成完整详情，展示网络、收款人、资产、金额、费用、合约/交易用途、授权与风险范围，然后取得本笔明确用户动作。上述准备器、schema、模拟与界面均尚未实现或验收。

`confirm()` 只是调用方报告动作后发放本实例的一个许可。调用模块本身不能证明用户真实看过或点击，更不证明模拟成功或链事实可信。集成时必须只把 `confirm` 和 `consume` 留给可信钱包 UI/执行边界；Agent 只提交不可信准备请求，不得获取本实例的方法或 handles。若给模型或任意第三方代码整个 session，它能自行调用公开方法，该部署不符合授权边界。本模块不是同一个 JavaScript realm 中任意恶意代码的沙箱。

`displayBindingBytes`、`simulationBindingBytes` 和 `accountContextBytes` 是不透明的、有界、非空 canonical carriers。模块把它们与原始 unsigned bytes 一起复制并逐字节比较；它不解码、认证这些证据，也没有临时创造转账、签名账户、nonce、模拟或展示 schema。账户载体将由集中冻结的 schema 完整涵盖账户标识、签名身份与相关 nonce/代际/账户状态。仅传入一个自然语言解释或未经校验的 digest 不能满足可信准备器的前置。

## API 与状态转换

工厂 `createAuthorizationSession(limits, readMonotonicMs)` 创建独立 closure 和私有 WeakMap，初始处于后台。可信宿主通过 `setForeground(true)` 开始准备；时间来源必须是本实例生命周期内可信的单调经过时间，按整数毫秒提供，不能直接用可回拨系统时钟或模型提供时间。

| 操作                               | 输入与结果                                                           | 失败和失效边界                                                                         |
| ---------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `review(prepared)`                 | 复制一笔准备内容，发放 opaque review；替换既有 review/permit         | 每次新的准备尝试先使旧授权失效；空 bytes、非法宽度/修订/到期值、预算和时效不符拒绝     |
| `inspect(review)`                  | 为可信 UI 返回完整复制内容                                           | 不产生确认；已失效或到期 review 拒绝                                                   |
| `confirm(review, currentPrepared)` | 校验本实例当前 review 与现有准备内容完全相同，发放一个 opaque permit | 原 review 消费；任一原始字节、证据载体、上下文、修订或到期值改变均拒绝并作废           |
| `consume(permit, currentPrepared)` | 一次尝试后返回该笔完整复制准备内容                                   | 先烧掉 permit，再检查时间和准备内容；成功、失败和输入异常均不能复用。无签名/广播副作用 |
| `invalidate(reason)`               | 准备、账户、网络改变，取消、后台或重置时清除当前 handles             | 不重新发放授权；未知 reason 也先清除后报告错误                                         |
| `setForeground(false)`             | 立即清除当前 handles                                                 | 返回前台不恢复旧授权；宿主必须接入真实生命周期事件                                     |

确认完整绑定：unsigned bytes、networkID、genesisHash、chainID、rulesHash、accountContextBytes、正整数 revision、displayBindingBytes、simulationBindingBytes，以及同一单调时间坐标中的 expiresAtMs。四个标识载体为 32 字节，账户载体保留其未冻结 schema 的完整原始 bytes。这里不执行标识真实性或链规则检查，亦不擅自将语法层全零 chainID 载体认定为协议非法。

所有输入和输出 bytes 均复制。不用 JSON 序列化、模型文字或 hash 相等替代原始字节相等。handles 是冻结的无字段对象，唯一正向权限来自该 closure 的 WeakMap 记录；布尔值、同形对象、对象克隆、原型继承、序列化/恢复结果、另一实例和旧 handles 均不能发放或消费权限。每实例只保留一个有效 review 或 permit，替换/失效时删除旧记录，不维护无限待签许可队列。重启不恢复任何许可。

到期边界为 `now >= expiresAtMs`。每次检查后记录单调时间；时间倒退、非有限、负数、非整数、超出安全整数、回调异常或重入都永久关闭该实例并清除权限。到期后回拨不会使原许可复活。确认和消费在复制现有准备内容后再次检查时效；输入访问或时钟回调期间的生命周期/准备失效也不会发放权限。

新的内容只在调用方告知模块或下一次 `confirm/consume` 校验时可被发现。准备器修改、账户/网络切换、取消及生命周期事件必须立刻调用失效入口，不能认为模块自动观察外部状态。广播超时重试应先查询原交易并重用已签名交易；此候选不实现该流程，也不以一个旧 permit 授权下一笔或重新签名。

## 资源与输入边界

默认本地工作预算为 unsigned 65,536 bytes、display 与 simulation 各 65,536 bytes、account context 1,024 bytes、最大确认存活 120,000 ms。预算必须是正安全整数且只能收紧；这些值是本候选内存/工作限制，不是已冻结网络参数、交易尺寸或交易有效期。完整协议和宿主预算冻结时仍需协调。

分配前预检全部载体和标量；prepared、context 和 limits 只接受普通或 null-prototype 对象的 own data 属性，逐项读取固定字段描述一次，拒绝 accessor 并且不执行 getter。使用 intrinsic typed-array length，不接受覆盖 `.length` 的预算绕过。拒绝 SharedArrayBuffer、可变长度 ArrayBuffer 和 detached/空载体，防止跨 worker 或复制前扩张；普通 Uint8Array/Buffer 有界输入复制为普通 Uint8Array。描述器 Proxy 或时钟回调导致的生命周期/准备变化由 epoch 防复活；当前调用期间不支持任意外部并发修改输入或全局 JavaScript intrinsic 篡改。错误仅携带固定 code，不包含交易内容、账户、证据或回调错误文本。

## 验证与未完成项

测试文件 `tests/wallet-authorization.test.cjs` 使用当前 `tsconfig.shared.json` 的 shared 编译产物，不引入依赖。公开不透明测试 bytes 仅用于绑定/复制事实，未生成真实交易或成功模拟。验证范围包括完整载体逐项变更、一次消费、跨实例/伪造/序列化 handles、后台/取消/重置/替换、输入复制与异常、预算/整数/宽度、时间回拨/到期/重入和重试权限隔离。实际命令、退出码和源码摘要由本批根证据集中记录，不把测试声明当作已运行结果。

尚未完成：F3/F6/F8 完整 unsigned/account/display/simulation schema 与网络认证、交易准备器、资金守恒/费用/nonce、真实设备用户动作、防遮盖/读屏确认、原生安全存储/签名/生物认证、生命周期真实接入、签名后原子记录/广播与查询恢复、wallet/admin 共用 APP 接入、Agent 工具隔离、Android/iOS/Hermes 实测、依赖安全及具名专业授权审查。JS scoped unit tests 或独立工程审查不关闭这些门槛，也不代表钱包可执行真实资金交易。
