# F1/F2：完整七字段上下文协调与给定域绑定

2026-10-14，批次 `F1-F2-CONTEXT-BINDING-20261014`，M0.04。当前 F1 候选 v0.1.2 显式包含完整 chainID，与既有 F2 PREPARE/COMMIT/EXIT 字节布局一致；新增 Go `contextbinding` 组合包。它检查给定七字段相等、COMMIT 对应的完整 PREPARE 和既有命题 ID。**给定上下文未认证；这不是实际共识、签票或最终证明。** 节点入口仍是 runtime-only，钱包转账和 PoS 尚未闭环。

## 实际范围

`C_H=(networkID,chainID,genesisHash,H,rulesDigest_H,setDigest_H,parentHash)`，chainID 使用完整 32 字节 LE256，不能省略、高位截断或默认补零。state/model 规范为 v0.1.2；handoff/recovery、目录、identity 组合说明及现有 dependency bindings 协调更新。旧 SafetyCore/Recovery/Handoff 源码、输入、运行结果和旧版本证据保持；抽象域标签不因此获得真实七字段覆盖。

新包复用原 contextwire/contextid，严格 decode、whole Context equality、MatchCommit 和旧 SHA256 命题 ID。私有 Bound 只保存数据，Snapshot 返回完整复制投影，Trust=`unverified_given_context`；true 仅说明数据存在，不是认证或权限。零值、拒绝、超限和未知格式不回退。没有创建生产密钥、BLS 证书、TC、锁状态或签票许可，也没有连接 main/RPC/钱包资金。

原 350 个登记 artifact 中，8 个当前规范/依赖文件显式修订，并保存各自原始快照；其余 342 个原始字节及 LF 摘要保护。新增 8 个 draft 文件包括源码、消费者、契约、独立资料和专门的 Linux CI。候选登记为 0.47.0 / 358，软件仍为 0.0.1；本批不是完成的里程碑，没有完成标签或发布。

## 实际执行及失败保留

- 独立 Python 只执行一次：61 个新案例，5 个完整成功投影、56 个精确拒绝、8 个固定字面断言。它只抽取旧固定 10/4 材料的必要字段，没有读取新 Go 实现或执行旧套件。原始 corpus `68e2d108e7e8104a021e99060db146a393137002010e86662757dd29d92c3bed`，110642 字节，WX 快照及双流保存；没有修改期望或重跑生成。
- 首次 `validation-first.json` 保存 4 个真实命令：格式/结构 3 个退出 0，当前证书材料 gate 退出 1。实际原因是既有 protocol-v1 dependency 仍写旧 `caf75fd…`，当前 LF 源已是 `c885b478…`。此时 Go 环境、vet、编译和消费者都还未运行；失败及双流没有改为成功。
- 两个当前修订 JSON 只将该已存在依赖显式绑定到当前 LF 源，BLS suite/layout/cases/policies 均不改变；原 JSON、差异和依赖修订记录保存。protocol-v1 属预批 538 项 handoff LF 基线，不是 350 项 freeze raw artifact；未观察独立的预批 raw hash，不扩称 raw 保护。修复 helper 首次误用后一个集合查询而 TypeError/退出 1，在任何 JSON 修改前停止；更正为 handoff LF 查询后退出 0。该工程 helper 错误也保存，没有当作实现测试失败或成功。
- `validation-resume.json` 只运行受影响材料检查及后续新包路径：13 个实际命令均退出 0。新 Go vet、Linux ELF 构建与唯一新 Linux 消费者完成；**72 PASS / 0 FAIL / 0 SKIP**，为 3 个顶层、61 个资料子例、5 个复制/零值子例、3 个普通并发 phase 子例。每 phase 32 个独立消费者；不是 race-detector 验收。已通过的旧编码、ID、密码学、账本及共识模型套件均未重跑。
- ELF 为 Linux amd64，4884935 字节，raw SHA256 `fa8177317c2b7226028ce2b8ad66d9d990200054bf4e50f6629ec1fef8cdc082`，实际复制并校验后在 Ubuntu-22.04 / WSL2 kernel `6.18.33.2-microsoft-standard-WSL2` / UID 0 执行。不是 Android APP、产品运行链或 Windows 交付。
- 16 个当前源、4 个工具及 806 个选定 go-list provider 元数据的 before/after 摘要一致；806 是选定源文件元数据，不是编译器实际读取追踪，也不表示旧依赖测试执行。GOTOOLCHAIN=local、GOWORK=off、GOFLAGS=-mod=readonly、GOPROXY=off、CGO_ENABLED=0，未安装工具链或依赖。

## 审查与交接

独立源码审查见 [source-review](consensus-context-binding-2026-10-14/source-review.json)，实际输出关联见 [engineering-review](consensus-context-binding-2026-10-14/engineering-review.json)。首轮静态无阻断消息先于实际执行，source-review 文件保存晚于首次材料 gate；不改写这一时序。审查仅是有限工程范围，professionalApproval=false。

工程关联结果为 `passed_scoped_evidence_association`，未解决发现为空。审查辅助 writer 首次把 reference stdout 的实际 JSON 误当成文字而退出 1，报告尚未生成；保存原版及工具观察后按完整 JSON 的 counts/hash 核对，更正 writer 退出 0。它不运行或改变实现、固定事实和套件；该辅助失败不覆盖或重算 Linux 72 PASS。

精确规范修订、原始资料、首次失败/续跑、实际双流、源码/工具/ELF 绑定、旧 342 项保护及收尾 metadata/sync/check 分别见本目录 `start.json`、`dependency-revision.json`、`stale-dependency-fix.json`、`reference-command.json`、`reference-generation.json`、`validation-first.json`、`validation-resume.json`、`registration.json` 和 `closing.json`。`handoff-baseline-observed-before-sync.snapshot` 是本批修改后、首次 sync 前保存的既有 538 项记录，条目摘要仍对应开始时的 8dab49ad…；它不是预批 raw 捕获。

CI 只新增 Linux 新包检查；本机只核对其结构，远程 CI not_run。完整 CI-01 的全消息/可信历史与恢复来源/具体模型组合、CI-11，以及 F1 全部安全活性、迟锁/EXIT/TC、专业审查和 F1–F8 完整冻结仍未通过。没有因相等性结果接受 QC/TC、提高 view/floor、签票、出块、增发、质押、撤资或支付奖励。Android 密钥认证的安全锁暂缓和 Windows 取消决定继续适用；未操作模拟器、API 配置、秘密或其他开发者文件。
