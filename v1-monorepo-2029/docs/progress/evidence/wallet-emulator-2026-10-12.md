# M0.03：Android 模拟器钱包只读连接验证

日期：2026-10-12（Asia/Shanghai）；批次 `WALLET-EMULATOR-20261012`。用户启动模拟器并明确要求在其中测试钱包，随后确认已允许 USB 调试。此前实体手机输入拒绝没有被重试；所有本批 ADB 动作均显式限定 `emulator-5554`。本批有限原生分项通过，M0.03 仍 in_progress，钱包资金业务及完整移动验收未完成。

## 实际环境与安装

- Android 16 / SDK 36，`sdk_gphone64_x86_64`，ABI `x86_64,arm64-v8a`，1344×2992 / density 480。只安装钱包，未扩大到管理端。
- 既有 `superfast-wallet-0.0.1-preview-x86_64.apk`：17731037 字节，SHA256 `72c1a40b83d1fdd81610b5084d084acdd630253c48844b42f5fa250f29121a5e`；公开 Android debug 签名，仅 preview。
- 先实际执行 `scripts/verify-android-preview.ps1 -Product wallet -Architectures x86_64 -RequireSourceFreshness`，package/signature/Hermes/ABI/网络策略/11 项源码新鲜度通过，随后 `adb -s emulator-5554 install -r` 返回 Success。
- 实际解析启动组件为 `com.superfastwallet.preview/com.superfastwallet.MainActivity`。从包管理器实际返回的安装路径拉取 `base.apk`，摘要与待安装 APK 相同；没有用构建成功替代安装验证。
- 构建时 [receipt 副本](wallet-emulator-2026-10-12/build-receipt.json) 的旧 installation=not_run 保留历史含义；本次实际安装另记于 [verification.json](wallet-emulator-2026-10-12/verification.json)。[初期命令记录](wallet-emulator-2026-10-12/initial-actions.json)、[连续 ADB 命令及退出码](wallet-emulator-2026-10-12/commands.json) 保存真实操作。

## 本次观察与核对

| 分项            | 实际结果与边界                                                                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 首屏/未知状态   | 资产、可用和质押均显示 `—`，未创建/导入钱包，AI 尚未配置；未加入演示资金                                                                                                                                  |
| 输入/真实连接   | 可由 ADB 输入 `http://127.0.0.1:19100` 并点击连接；通过 emulator reverse 19100 查询既有真实只读进程                                                                                                       |
| 真实身份        | 页面软件 0.0.1-dev、windows/amd64、PID 116648 与 [host-runtime.json](wallet-emulator-2026-10-12/host-runtime.json) 一致；instanceId 为 `d7b93079ad33b94514f02c3e0ebcfbc66724d6b662bc7c47e57d47a93c917749` |
| 能力边界        | host 的 chain=null、ledger/consensus/transactions/admin=false；页面明确“链尚未初始化”“不具备交易服务”                                                                                                     |
| 过期与刷新      | 旧查询 19:20:44 / uptime 13336296ms 在采集 19:21:26 时显示过期；手动刷新变为 19:21:28 / uptime 13379511ms。未把该间隔当作精确 15 秒定时器测量                                                             |
| 前后台          | 刷新后 HOME→重新启动活动，页面保留该历史查询并明确离开前台后失效；没有可见自动刷新，不据此断言后台绝对零 HTTP 请求                                                                                        |
| 清除            | 保留节点地址，删除进程快照并恢复“尚未连接节点”                                                                                                                                                            |
| 取消            | 第二轮本地延迟 fixture 请求 19:24:38.900，先采集活跃取消按钮再点击；连接于 19:24:41.719 关闭，2819ms 小于 5 秒 timeout。取消后和 release 后均未出现快照                                                   |
| 非法地址/不可达 | `not-a-url` 提示完整地址；无服务的 loopback 19101 提示检查地址及运行状态，均未出现旧进程快照                                                                                                              |
| 大字号/滚动     | font_scale 1.3 的空状态首页资产、输入/按钮及滚动底部 AI 提示可读；未覆盖长金额、已连接长状态、交易确认或读屏。配置变化后地址为空，配置重建后的持久化未验收                                                |
| 恢复与资源      | font_scale 恢复实际读到 1.0，地址恢复 19100并重新连接；fixture PID105384/session24003已退出，19102监听为0、reverse19102已移除，保留19100与钱包界面                                                        |

