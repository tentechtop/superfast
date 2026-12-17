# NODE-INFRA-INITIALIZATION-FAULT-PROOF-20261016

状态：ready_for_review，MANAGER-NODE-008，2026-10-16；有限初始化错误责任补强，非里程碑/独立/专业批准。旧57份runtime加两份顶层交接原字节归档source-before，当前60份runtime（新增3/修改7），35份受保护依赖/参考源不变。

只写boot、README、node-infra专属交付/.build；未动共享协议/账务/密码/签名/存储引擎、钱包/设备/ADB、全局交接/CI/manifest/版本/提交。Windows构建打包取消保持；原DevelopmentIdentity请求继续交共享集成者，本批未改其journal.go。

## 必要窗口与代码

具体root/identity/KV/completion状态表先存contract。新增 `initialization_fault_linux.go` 与两个定向消费者，修改identity/path、既有latch validator接入、session及受影响旧初始化错误预期；211字节身份、481字节faultBoot v1不变，没有重复恢复日志或宽松接续。

1. `writeIdentityObserved` 保留实际创建FD的FileInfo/inode，即使完整Write、Sync、目录Sync或Close已成功却返回error，prepare/complete也不丢失原inode。成功后的读取仍验证精确first、权限/UID/单链接及同创建FD；Close仅一次，清理错误合并。
2. 独立的初始化故障validator只交给既有terminal writer：原0700 root与已取得flock的lease同inode；0600/UID/单链接完整first与原FD inode一致；KV确实缺失（未持有过KV且没有完成seal）或已验证安全原inode；completion确实缺失，或完整等于同一first、匹配原FD inode。已知原inode被换、部分、链接/权限或根漂移均拒绝。
3. 此证明不会修改运行guard，不晋升g.pending、不创建KV来存marker、不绕过普通g.check。prepare阶段在内部释放lease前尽可能锁存；complete阶段先停用core，再在DB与lease释放前保存。单次fault责任/原错误与marker错误保持；marker打开前再次重核，阶段漂移不写替换根。
4. 早期root无完整first、identity/completion部分映像本已严格拒绝，不扩接续。普通无error SIGKILL不触发latch，完整映像仍按原R03。已存marker而KV尚无时，重开在创建KV前拒绝；HALT/marker/intent/anchor/enrollment及首point未clean拒绝保持。

## 实际验证

入口 `node docs/progress/collaboration/node-infra/batches/initialization-fault-proof-20261016/verify.cjs`。最终 `runs/2026-10-16T01-21-39-371Z/`：14条命令全退出0，命令、原stdout/stderr、执行源码/脚本及Linux二进制raw hash保留；执行后源码无漂移。没有格式改变，不重复旧向量生成或旧crypto/ledger/enrollment/fault完整套件。

- boot新与受影响消费者13顶层/78含子测试，recovery正常已签状态重放1/3，host 4/9，共18顶层/90含子测试。一个进程helper普通运行跳过，随后实际调用。
- 实际完整identity/completion各覆盖Write完整后报错、fileSync前/后报错、目录Sync后报错、底层Close已关后报错。根mkdir/父目录Sync、KV mkdir/目录Sync、部分映像、FD inode/权限/单链接/KV/root漂移、marker打开前阶段变化分别留证。marker ACK时用实际竞争Open确认原lease仍持有。
- 新单测明确普通g.check在完整completion错误后仍拒绝，g.pending仍true；故障validator可保存marker且不改变它。16共享副本停止，无重复DB Apply/Close；不安全/换文件现场不写marker，也不误把配置/历史规则变宽。
- 真实Linux进程共26次SIGKILL、7次startup ACK、38次CLI拒绝。12个成功保存责任场景两次重开无ACK；identity完整错误现场KV仍不存在，没有为marker或重开创建KV。实际211字节完整文件、481字节marker、inode/hash及事件原样保存。
- 5个正常无error的完整映像SIGKILL按原R03接续；2个正常部分映像仍拒绝。root尚无first、部分身份/完成及替换根保留严格拒绝。`marker_open_fail` 与 `premarker_kill` 两个正常完整映像可恢复的结果明确记为未覆盖，不当锁存成功。
- 注入返回error与实际进程/SIGKILL分开：完整分支真实调用原Write/Sync/Close/目录Sync，再由私有wrapper返回error；不是物理磁盘EIO/掉电实验。

WSL Ubuntu-22.04现场 `/tmp/superfast-initialization-fault-proof-20261016-cJr0FN` 保留，文件系统/环境raw已存，无后台进程。Linux/amd64、CGO0、离线readonly构建，无工具链安装或Windows构建。

## 保留边界与集成

不能据本批宣称全初始化或全部syscall已覆盖。尚无完整first/原inode无法证明、根/元数据不安全、marker无法保存、错误后记录前被杀、底层原语内部未暴露IO、物理介质故障、恶意同UID/不可信祖先/删除/全组回滚克隆/外部freshness保持未解决。安全证明失败不向替换根写；没有清理/reset/迁移入口。

race（WSL无Go/C工具链）、物理磁盘满/EIO/掉电、Android/iOS节点、独立工程/具名专业审查、新CI批准not_run。实施者自审单独标明；完整冻结/安全/资金阶段前置仍未闭合，不提前P2P或生产资金。

1. 集成者先核对60份runtime hash和旧57份原件，审核状态表及故障专用validator不改变正常guard，再更新根 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml` 纳入InitFault定向消费者与实际Linux错误/普通崩溃对照。旧“已返回完整identity/completion错误仍R03恢复”仅适用于旧归档；本版有marker即拒绝，普通无error切点不变。
2. 全局current/SESSION_LOG/NEXT_TASK/MILESTONES/source-snapshot/manifest及版本/提交/tag由钱包单写。本批只读closing-handoff-check的退出/raw保留，不sync、不认领他人dirty。未完成里程碑，不打完成版本。
3. 下一步独立/专业审查与剩余原语IO/初始化责任梳理，经阶段前置再定P2P。机器入口validation/source-manifest/changes/protected-source-check.json；管理者直接读取，无需回信。
