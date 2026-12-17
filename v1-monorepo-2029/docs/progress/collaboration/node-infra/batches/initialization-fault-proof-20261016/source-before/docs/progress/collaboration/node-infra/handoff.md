# NODE-INFRA-ENROLLMENT-RESUME-20261016

状态：ready_for_review，MANAGER-NODE-007，2026-10-16；有限首次开发登记接续，非里程碑/生产或专业批准。旧49份runtime与两份顶层交接精确归档source-before；当前57份runtime（新增8/修改7），原35份受保护依赖/参考源码不变。

只写status精确范围：boot/recovery与必要host/CLI glue、README、node-infra专属交付/.build。未动共享协议/密码/账务/存储引擎、钱包/手机/ADB、全局交接/CI/manifest/版本/提交；Windows构建打包取消保持。

## 实际实现

- 新422字节 `infra-enrollment-intent-v1` 绑定原211字节根身份、root dev/ino、namespace、原canonical完整bootstrap ID、预期signed journal ID和实际完整image大小/hash、原文件dev/ino。Boot1显式enroll且无point时，先耐久保存意图，才允许创建原journal目录/文件。
- 原signedjournal完整签名重放后，新496字节 `infra-enrollment-image-v1` 保存完整意图及实际目录/log dev/ino。仅这两份完整绑定、原根/同配置、实际同一完整历史均严格匹配，才允许无point的后续boot接续。首个同步ReplayPoint是逻辑完成边界，仍必须同run clean。
- opaque owned句柄保留core所有权；16并发重复请求、外部point提交及Close/Abort拒绝，实际CAS重读，不信caller bool。句柄Commit复用原point合法性检查，非法point不写状态；成功后重复句柄拒绝。
- 缺意图的旧根、仅意图/目录/header、部分文件、缺失/截短/相同长度改写/换inode或错误绑定拒绝，不补建、清库、reset nonce或迁移。完整但未ACK的image可严格重新Sync接纳；不是所有中断都恢复。
- 配置误差先拒绝，不HALT健康原根；已匹配先前完整责任后的真实缺失/改写保留HALT。已观测登记IO/Close复用单次fault锁存，新本地v3 kind8，v1/v2字节与类型不变。已有HALT/fault/未决point/anchor优先，不被resume绕过。
- pending登记没有bootstrap时宿主拒绝startup ACK，不能省略配置悄悄跳过恢复。已有point的旧目录继续原完整重放/prefix，不自动补登记资料或提升保证。输出仍unverified_development_state、chain/finality/funds=false，无签名/Submit新接口。

新增boot codec/Linux/unsupported、两个boot消费者及独立向量，recovery登记adapter与消费者；修改fault类型/session/replay、recovery.Open/Close、host和CLI帮助/README。工程模块直接复用，没有复制账户或签名算法。

## 实际证据

入口 `node docs/progress/collaboration/node-infra/batches/enrollment-resume-20261016/verify.cjs`。最终运行 `runs/2026-10-16T00-59-09-227Z/`，15条命令全退出0，原命令/stdout/stderr、执行源码/脚本与Linux二进制hash保留。49份旧归档、当前57份及35受保护源另有raw hash。

- boot 7顶层/50含子测试，recovery 8/35，host 4/9，共19顶层/94含子测试；普通进程helper跳过，实际另调。未重跑旧crypto/ledger/journal或上一批完整fault/anchor套件。
- 独立Python构造422/496字节资料、v3 kind8和8个非法组合；原v1/v2 codec消费者因新增类型定向重验，旧资料未改。
- 12个真实切点：意图前/open/write/sync、目录、原journal header、image open/write/sync、point前/ACK、clean完成。每个明确同一绑定接续或保留拒绝；意图前至缺完整image窗口拒绝，完整image write/sync至point前可重新同步接续，point已ACK未clean仍严格拒绝，clean后原prefix重放。
- 另有预先存在的真实签名revision2完整历史恢复；错bootstrap/namespace先两次拒绝后，原配置仍能同根恢复。缺失、截断、相同长度改写、有效fork、fault/HALT及6个intent/image部分写/Sync后/Close后error映像分别保存。
- 实际27次SIGKILL、7次startup ACK、44次CLI拒绝。所有成功状态chain=false、funds/finality=false。新旧journal实际size/inode/hash及错误raw记录，未拿注入冒充物理EIO。
- 另运行 `no-bootstrap-check.cjs`，同版实际CLI不传bootstrap返回1且无ACK，提示pending enrollment需要配置；这是预期拒绝通过，命令/raw/hash在no-bootstrap-validation.json，未重复代码套件。

第一轮 `2026-10-16T00-57-56-812Z` 15条也通过，随后自审补上句柄point.valid guard与非法point无写入回归。第一轮完整执行源码保存在其source-at-validation，不覆盖旧结果或用于证明修订版；修订版按新增关注点重跑定向检查。有效fork场景名称同步改准确，所有实际长度/hash仍保留。没有失败命令伪称通过。

Linux现场 `/tmp/superfast-enrollment-resume-20261016-vbh0Kf` 保留，前轮 `/tmp/superfast-enrollment-resume-20261016-rOvore` 也保留，无后台进程。WSL环境/文件系统raw已存；Linux/amd64、CGO0、离线readonly依赖，没有工具链安装/Windows构建。

## 边界与集成请求

不能恢复所有首次登记中断：Boot到意图前、意图/目录/header但没有完整image凭据、首次登记锁竞争/拒绝后未得到image等无法区分窗口仍严格拒绝，不提供自动迁移。完整旧意图/image都被删除或全组回滚/克隆、恶意同UID/祖先、外部freshness、原根不安全、marker无法保存/前窗被杀、原语内部未暴露IO及全部初始化/syscall不宣称解决。

race（WSL无Go/C工具链）、物理磁盘满/EIO/掉电、Android/iOS节点、独立工程/具名专业审查和新CI批准not_run。实施者自审单独标明；完整冻结/安全/阶段前置未闭合，P2P、共识、生产资金不提前。

1. 集成者核对57份runtime与旧49份原件，再审核并接根 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`：独立enrollment资料、定向boot/recovery消费者与真实Linux登记切点/no-bootstrap拒绝。本版不再用旧“任何首个point前崩溃都卡Boot1”描述，但早期缺完整凭据仍拒绝。
2. 精确共享接口请求（本批未改）：原signed journal的ID是private，当前recovery/enrollment.go仅按其现有44字节SFASJID1域做薄适配，并与原实际StateView/point ID重核；建议共享包负责人在 `tests/protocol/account-signed-journal-candidate/journal.go` 提供纯只读 `DevelopmentIdentity(namespace, given)`，复用其原bootstrap标准化及private signedJournalID，返回完整BaseBootstrapID/JournalID，以后替换本地薄适配。不得更改已确认域、签名或账务规则。
3. 全局current/SESSION_LOG/NEXT_TASK/MILESTONES/source-snapshot/manifest、版本/提交/tag由钱包单写；本批只读closing check，实际退出/raw保留，不自行sync或认领他人dirty。未完成里程碑，不打完成版本。
4. 下一步先独立/专业审查及剩余初始化/IO责任梳理，按阶段依赖决定P2P。机器交付入口validation/source-manifest/changes/protected-source-check.json；管理者读取，无需回信。