首次尝试取消时采集/操作间隔已超过 5 秒，fixture 在点击前超时关闭，不能作为活跃取消通过证据。原始 connecting/cancelled/after-release 文件保留；第二轮 `cancel-active`/`cancel-verified`/`cancel-after-release` 与请求日志单独证明上述有限结果。fixture 只暂存 host 只读 JSON，不是节点；release 时响应已 destroyed，未测试原生层成功迟交付后的所有竞争，既有 SDK 分项另有历史证据。

原生 13 项 XML 断言、11 源摘要与安装摘要全部核对通过，见 [verification.json](wallet-emulator-2026-10-12/verification.json)。ADB 记录中的每个命令退出码为0。初期仅观测到当前 IME 浮动手写工具栏，连接按钮仍可操作；完整停靠软键盘遮挡测试未运行。最终连接截图已关闭浮栏，见 [final-connected.png](wallet-emulator-2026-10-12/final-connected.png)。仅按钱包 PID4361 和 ReactNativeJS/AndroidRuntime error tag 查询的日志为空，不代表全系统或长期无错误。

## 审查、源码与未完成

独立工程审查只读本次 XML/截图、连续命令、安装及 host/fixture 记录，见 [review.md](wallet-emulator-2026-10-12/review.md)。审查不代替安全或专业批准。此批未修改 Go 节点、RN 钱包业务、UI 风格、锁文件或依赖，也未重新构建 APK；11 项 UI/SDK 摘要仍与已安装 bundle 绑定。

用户随后质疑节点目录缺少代码。实际 `superfas-node` 只有 5 个 Go 文件（含测试和生成代码），提供启动、HTTP 与进程状态；账本、数据库、P2P、创世链、共识出块及账户交易尚未实现。根目录 `tests/models/consensus/` 的 SafetyCore/Recovery/Handoff 是独立验证模型，不能称为可运行区块链实现。本轮并行 F1-Handoff 的结果另有 [主证据](f1-handoff-2026-10-12.md)，不计入钱包资金功能。

账户创建/导入、安全存储、自托管签名、转账、AI 配置/模型/思考程度、管理端模拟器测试、TalkBack实际朗读、其他 Android/iOS 与手机节点宿主均未通过。完整 F1–F8 冻结与安全前置继续适用；Windows 构建、打包和工具链安装保持取消。后续推进核心协议与钱包真实业务，不再将页面或 preview 当作完整产品。

开始/最终 Git HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`，既有 dirty/untracked 保留，无提交/远程 CI。本次临时服务器退出证据见 [resources.json](wallet-emulator-2026-10-12/resources.json) 和 [delay-server.json](wallet-emulator-2026-10-12/delay-server.json)。收尾 current/SESSION_LOG 与 handoff:sync/check 的实际结果由根追加。

独立review最终核对已安装摘要、11源、13XML和118条只作用于emulator-5554的ADB命令、32links及限定格式通过；review LF SHA256 `3594d0669663e151eeaa7cb23b8ab3a00f7f2a63284d6b534b826d52af4dbefa`。没有必须修补的范围误报；E-WALLET-EMULATOR/REVIEW追加current，M0.03仍in_progress，会话WALLET-EMULATOR-20261012已追加。全局一致性/交接原始结果由根继续保存。

格式核对纠正：上段的旧 review 摘要对应当时原稿，默认 Prettier 被 `.prettierignore` 的 `docs/` / `**/*.md` 跳过，exit0不能算实际格式通过。根使用空 ignore 的首轮强制检查真实 exit1，52个链接全通过；失败保存于 [closing-initial-failed.json](wallet-emulator-2026-10-12/closing-initial-failed.json)。审查者原样保留 [review-initial.md](wallet-emulator-2026-10-12/review-initial.md)，只调整两张表格的 padding/separator，经强制 write/check 实际 exit0、内容等价，未重跑功能或模型。当前 review LF SHA256 为 `6c6bdbe2f3950f9b47c9d2e3b52bfb1ef3f2f93e90364faf5ae47ca0738d90c1`；原失败记录不删。最终新文档检查另见 [closing-checks.json](wallet-emulator-2026-10-12/closing-checks.json)。

实际 `npm run handoff:sync/check` 已 exit0，240源码文件无漂移，摘要 `6f0213900092f9dce7a38c34ea5fdce9c22bcd2568ea57cf22f8ef491eccb31c`，原始结果见 [共享根交接记录](consensus-handoff-2026-10-12/handoff-closing.json)；本批资金、全移动、安全与发行状态未提升。
