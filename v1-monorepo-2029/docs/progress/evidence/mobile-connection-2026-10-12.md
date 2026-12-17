# 移动运行查询快照与工作区生命周期

批次 MOBILE-CONNECTION-LIFECYCLE-20261012，M0.03。适用根 AGENTS 第7.1节、开发计划 M0.03、admin 工作区/真实数据规则及既定 Studio 布局。Windows 交付继续停止。

## 要求与设计

成功查询只证明查询时刻的运行数据，不表示持续在线、链就绪或管理认证。原共享页面成功后永久显示“运行服务可达”，没有快照过期或前后台失效；切换工作区仅隐藏页面，未取消隐藏页面请求。当前仅修复只读运行查询生命周期，不开发链、资金、身份登录或 AI 业务。

SDK 每个 `RuntimeConnection` 实例独立维护查询代际、AbortController、快照与过期计时；不使用全局会话。连接/刷新先撤销旧请求，编辑/断开清除结果；旧请求即使忽略 abort 也不能覆盖新状态。快照15秒后明确标记过期，该值是客户端展示策略而非共识参数，页面始终标明查询时间且不宣称持续服务可达。后台或隐藏工作区立即中断请求、使已有快照失效；返回前台/工作区保留各自地址，用户手动刷新，不自动发起网络请求。卸载释放请求、计时和订阅，React effect 重放使用新的会话实例。

两端使用共享 ConnectionPanel；admin 节点与钱包的地址/快照继续分开，工作区切换不转移会话。工作区按钮提供 tab/selected 语义，加载状态提供 busy 语义，隐藏工作区显式排除可访问性子树。保持布局、配色、安全区与逐笔授权边界。

## 验收与证据

验证取消后的迟到成功/失败、请求替换、快照过期、后台/隐藏取消、返回不自动刷新、卸载资源释放及两个实例隔离；实际 HTTP 查询停止/重连与严格响应错误独立核对。行为测试接入现有共享客户端测试入口。静态、Android 原生构建/包源码新鲜度、已装包/首屏/可访问性属性分别记录；真机输入策略限制不绕过，未做的手动连接/工作区操作/读屏仍未完成。

实现位置：`packages/node-client/src/index.ts` 的 RuntimeConnection；`packages/wallet-ui/src/ConnectionPanel.tsx` 的独立effect会话与AppState；`WalletHome.tsx`、`Button.tsx` 和 `superfast-admin/App.tsx` 的active/标签页与隐藏语义。行为测试为 `tests/runtime-connection.test.cjs`，已由现有 `test:client` glob纳入，未新增依赖。

实际 `npm run test:client` exit0，19/19（15项新会话测试、4项既有回归）。迟到响应和15秒边界采用可控竞态/测试时钟；非法响应、约5秒超时、取消和同址节点停服/重启走真实HTTP/既有节点EXE。既有EXE SHA256为b3936a11875d13755c45497184b5f70dcba5673c8c5831f14832d7c963378cf3，本批未构建Windows。实例/清理/源码摘要及实际日志见 [独立测试结果](mobile-connection-2026-10-12/runtime-connection-results.json) 和 [测试摘要](mobile-connection-2026-10-12/runtime-connection-summary.md)。

类型、lint、格式、模块边界及schema一致性检查通过。独立工程AI审查核对SDK/组件StrictMode清理、AppState/active、迟到响应、过期和工作区隔离；另复审行为测试，指出真实HTTP取消等待无界，已增加12000ms测试期限后完整回归通过。审查不是专业共识、资金或安全批准。

### 当前原生包与设备

通过原有PowerShell/Gradle入口串行正常构建四包，没有Windows构建、混合预取、关闭原生架构或放宽网络/签名门禁。四包均经现有完整verifier与RequireSourceFreshness，Android Hermes98及每产品11份实际工作区源码/字节码对应通过。结果/摘要见 [四包结果](mobile-connection-2026-10-12/package-results.json)，对应四份receipt和package-check、四份真实构建log保存在同目录。构建receipt的安装字段保持not_run，设备证据单独记。

| 产品 / ABI | 当前 APK SHA256 |
| --- | --- |
| 钱包 / arm64-v8a | `3aaeaeec571268dc450446cfe6dac8db591d3914e3691f3796d0fc1c0f535636` |
| 钱包 / x86_64 | `72c1a40b83d1fdd81610b5084d084acdd630253c48844b42f5fa250f29121a5e` |
| 管理端 / arm64-v8a | `1f4878c82138841f71d5e826de830a7c77afc98c90c02357dd7e5fa133333b1b` |
| 管理端 / x86_64 | `fc1d5e41c99ca591ce5801395cedd825b984878b9802af773c786dc04ce07394` |

Xiaomi2211133C/Android16/arm64两端install Success，读取已装base.apk的SHA256与新包一致，分别启动自己已解析的MainActivity；钱包PID13994、管理PID14664。先核对自己APP前台及非锁屏后读取UI XML，无tap/text/keyevent/解锁输入。首屏均为真实尚未连接；admin可点击原生tab为节点selected=true、钱包selected=false，默认节点页无钱包内容节点，不能据此宣称切页或TalkBack实操通过。证据见 [钱包设备](mobile-connection-2026-10-12/wallet-device-smoke.json)、[管理设备](mobile-connection-2026-10-12/admin-device-smoke.json) 及 [隐藏工作区](mobile-connection-2026-10-12/admin-hidden-workspace.json)。

辅助验证的两次失败保留：钱包初次启动用了applicationId相对.MainActivity，但preview命名空间不同；改为解析自有launcher组件后通过。admin初次标签匹配同时找到可点击tab与其文本子节点，检查拒绝；改为核对可点击节点后通过。没有捕获其他APP或绕过手机输入策略。失败说明为两个device-failure.log。

### 资源、后续与覆盖边界

[资源记录](mobile-connection-2026-10-12/runtime-resources.json)确认既有节点PID116648/instanceId d7b93079ad33b94514f02c3e0ebcfbc66724d6b662bc7c47e57d47a93c917749、runtime/live=200/ready=503，链null和能力false；USB reverse19100保留。测试代理持有的临时节点全部退出，四构建与设备检查均结束。新包的手机连接/取消/真实15秒过期/原生AppState/切页/大字号/旋转/TalkBack、旧Android/x86实机/iOS/完整材质仍未验收；基础测试不代表完整移动、安全、协议冻结或业务通过。

收尾静态、链接、状态与handoff实际结果见 [closing-checks.json](mobile-connection-2026-10-12/closing-checks.json)。M0.03继续in_progress；没有重跑含Windows node build的总入口，改动适用检查分别实跑且不改变其他门槛结论。
