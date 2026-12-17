# 节点已签状态恢复交付

批次 `NODE-INFRA-SIGNED-STATE-RECOVERY-20261015`，2026-10-15，`ready_for_review`。
节点基础设施角色不变；钱包/Android/全局维护与最终集成归“继续实现钱包资金闭环”。
上一批状态/交接及全部 runtime 原源码已保存到本批 `source-before/`，旧运行证据未覆盖。

## 本批解决的问题

上一批只恢复了本地进程启动标记，尚未在实际入口完整恢复账户日志。本批在独立
`native/node-runtime` 中增加**显式开发模式**：原完整已签日志 → 原验签与账务重放 →
核对先前已观察日志前缀 → 同一 Pebble 同步记住检查点 → 输出启动 ACK。

账户、累计费用、nonce/generation 全部由旧 accountsignedjournal/accountledger/
accountjournal/accountplan 计算，没有重写签名/账户规则，也没有第二余额库。Pebble
只记前缀身份、revision 和本地状态指纹；日志保持唯一完整开发恢复输入。未认证初态、
固定规则/高度仍为旧候选边界，不是可信链、生产资金、最终回执或阶段/里程碑完成。

精确写路径见本目录上级 status.json：`native/node-runtime/`、节点专属交付目录及本批
独立 `.build` 子目录。原 Pebble/账户/签名模块、钱包、手机/ADB、根配置、全局 current/
SESSION_LOG/manifest/生成视图及版本均未修改。35 个原依赖/参考文件哈希保持不变，
见本批 `protected-source-check.json`。未提交、未改软件版本、未打 tag。

## 实际源码与接口

- `internal/boot/replay.go`：同一 owned Pebble 增加 186 字节检查点；完整格式、CAS、同域、
  单调 revision/文件长、等 revision 完全相等；未知写使本次 Session 停用并禁止写 clean。
- `internal/recovery/config.go`：4 MiB 有界完整本地初态 JSON、网络一致及旧 bootstrap/ledger
  验证。严格规范载体拒绝重复/缺失/未知键、乱序、短数组与尾部；不承载任何秘密。
- `internal/recovery/recovery.go`：直接 Open/Snapshot 旧 signed journal，再用旧纯 bootstrap
  ID 算法求全部恢复状态指纹；只有完整重放和检查点同步均成功才返回 Session。仅有
  Snapshot/Close，没有 Submit、外部 store/verifier 或签名入口，复制包装共享关闭状态。
- `internal/recovery/path_linux.go`：私有 0700 日志目录、真实 0600 单链接日志指纹；检查
  旧文件前缀 SHA256。较高 revision 必须实际延长旧前缀，不能凭“序号更大”接受重写历史。
- `host.go`、CLI：新增可选 `-development-bootstrap` 与首次显式登记参数。加载配置先于
  DB；启动时完整恢复先于 HTTP Serve/ACK，停机先 drain HTTP、关闭 journal，再写 clean。
  恢复失败没有 startup ACK，不制造新账户状态。原只读 API/chain=null/ready503 保持。
- `go.mod/go.sum`：仅此独立模块引用已有 signed/execution/proof 候选，沿用已锁 provider
  版本，未改变根节点依赖或选择生产签名套件。

接口：`recovery.Load/Decode`、`recovery.Open(root, File, enroll, bootSession)`、
`Snapshot/Close`；boot 的 `LoadReplayPoint` 与 `CommitReplayPoint(before, exists, next)`
是本地 owned CAS。exists 不被当作可信结论，实际旧值在 mutex 下重新读取核对。

详细格式、顺序和 CLI 契约见 `native/node-runtime/README.md`。日志固定位于
`<data-dir>/development-account-journal-v1/accounts.log`，检查点位于原 infra-kv-v1。
两个文件的操作不被称为跨文件原子事务：日志有新完整尾而检查点较旧时可严格验证旧前缀
并追平；检查点已记住的日志丢失、缩短或分叉时拒绝启动。

## 实际验证

从仓库根运行本批 `verify.cjs`。每次使用独立 run/构建/WSL目录，保存命令、cwd、
真实退出码、原始 stdout/stderr、执行前源码清单及 ELF hash。实际结果见本批
`validation.json`、`latest-validation.json` 及其指向的 run。

| 要求 | 实现与适用验证 | 实际结果 |
| --- | --- | --- |
| 严格 checkpoint / CAS / 未知写停止 | 新 boot TestReplay 资料消费；独立 186 字节锚点、186 截断前缀/单字节损坏、重算摘要的坏语义、CAS、同域与回退、已写/未写报错两种未知 IO | 4 主测试/10 含子测试 PASS，0失败 |
| 完整开发账户状态恢复 | 直接消费旧独立公开 signed-journal 资料；核对 Scope/Parameters/全部账户/累计费用/revision/本地指纹/权力标记、关闭重开与返回无别名 | 新 recovery 5 主测试/32 含子测试 PASS，0失败 |
| 原历史必须为前缀 | 较短回退、等长有效分叉、更长有效分叉、丢文件、坏尾和外层完全自洽的坏签名均拒绝；有效分叉先由旧库单独打开证明自身有效 | 同一新 recovery 消费者通过，拒绝后原检查点不变 |
| 配置与登记失败边界 | namespace/规则/高度/参数/账户/费用漂移、晚登记/重复登记、严格本地 JSON 负路径 | 同一新 recovery 消费者通过 |
| 实际入口先恢复后 ACK | 恢复关闭/重开完整状态、丢配置不能绕过恢复、坏日志无 ACK、原 HTTP/只读/Host/取消/输出失败生命周期 | host 4 主测试/9 含子测试 PASS，0失败 |
| 真实 CLI 崩溃恢复 | 4 次完整启动 ACK、4 次真实进程拒绝；revision1 登记→合法扩展到2→ACK后SIGKILL→重启仍完整恢复2；回退/有效分叉/丢日志/省略配置均无 ACK | 实际通过，ready503，storageId 保留 |
| 格式、依赖、静态与 Linux 构建 | gofmt空输出、go vet、cache module verify、selected deps、3个 test ELF与CLI、实际 WSL运行 | 本批16条命令全部exit0，Go1.24.6/CGO0/Linux amd64 |

