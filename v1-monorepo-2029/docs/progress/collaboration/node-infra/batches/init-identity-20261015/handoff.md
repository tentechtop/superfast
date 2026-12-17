# 节点首次初始化身份交付

`NODE-INFRA-INIT-IDENTITY-20261015`，`ready_for_review`。本角色仍负责节点；钱包、手机和全局/版本集成归钱包对话。上一批 known-HALT 的26份 runtime源码与2份专属交接原字节先归档至 `source-before/`，与已交付 SHA256 全部匹配。旧批原运行证据不改。

## 实际代码与契约

专属 `contract.md` 固定状态转换、同步顺序、接受/拒绝条件及本地假设。精确旧/新哈希和增加/删除路径见 `changes.json`，写范围见顶层 status。

- 新 `internal/boot/identity.go` 固定身份键、意图/完成文件及严格首次语义；复用原211字节 boot 编码，没有新共识或交易格式。
- `path_identity_linux.go` 接替旧 `path_linux.go`：根实际 fd flock，保留至DB关闭后；首次只创建不存在的根，已有根无新身份拒绝。不可改写的意图/完成文件使用 O_EXCL/NOFOLLOW、0600/UID/单链接/普通文件与精确 EOF 检查，文件及父目录同步，guard 保留 inode/字节一致性。
- `session.go` 原子写首次 boot＋KV身份，完整校验并同步完成文件后才返回 Session。中断接续仅允许空 KV 或精确首次 KV 双记录且无 replay checkpoint，固定首 storage/run ID；已完成重启沿用原 boot 递增。完成根 KV 丢失/空目录在打开 Pebble前拒绝。HALT 仍先于初始化 KV 写检查，无清除或宽松登记。
- 更新非 Linux 拒绝 stub、私有 fault 消费者及确实受影响恢复/host 测试。恢复测试先由节点建立根身份，再准备公开开发日志；实际 host/CLI 新根先登记空日志，后续完整延长已记住前缀。不增加生产接口、密钥或资金权限。

公开 `boot.Open` 签名不变，新增 `initialization_recovered` 本地启动状态。私有 stageObserver 仅供本批错误/真实进程切点消费，生产 Open 不接受 observer，也无新 CLI 故障开关。

## 真实验证

命令：仓库根 `node docs/progress/collaboration/node-infra/batches/init-identity-20261015/verify.cjs`。
最终成功运行 `runs/2026-10-15T13-15-46-256Z`，14条命令全 exit0；执行前源清单、原 stdout/stderr、命令/cwd/退出码与4个 Linux ELF 哈希均保留。Go1.24.6、CGO0/Linux amd64，实际 WSL Ubuntu22.04/rootfs ext2/ext3。精确测试计数由 `validation.json` 从原输出统计。

实际结果：boot 20主/83含子测试、recovery 6主/31含子测试、host 4主/9含子测试，合计30主/123含子测试PASS、0失败。普通套件两个进程helper的SKIP不计入PASS。

新增及受影响验证包括：

- 意图前后、KV创建前后、boot写前后、完成确认前后共11个实际进程切点。SIGKILL后7类完整映像同身份接续并再干净重启，4类不确定/部分映像严格拒绝、保留意图原字节。
- 初始化期间16个竞争者及运行期间第二拥有者均被根锁拒绝；Session关闭/失败后锁实际释放。错网络、错完成/KV/boot身份、旧空根/旧KV/旧HALT、丢KV、只剩空目录均拒绝。截断/超长/坏摘要、权限、symlink/hardlink/FIFO与运行期inode漂移均有真实文件消费者。
- 首次原子写未写报错/已写报错不返回Session、无完成记录、不重试原handle；新handle仅按完整旧/新映像条件接续。部分KV双记录、已有checkpoint或高级boot禁止初始化写。原HALT即使完成文件缺失仍拒绝。
- 实际 CLI 共16个启动 ACK、7次拒绝，12次实际 SIGKILL（11切点及1次HALT确认后）；新身份的开发日志revision0→原公开完整revision2恢复通过，已完成开发根丢KV无ACK且不重建。
- boot生命周期/HALT/replay、完整开发恢复与实际host受影响用例通过。原纯编码/crypto/ledger/journal全套和无变化依赖检查未重复。普通套件中两个私有进程helper有意SKIP，随后由独立实际进程消费者调用，不将被SIGKILL的helper算普通test PASS。

两次失败及中间成功的原版本结果全部保留，见 `failures.md`。第一失败暴露意图写错误被局部变量遮蔽而延迟停止，已修复；第二失败是旧map fake缺少物理DB，被新增空库拒绝正确挡住，已改成单元HALT读取验证，实际重开仍由真实Pebble覆盖。不能把中间成功当最终版本验证。

最终执行后 runtime/消费者源码逐字节未漂移；旧26源码归档、当前源码、删除路径及原35个依赖/参考文件未改的核对分别在 baseline/source-manifest/changes/protected-source-check。所有公开测试进程已退出，无后台节点。Linux公开现场保留于 `/tmp/superfast-init-identity-20261015-9DiUI0`。

## 限制与审查

这补的是本地开发初始化边界，不是完整阶段1/F7或生产恢复：

- 无身份旧目录不迁移，数据保留拒绝；根创建后无意图、部分文件、引擎已有文件但无完整首次记录等现场仍拒绝。初始化竞争在意图前也可能留下拒绝现场，不据空目录重新选ID。
- 首次完成后但开发 journal 登记未确认的中断仍受旧登记边界限制，没有放宽boot=1的登记条件。
- 外部删除完成且KV恰好仍是首次未关闭记录/无checkpoint，与正常完成前中断不能由本地内容区分；接续依赖正常崩溃不丢已同步文件、无外部篡改。整个根/全部本地身份一起删除、回滚/克隆、恶意同UID或祖先替换不受本地锚保护。
- 完整未知写故障持久记忆、外部可信新鲜性/跨设备fencing、签名责任/共识锁和完整账本恢复仍未闭合。11个进程切点不等于掉电。
- race、真实磁盘满/设备故障/物理掉电、Android/iOS节点宿主、独立工程/具名专业审查均 not_run/pending；没有安装工具链、操作ADB/手机、恢复Windows构建/打包。

作者自查确认同步顺序、双记录/完成的保守恢复、HALT优先、固定身份和锁释放；不是独立或专业审查。完整冻结/安全和M1→M2→M3仍适用，未激活P2P、生产扣款、真实出块/最终确认，未保存版本/提交/tag或标里程碑完成。

## 集成请求及下一依赖

仅请钱包集成者修改 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml`：按本批精确版本审查并接Linux增量/实际进程检查。旧批运行脚本应与其原归档源码对应，不能拿旧预建根/修复即重启的预期验证新入口。测试准备顺序必须先由节点建立身份；不让测试绕过身份门槛。

`docs/progress/current.json`、`SESSION_LOG.md`、`source-snapshot.json`及生成视图仅由集成者登记有限候选/实际证据/未完成项并sync；本角色不写。无共享资金模块或协议接口修改请求。旧格式需要未来有明确责任保留和验证依据的迁移方案，不能直接补marker冒充验收。

下一依赖仍为未知I/O/HALT失败的可持久记忆、剩余不确定初始化/登记恢复、介质故障及独立/专业审查；前置闭合后再进入认证P2P/同步。本批接手/收尾只读handoff:check原结果保留，未执行全局sync，不认领整仓dirty。

本批最终只读 handoff:check 实际 exit0；这是全局观察点通过，不等于本候选已获独立/专业审查或阶段验收。
