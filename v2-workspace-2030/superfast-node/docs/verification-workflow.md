# 隔离验收与证据记录

工具只接受本工程 `tmp/superfast-stage-*` 的新隔离链，不操作原工程、旧链、手机、FRP 或公网服务。性能窗口内不要运行并行编译、重测试或故障操作。

`quality.ps1` 在任何结果文件写入前独占 `tmp/quality/quality-run.lock`，并发调用立即拒绝，避免两轮覆盖同一个 JSONL/汇总。锁随进程关闭释放，空锁文件无需删除。失败事件流只作失败诊断；修复后必须重新完整运行质量入口，再生成本轮公开证据。离线延迟 profile 和 native block 基准在其他编译/重测试结束后独立运行。

## 四节点同时停止后的恢复

先完成新 stage 的转账和合约验收，保持四节点都在运行；再执行：

```powershell
$stageRoot = '<本工程 tmp/superfast-stage-* 的绝对路径>'
# 只检查目录、现存配置、账本路径、回环绑定、端口和二进制哈希；不查询或操作进程。
.\tools\stage_restart.ps1 -Root $stageRoot -ValidateOnly
# 真正全停并重新启动相同的四个 stage 进程。
.\tools\stage_restart.ps1 -Root $stageRoot
```

工具先核对 manifest 的链 ID、四个临时身份、配置和已登记 PID。仅允许直接位于本项目 `tmp` 下的 stage；拒绝路径穿越、链接/目录连接、共用账本、外部 RPC、端口重用及二进制哈希变化。启停委托给 `stage_hotstuff2.ps1`，保留其可执行文件、配置和 PID 所有权校验。

停机前保存四节点共有的最终区块，以及默认各 3 笔原生转账和合约交易的首、中、尾样本。保存样本所在区块的 blockhash、状态根、回执根、交易根和交易顺序，保存完整交易 RPC 内容及认证回执的 SHA-256 指纹。通过 `-TransactionSamplesPerKind 1..32` 调整每类数量。

确认四进程全部退出、隔离 TCP 端口释放之后，才重新启动四节点。工具要求四个节点都超过原锚点至少 4 块，并在共同的新最终区块上达成相同承诺；随后逐节点核对原锚点、历史区块和交易/回执指纹。默认恢复限时 120 秒，可用 `-RecoveryTimeoutSeconds 10..300` 调整。

结果写入该 stage 的 `restart-report.json`。这是已有最终历史锚点及抽样回执的恢复验证，不是每个数据库字节的穷尽比较，也不把恢复时间计入之前已结束的性能窗口。

如果出现失败，报告保持 `complete=false`；工具尽力重新启动本次 stage 中已停止的所属进程，但不会杀死不匹配 PID 或占用端口的其他服务，也不会把恢复尝试标记为健康验收通过。已有报告一律拒绝覆盖；保留失败现场，用新准备的 stage 重新验收。`-ValidateOnly` 不生成报告。

## 可选资源采样与全新观察节点同步

```powershell
# 四节点稳定运行时做只读采样；可与性能监测同时运行。
.\tools\stage_resources.ps1 -Root $stageRoot -DurationSeconds 90 -SampleSeconds 3
# ERC-20 使用独立临时 program/realm，可与主模板业务验收分别运行。
tmp/hotstuff2-offline-build/stagenet.exe -mode erc20 -root $stageRoot
# 等资源与性能窗口都结束，完成故障、全停重启、管理服务和历史回执核对后，才运行同步验收。
.\tools\stage_sync.ps1 -Root $stageRoot -MinimumHeight 1000
```

这些是顺序说明，不应把第一条同步阻塞命令误认为已经与性能监测并行。实际并行执行时，必须等两个只读窗口都完成之后，再注入任何故障或启停进程。同步脚本自身包含工具编译，不应在性能窗口内启动。

资源报告 `resources-report.json` 可选；一旦存在，就必须 `complete=true`、链 ID 一致、起止时间完整，且在故障、全停重启、管理服务及同步流程开始之前完成。`initial` 和 `summary` 必须各含节点 1–4，所有采样轮也必须各含这四个节点。进程 PID 不得相同，每节点 `gomaxprocs=8`，最终高度和单调时间不得回退。

CPU 使用每节点自己的 `elapsed_seconds`、`interval_seconds` 和 `cpu_seconds_delta`，不要求同轮四个采样时刻相同；逐项复算 `cpu_percent_of_8`，汇总按 CPU 增量之和 / 时间间隔之和 / 8 加权，拒绝使用百分比的简单平均。校验样本数、内存峰值、加权 CPU、逻辑文件总长及增长量；压缩造成的负增长允许保留。逻辑文件长度不是磁盘分配扇区，也不是累计写入流量。

8 CPU / 16 GiB 是**单节点**目标。四个本机进程使用独立 Go 软限制，例如各 `GOMEMLIMIT=10GiB` 合计 40 GiB，不能称为整机受限 16 GiB。记录逐节点的 RSS/私有提交峰值及 Go 软限制，并明确不构成专用 8 核 / 16 GiB 硬件验收。采样完整通过不自动等于达到资源目标；Go 内存限制也不是进程 RSS 硬上限。

