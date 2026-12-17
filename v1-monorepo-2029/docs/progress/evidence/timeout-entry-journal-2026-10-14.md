# F1/F7：真实 TC 与本地单调 floor 耐久组合

2026-10-14，`F1-F7-TIMEOUT-JOURNAL-20261014`，M0.04。新隔离 Go 模块在完整给定集合上验证全部 PoP、TC 的原始 EXIT 共同 BLS 签名和严格全分母权重，随后真实追加日志并发布单调 floor；Open 全文件重新验签并检查严格递增。**给定历史/注册/权益仍未认证；floor 记录不等于完整 view 入口、本机 EXIT、锁、签票或链最终性。** main 仍只读，钱包转账与 PoS 尚未闭环。

## 源码与边界

实现是 `tests/protocol/timeout-journal-candidate`，复用旧 contextbinding、certwire、quorumbitmap、BLS verifier 和 Linux durablelog。全表 ID、KeyID、canonical PK 分别去重；分母包含未签名/离线的全部给定权重。完整七字段、purpose、固定 suite/version、规范位图及真正密码学匹配缺一不可。不存在外部“已验证”布尔、替换 verifier/store 或接受任意 floor 的生产入口。

Bootstrap 固定为 `SFCTBOOT`、格式/套件、namespace、Context200、规范排序全表；总长 `248+240*N`，完整 SHA256 作为 JournalID。新 payload 是 `SFCTAPP1`、version、target、长度与完整 TC，`22+TC`；不使用 JSON、命题 hash 或自己签过 EXIT 的声明代替证明。target 必须等于证书字段并严格增大，未知尾/假证明/非递增整 Open 拒绝，不发布有效前缀。

单次 Append 前预构造状态、完整 frame 和预期记录 digest；ACK sequence/payload/digest 全相等后一次发布。只有精确已知 pre-I/O ErrLimits 保持可用，其余未知结果或错关联 poison 所有共享副本。旧 Receipt.Payload accessor 仍在 ACK 后做有界复制，不能声称整个路径绝无分配、所有故障切点或物理断电已覆盖。MaxMembers4096、MaxRecords256、weight256bits 和 TC844/payload866 是这个隔离工具的本地资源界，不是协议验证者人数上限或经济位宽决定。

没有签名器、own EXIT intent、lockQC1/highQC1/Safe1、STATUS 交接、完整恢复映像、长期可信锚或全局 fencing；也没有高度推进、区块执行、资金接口。Snapshot/Receipt/Replay 是复制观察数据，历史/签票/最终性/资金 flags 恒 false；localDurable 和 cryptographicMatch 只描述这次本地操作与给定集合下的原字节匹配。

## 实际执行及修复

