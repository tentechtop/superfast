# Android 钱包模拟器证据独立工程核对

日期：2026-10-12。状态：`reviewed`，有限证据分项未发现必须修补的误报；M0.03 与完整钱包仍未完成。审查只读已有文件及本地 APK 摘要；审查者未调用 ADB、未操作模拟器、未修改源码/契约/全局状态。本文不是读屏、真实手机、资金业务或专业安全批准。

## 1. 证据与包范围

- [命令记录](commands.json)、[宿主运行响应](host-runtime.json)。命令时间为 ISO UTC；界面的查询时间按模拟器显示保留，不把其时区自行认定为本地 Asia/Shanghai。
- [构建 receipt](../../../../.build/releases/superfast-wallet-0.0.1-preview-x86_64.apk.json) 与本批 [原样副本](build-receipt.json) 字节摘要一致：`com.superfastwallet.preview` / `0.0.1-preview`，x86_64，公开 Android debug 签名，仅 preview。receipt 的包结构/源映射检查范围不等于安装或设备验收，旧 `installation/deviceValidation=not_run` 保留构建时含义，本次安装另外登记。
- [initial-actions.json](initial-actions.json) 保存包核验退出码 0、实际 install Success、解析/启动组件、初始采集及安装摘要输出。[verification.json](verification.json) 将安装与本次状态分项分别登记。审查者独立读取本地待安装 APK 和已拉取的 `.build/emulator-installed-wallet.apk`：两者均 17731037 bytes、SHA256 `72c1a40b83d1fdd81610b5084d084acdd630253c48844b42f5fa250f29121a5e`，与 receipt 一致；未重新操作设备。
- 已有命令记录明确选择 `emulator-5554`；读取到的 ABI 为 `x86_64,arm64-v8a`，SDK 为 `36`，当时 font_scale 为 `1.0`。这是该模拟器的证据，不推广为 arm64 真机、其他 Android 版本或 iOS 验收。

## 2. 当前状态核对

| 场景       | 已有证据支持的结论                                                                                                                                                          | 范围与保留项                                                                                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| initial    | [XML](initial.xml) / [截图](initial.png) 显示资产、可用、质押为 `—`，尚未创建/导入钱包；地址未填时连接按钮 disabled；AI 尚未配置                                            | 未把未知金额显示为 0；不证明钱包创建、密钥、AI、资产或交易服务已实现。初始安装/启动/采集过程另由 initial-actions 保留                                                                     |
| connected  | [XML](connected.xml) 显示 `http://127.0.0.1:19100`、软件 `0.0.1-dev`、`windows / amd64`、进程 `116648`、uptime `13336296 ms`、查询 `19:20:44`；链尚未初始化、不具备交易服务 | [host-runtime](host-runtime.json) 的版本/平台/PID一致，uptime稍后为 `13377361`；这与真实只读进程查询相符。UI不显示完整 instanceId，不能据此称密码学节点身份认证、钱包绑定或管理授权已通过 |
| expired    | [XML](expired.xml) 明确“运行快照已过期 · 需重新查询”，并说明历史快照不代表当前；仍保留 connected 的 PID/uptime/查询时间                                                     | 已支持过期状态不冒充当前数据；不证明所有计时、挂起或时间跳变边界                                                                                                                          |
| refreshed  | [XML](refreshed.xml) 在新连接操作后恢复运行快照，uptime更新为 `13379511 ms`，查询时间更新为 `19:21:28`，PID不变                                                             | 支持一次手动刷新取到同一进程更新数据；不推广为持续健康监测或链同步                                                                                                                        |
| foreground | [commands](commands.json) 有 HOME 后 `am start` 拉回现有任务；[XML](foreground.xml) 明确离开前台/工作区导致过期，uptime/查询时间仍为 refreshed 的旧值                       | 此次返回前台未产生可见自动刷新；XML与操作记录不能单独证明后台完全没有请求。此钱包场景不验收 admin 两工作区切换                                                                            |

宿主响应的 `chain=null`，`capabilities.ledger/consensus/transactions/admin` 全为 false。连接 UI 与资产未知/未建钱包文案保持此范围；不存在账户余额、最终确认、转账、质押、共识或管理登录的验收证据。

`foreground.png` 中有模拟器输入法浮栏遮挡部分 UI，不据此登记无遮挡视觉通过。最终 [final-connected.png](final-connected.png) 已无该浮栏，独立目视与 [XML](final-connected.xml) 一致，显示同一 PID 与较新查询 `19:27:47` / uptime `13759187 ms`。XML 中一些底部节点超出/裁剪到当前视口；能够找到 text 不等于当时完整可见，也不证明完整软键盘或读屏可访问。

## 3. 补充场景的已有证据