`sync-report.json` 和 `sync-stopped.json` 必须成对提供；同步使用 `success=true`，不是 `complete`。记录器只读交叉核对 `sync-observer.json`、`sync-started.json` 及 node5 配置：观察节点必须为本 stage 的全新第 5 个身份、初始高度 0、启动前目录不存在、回环端口不重叠，且禁止验证、共识投票与自动注册。

同步起止顺序必须为：observer 准备 → 启动前时间戳 → 追平 → 历史/应用样本核对完成 → observer 与 stage 停止流程 → 最终所有进程和端口核验。记录器校验相同链/创世/协议身份，固定最终目标高度与 slot，首/中/目标区块的状态根、回执根、交易根等承诺、既有签名交易样本，以及耗时和速率算术。存在 ERC-20 应用输入时，还核对其 realm/程序/合约标识和相应交易样本。

`sync-stopped.json` 当前只有 `stopped_at`，没有独立链 ID 或端口释放证明，因此不能单独当作停止验收。最终 `stopped.json` 的 `checked_at` 必须晚于它，并由调用方重新确认本次四个验证节点、observer 第 5 节点及全部隔离端口均已退出/释放；不能沿用同步前的停止结果。同步流程最后会停止整组 stage，应放在仍需四节点在线的其他验收之后。

已有 `sync-started.json` 却没有完整成对报告，或任一可选报告标记失败，均拒绝发布。`million_blocks_measured` 必须为 false；小样本线性外推只记录为估算，不作为百万块实测结果。两个新增报告及资源报告纳入固定公开白名单和 SHA-256，观察节点配置、身份种子、进程配置和原始日志仍不复制。

存在 `erc20-report.json` 时可选独立发布，并作为同步应用校验的依赖证据。记录器要求其链 ID、`complete`、`erc20.complete` 和四节点元数据自验成功，交易均已在四节点最终确认、工具回执自验完成、承诺字段齐全，且递归拒绝 seed、私钥、口令等凭据字段。它与主 `contracts-report.json` 的 program/realm 及交易集合分别记录；ERC-20 工具自验不并入主报告那组交易的独立 Python 回执复核数量。同步报告的 ERC-20 realm 和首/尾交易样本必须与此证据一致。

## 每轮公开证据独立保存

资源、四节点故障、全停重启、管理服务、回执复核及经济检查完成后，运行可选同步验收，停止本次 stage，确认最新 `stopped.json` 中全部本次进程退出和端口释放均为真。完成节点质量、独立 race / 延迟 profile 及管理项目质量检查，再发布记录：

```powershell
python tools/record_verification.py $stageRoot --label 20261017-round3
# 不提供 label 时，使用唯一 stage 链 ID 去掉 superfast-stage- 后的部分。
python tools/record_verification.py $stageRoot
```

选择其中一种命令运行一次即可。证据写入 `docs/verification-<label>/`，同轮说明保存为 `docs/verification-<label>.md`；管理项目使用相同的独立轮次目录。已有节点或管理端目录/同轮 Markdown 均拒绝覆盖，即使属于同一天或上次发布中途失败。

`docs/verification.md` 只是当前入口；更新前将原内容按 SHA-256 归档到同一目录的 `verification-previous-<hash>.md`，保留相对链接。每轮另保存当时的 `refactor-audit.md` 快照和哈希；完成项和剩余项来自快照，避免生成器长期携带旧组件清单。race 汇总列出本轮事件流中实际通过的包名。

公开复制只使用固定白名单：manifest、性能、转账、合约、故障、经济、回执、日志治理、管理验收、结束状态等报告。完整通过的 `restart-report.json`、`resources-report.json`、`erc20-report.json` 和成对的 `sync-report.json` / `sync-stopped.json` 可选收录；存在但未完成则拒绝发布。缺少某项时，记录明确该轮没有对应覆盖。生产输入仅记录路径和 SHA-256；不复制私钥、seed、节点身份配置、配对令牌、会话凭据和原始日志。

记录器重新核对来源提交、来源文件哈希、最终二进制和质量构建哈希，拒绝混用不同链的报告。它不会启动节点，也不会把历史通过记录当成本轮测试。

资源采样按顺序读取四个进程，最后一轮可能跨越截止时刻；每个进程保留独立的单调时间与 CPU 区间，汇总另列最后一轮的时间差。请求的采样总时长必须完成，不能假设四个进程在同一瞬间被读取。采样峰值也不等同于两次采样间的绝对峰值。

## 本轮工具检查

2026-10-17 新工具已通过 PowerShell 语法解析，并对已停止的隔离 stage 运行只读 `-ValidateOnly`。独立临时模拟器验证完整全停/全启路径、6 个交易与 7 个区块指纹、uint64 保留、共同新区块和进度；注入失败后验证不完整报告与恢复尝试。标签/目录/Markdown 冲突和旧入口归档也已回归。资源与同步校验另通过模拟数据检查，包括不等采样时刻、加权 CPU、负压缩增长、篡改峰值、非法身份/投票、错误根、速率、过期停止记录和 ERC-20 样本。模拟器不启动真实链进程；真实四节点结果以相应轮次报告为准。