- 一次独立 Python 生成 32 项资料：6 bootstrap、1 完整三次 ACK 历史、17 追加拒绝、8 全文件重开拒绝。既有 py_ecc8、旧公开 TEST scalars1/2 产生 3 个新 EXIT 的 6 个签名；4 个给定旧 PoP 核对。它未读取新 Go、运行旧密码学/模型套件或使用生产秘密。原 corpus 155396 字节，raw SHA256 `e3a60161d0e94d009f7c4cdb1af7aa24c70e3a760c731541ce2f03f9fdf0fb00`，原双流与 WX 快照保留，生成未重跑。12 源/4 个代表性 Python provider 文件与工具 before/after 稳定；不是完整 provider/bytecode 读取追踪。
- 执行前 root 静态发现原稿只核对 Digest getter 成功，没有比较当前 Header/prev/sequence/frame 的预期 SHA。保存原 journal/codec 源后补精确关联与 foreign-header negative，合同及独立期待不变；这不是伪造的原行为失败。旧 opaque receipt 与原 Header138/SFDREC01 格式不改。
- 首次 `validation-first.json` 真正命令 `[0,0,0,0,1]`。default module cache 缺 gnark0.19.2，GOPROXY=off 阻止 lookup；尚未 vet、编译或执行消费者。按既有实际 F2 证据改用 `.build/f2-point-module-cache`，继续 readonly/proxyoff；未下载/安装依赖或工具链。原失败双流不覆盖。
- 使用既有 cache 后首次 native `validation-resume.json` 仍真实失败：**18 PASS / 41 FAIL / 1 helper SKIP**。大量文件测试先遇 LOG_PATH；新测试直接使用 TempDir，没有满足旧 guard 的 caller-owned0700 目录前置。Go1.24.6 本地 testing.go 数字子目录是 Mkdir0777；该首轮没观察实际 numeric mode，不能倒写成0755。子进程打印失败行后 ACK JSON 解析失败，**首次没有 durable ACK，也未执行恢复 SIGKILL**。
- 修复仅 newconsumer：ownedPrivateDir 显式 chmod0700、实际 Lstat/UID 检查与记录，10 个调用替换；保留刻意 chmod0755 的 guard 拒绝。child 非 JSON 输出明确标为未获 ACK。core、合同、事实、全部期望/旧 guard 均不改变，文本差异关联见 [修复审查](timeout-entry-journal-2026-10-14/consumer-fixture-static-review.json)。当前测试 raw SHA256 `56f45dad5610da1ed3999c079946bad1ce991732f5afb3297afb757af5256e13`。
- `validation-affected.json` 12 个命令退出0，只重跑失败范围：6 个完整顶层及其子项 **38 PASS**，UnknownAppend 中两个原失败子项及其父项 **3 PASS**；本次合计 **41 PASS / 0 FAIL / 0 SKIP**。原已通过的 alias/输入负例和4个 private poison negatives 不重复；原18 PASS 与本次41 PASS来自两版本，不能称作当前源码全套新59 PASS。原 parent helper SKIP 不是验收 PASS。
- 本次实际目录日志观察 `0755→0700`、UID=euid=0，只属于修复后运行。child **PID41** 真正 durable ACK 后 SIGKILL，重新 Open 核对完整 TC/floor/file；foreign-header 用真实 oldLog ACK、相同 seq/payload/不同 digest 的 private seam 验错关联/零receipt/共享 poison，是 scripted 关联负例，不是物理 I/O 故障。真实目录改为0755也被拒且不写入，恢复0700不能解除当前实例 poison。
- 修复后 Linux amd64 ELF 为5859505字节，raw SHA256 `6c173087323ee2c95167c79b1a05f8d2d99881311e96bedf604f69069d9e704e`。复制/hash核对后在 Ubuntu-22.04 / kernel6.18.33.2 / UID0 / fs magic ef53 family 实际执行；该 magic不唯一识别ext4，不是Android APP或断电测试。

## 审查、登记与接续

独立 [source-review](timeout-entry-journal-2026-10-14/source-review.json) 记录执行前关联修正及当时 consumer 原哈希；限定的修复桥和最终 [engineering-review](timeout-entry-journal-2026-10-14/engineering-review.json) 关联当前11源、原358源保护、907个所选 go-list provider 元数据、工具/ELF/所有原始流及失败/修复范围。907 是此前 cache 路径的所选元数据加新原始摘要，不是实际编译读取追踪或旧测试执行证明。审查是有限工程范围，professionalApproval=false。

登记为候选0.48.0 / 369 draft，11新增、旧358对象及raw/LF不改；软件0.0.1、M0.04未完成，不标完成里程碑/软件发行或覆盖tag。新Linux CI只执行本模块，远程not_run。原始参考、源码前稿、cache/native失败、限定修复、实际影响项、注册与收尾分别见目录 `start.json`、`reference-generation.json`、`pre-execution-association-finding.json`、`validation-first.json`、`validation-resume.json`、`consumer-failure-assessment.json`、`validation-affected.json`、`registration.json`、`closing.json`。

下一集中完整 F1/F7 锁、STATUS、Safe1、floor/EXIT/签前重核与同一安全映像恢复、历史集合与全消息，再按完整冻结/M1→M2→M3→M4推进真实系统钱包。全阶段、专业审查、原生设备认证及资金授权门槛保持；没有增加 Windows 交付、改变模拟器钱包前台/API配置、安全锁暂缓决定或其他开发者文件。