| 场景      | 已有证据支持的结论                                                                                                                                                                                          | 范围与保留项                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| clear     | [cleared.xml](cleared.xml) 保留原节点地址，但不再展示旧 PID/uptime/查询时间，状态为尚未连接，清除按钮消失                                                                                                   | 支持一次清除快照；不是清除钱包密钥或账户的资金操作                                                                                     |
| invalid   | [invalid-endpoint.xml](invalid-endpoint.xml) 中 `not-a-url` 查询后显示“请输入完整的节点地址”，不展示旧成功快照                                                                                              | 支持一个非法地址输入；不代表全部 URL、TLS、域名和恶意节点入口已验收                                                                    |
| error     | [unavailable.xml](unavailable.xml) 使用 `http://127.0.0.1:19101` 后显示“无法连接节点，请检查地址和运行状态”，不展示旧成功数据                                                                               | 支持一次连接失败展示；不从错误文案推导失败的精确网络层原因                                                                             |
| cancel    | [cancel-active.xml](cancel-active.xml) 尚在查询，连接按钮 disabled、取消 enabled；[cancel-verified.xml](cancel-verified.xml) 与 [cancel-after-release.xml](cancel-after-release.xml) 恢复未连接、无运行快照 | 第二轮命令与 [delay-server.json](delay-server.json) 对应仍待响应时取消；fixture 为托管延迟响应，不是节点，也不证明实际节点超时或链能力 |
| largefont | [font-130-top](font-130-top.png) / [XML](font-130-top.xml) 保持顶部未知资产；滚动后的 [font-130-bottom](font-130-bottom.png) / [XML](font-130-bottom.xml) 可见节点输入/按钮、未连接状态与 AI 未配置提示     | font_scale=1.3 下未连接空页的有限观测；不覆盖长金额、已连接长状态、长地址、签名确认页、TalkBack 或其他字号/屏幕                        |

取消第二轮的 `/v1/runtime` 请求为 `19:24:38.900Z`，`cancel-active` 采集结束于 `19:24:41.566Z`，取消 tap 从 `19:24:41.578Z` 开始，服务在 `19:24:41.719Z` 记录 `response_closed(writableEnded=false)`；之后 `release_attempt(destroyed=true)`，界面保持未连接。审查保留原 ISO 字符串重新计算为 2819 ms，小于 5 秒 timeout。该顺序支持一次有效进行中取消；release 时连接已销毁，fixture 没有成功交付迟响应，不能扩大为成功迟交付后的全部竞争通过。第一轮请求 `19:23:42.992Z` 在 `19:23:47.995Z` 已关闭，首次取消 tap 为 `19:23:57.373Z`，不能单独用首次 `cancelled/after-release` 图宣称取消了仍进行的请求。

命令记录显示 font_scale 已从 `1.0` 改为 `1.3` 后恢复 `1.0`，恢复后的 `settings get` 实际返回 `1.0`；[font-restored.xml](font-restored.xml) 对应初始未连接页。字体变化后的页面地址为空，不能用这组图宣称配置变化/进程重建后地址持久化已经验收。日志仅按 PID `4361`、`ReactNativeJS:E/AndroidRuntime:E` 查询为空，支持这一过滤窗口没有对应错误，不证明所有日志/旧 PID/系统服务无错误。

## 4. 证据一致性与资源收尾

独立只读复核得到：11/11 当前源码 UTF8-LF SHA256 与 receipt/verification 对应摘要一致；13/13 XML 能解析，记录的 includes/excludes 均满足；118/118 连续命令退出码为 0，参数均先以 `-s emulator-5554` 限定目标。XML 字符串断言只证明指定文本，不能扩展为完整视觉/可访问性、密码学身份认证或全部生命周期逻辑。

[resources.json](resources.json) 记录恢复 font_scale=1.0、fixture PID105384 已不存在、19102监听为0、服务器会话退出码0、测试 reverse19102已移除；[delay-server.json](delay-server.json) 有 `/shutdown` 与 `stopped`。连续命令的字体读回与转发列表相符，保留原只读节点 PID116648、钱包 PID4361 和19100转发。资源“退出”只指新增延迟服务及其测试转发，模拟器、钱包与既有节点按计划保留，没有把它们误称全部关闭。审查者未重新查询运行设备或启动/终止任何进程。

已只读核对 [主记录](../wallet-emulator-2026-10-12.md)、[目录说明](README.md) 与原始记录，未发现必须修补的范围误报。第一次取消超时、destroyed release 并非成功迟交付、字体重建后地址为空、未声明后台绝对零请求、未完成钱包资金和专业验收均明确保留。

## 5. 最终范围与未完成

本批支持该 Android36 x86_64 模拟器上钱包 preview 的安装、未知资产/AI状态、真实只读运行连接、快照过期/手动刷新/前后台失效、清除、一个非法/不可达地址、一次受控进行中取消和空页 font1.3 滚动观察。完整软键盘、TalkBack 实际朗读、配置重建后地址持久化、成功迟交付竞争、长金额/已连接长状态、长期压力、其他 Android/iOS、管理端模拟器、账户创建/导入/安全存储/签名/转账及 AI 配置仍未验收。

当前 `chain=null` 与能力 false 不改变；模型或截图不补出账本、P2P、创世链、共识、资金或授权。Windows 构建/打包/工具链安装保持取消。本审查只新写并固定此 review.md，不修改源码、契约或全局计划，也不提升 M0.03、完整移动产品或专业门槛。