适用合计 13 个主测试、51 个含子测试 PASS，其中包含因 host.go 改动而必要重跑的
3 个旧 host 主测试；旧 crypto/ledger/journal/boot 同版完整套件未重复。新重放消费者
重用旧完整资料是在验证新增组合路径，不把旧组件已有结果重新计为本批完成项。

`testdata/recovery_reference.py` 只读旧公开数据及既有独立 bootstrap/frame 参考，保留
5 条完整状态资料、两条合法竞争历史，另组合一条合法更长分叉及新 checkpoint 字节锚点；
没有读取新 Go 回填期望值，没有生成新密钥/签名，没有改旧向量。4个 CLI ACK/4个拒绝的
原始 JSON 与错误码保存在实际 run 的 linux-actual-cli-recovery.stdout.raw。

实际 Linux 私有目录 `/tmp/superfast-state-recovery-20261015-sK6LEJ` 保留公开数据库及ELF；
全部测试/CLI已退出，无后台节点。Windows未构建/打包，Android与ADB未操作。
race、物理掉电、磁盘满/设备故障均 not_run；注入的未知写测试不冒充真实磁盘故障。

执行前源码清单在 run/execution-source-manifest.json，当前清单在本批 source-manifest.json。
验证后只有 README 说明更新，Go/测试/参考代码未改，不无意义重复同版行为。旧批次
source-manifest/validation 和原失败证据保持原位，没有覆盖为新通过。

## 审查、限制及 P2P 前置

作者自查：完整重放与前缀校验先于 ACK；没有将检查点当余额权威；丢配置无法绕过；
给定网络/namespace/初态绑定不漂移；坏历史不更新检查点；未知 IO 不发布成功或写 clean；
只有复制查询；日志 Close 先于 clean。作者自查不是独立审查，独立工程审查 pending，
具名专业审查 not_run，完整冻结与安全门槛仍未通过。

保留限制：初态/链历史未经认证；本地前缀指纹不能防日志与 Pebble 一起回滚或克隆；
无外部新鲜性、全局 fencing、known HALT、防双签、完整 F7 恢复或正式状态根。首次登记
在检查点落盘前中断且未留下检查点时会保留现场并拒绝后续自动登记，不提供自动清库
或放宽恢复。固定高度/规则候选不支持正式链高度推进。未测磁盘故障/物理掉电及手机宿主。

本批未进入 P2P。下一阶段仍需：

1. 集成者审查及接入 Linux检查/CI；阶段1的磁盘故障、初始化中断/known-HALT等未闭合项
   按集中恢复契约继续完成，不能据 SIGKILL 结果称完整恢复已验收。
2. 在现有 contextstream/Borsh 上集中闭合 HELLO/AUTH、双方完整 transcript、协议范围、
   Ed25519网络身份持久化/PeerID、重放/密钥更新和有界队列线格式。保留 QUIC优先/TCP备选、
   ALPN与网络/创世隔离，不以 JSON 对等消息或未认证 TCP 代替已确认要求。
3. 区块/快照同步必须先有完整可信锚、区块/状态承诺与 HotStuff-2最终性验证契约；固定
   给定账户日志不是已确认链。所有前置满足后才能激活真实连接/同步，不导入旧slot/深度最终性。

## 精确全局请求与交接状态

仅请钱包集成者修改：

- `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`：经审查接入
  Linux node-runtime 新 checkpoint/recovery、受影响 host 和真实 CLI 消费者；实际有编译器
  的 Linux CI 执行适用 race，不恢复 Windows交付。
- `docs/progress/current.json`、`SESSION_LOG.md`、`source-snapshot.json`及生成的
  `NEXT_TASK.md`/`MILESTONES.md`：登记本批有限候选、证据及未完成范围，然后单一sync/check。
  保持 M0.04/完整冻结、安全和阶段依赖，不标生产链、M1/M3或里程碑完成。

本批没有生产 RPC/钱包接口/原资金模块或全局 manifest 的修改。需要协议登记时由集成者
核对候选后统一处理，不能把新本地记录格式标为完整共识协议冻结。

本批接手与收尾只读 handoff:check 均提示 NEXT_TASK 生成视图过期；收尾实际 exit1及
原始 stderr在本批 closing-handoff-check.*。没有全局sync，也不把旧错误掩盖为通过。

## 用户新增钱包要求的转交

用户在本对话明确说聊天框语音“用API吧”，并上传 AI服务设置页真机照片指出“样式和
操作也不统一啊”。用户随后明确授权“发给钱包对话处理”。已通过 send_message_to_thread
实际转交给“继续实现钱包资金闭环”（01a13f4c-176f-7152-b95d-2e78c43219cb）：API语音转
文字、统一独立钱包设置页与黑底荧光绿 Agent 首页的样式/操作，并提供原照片路径。
这仅记录用户要求已转交，不宣称钱包修复完成；节点角色未改钱包或操作手机。
