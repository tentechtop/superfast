# NODE-INFRA-RESOURCE-FAULT-LATCH-20261016

状态：ready_for_review，MANAGER-NODE-006，2026-10-16。旧45份runtime加两份顶层交接精确归档source-before；本批当前49份runtime，新增4/修改9（含README）。原35份受保护依赖/参考源码不变。非独立/具名专业批准，非里程碑。

仅写 `native/node-runtime/internal/boot/`、README、node-infra专属交付与.build；未动钱包/设备/ADB、共享协议/存储/资金/签名、全局交接/CI/manifest/版本/提交。Windows构建打包取消保持。

## 代码与语义

新增 `replay_lifecycle.go`、resource fault单测/进程helper及独立v2向量；修改fault codec、session、意图/锚loader与三个受影响旧消费者和非Linuxstub。复用Pebble/durablelog/固定锁存/身份lease/guard，没有复制引擎或公共注入API。

- 固定481字节布局保持。v1 kind1boot/2clean/3halt字节不变；v2限定kind4intent/5enable/6intentClose/7dbClose。启动仍任意present锁存拒绝，不依赖解码成功与否，不提供清除/迁移。
- 私有tracked工作状态在通过先验/before-enable后、准备实际创建日志前置位；Append请求前置位。首次锚完整或部分写/Sync/Close返回error均保存已开始责任；已有锚重同步的实际Sync/Close错误也接入，纯先验拒绝不虚构新写入。
- Append未写/完整写后error、错误Receipt、checkpoint错误及开始变更后的observer/guard错误调用原stopPersistence。before-intent/before-enable/CAS/配置/锁错误不污染健康根。
- 每core首次故障先停用全部副本，仅尝试一次marker；后续intent/DB清理错误保留在返回错误中，不覆盖/重试marker。marker自身失败也不伪称已保存。
- finish中的intent.Close报错防止clean；成功clean后DB.Close即使底层已关却报错，仍在释放根lease前锁存。startup使用同一core责任对象；构造失败日志Close、已加载日志失败清理及DB.Close错误合并，lease最后释放。

## 实际验证

入口 `node docs/progress/collaboration/node-infra/batches/resource-fault-latch-20261016/verify.cjs`。`runs/2026-10-16T00-47-18-583Z/` 保存全部命令、退出码、原stdout/stderr、执行源码/脚本及Linux二进制raw hash。15条正式命令全退出0，未出现失败套件。

- boot新及受影响消费者15顶层/75含子测试，recovery 6/31，host 4/9，共25顶层/115含子测试。进程helper普通运行跳过，随后实际脚本调用；旧fault/anchor全套及crypto/ledger/journal不重复。
- 独立Python生成v2四类型481字节资料及4个version/kind非法组合；原v1固定向量消费者因codec变化定向重验，原字节未改。
- 4种Append/Receipt结果，9种首次anchor Open/Write/短写/fileSync/目录Sync/Close错误映像，5种正常finish Close组合，4种startup/构造失败清理，外加before-intent和正常anchor R03对照。错误返回由私有wrapper注入；完整分支实际调用原Sync/Close，未将注入叫作物理EIO。
- Linux实际共24次SIGKILL、44次CLI拒绝、2次startup ACK；22个已保存责任场景每个两次CLI无新startup ACK。`close-clean` 事件明确diskClean=true、marker481字节，随后两次拒绝。完整/部分/不存在anchor及原日志实际长度/inode/hash均保存。
- before-intent无副作用及完整锚无已观测error的R03对照没有marker、可unclean_restart；原成功checkpoint非clean仍严格拒绝。启动失败清理消费者确认marker/Close处理期间原root lease仍被持有。
- 多个错误合并只尝试一次marker、intent/DB各只Close一次，重复/并发副本释放保留错误。安全guard失败不向root写marker，沿用原未决intent拒绝。

WSL现场 `/tmp/superfast-resource-fault-latch-20261016-1L1xWW` 保留，环境/文件系统raw已存，无后台进程。Linux/amd64、CGO0、离线readonly构建；没有工具链安装或Windows构建。

代码/测试/向量与执行hash相同；正式验证后仅README补实际说明，文档旧/新hash单独记录，不重复同版代码测试。早期一次gofmt工作目录相对路径错误后已用绝对路径纠正，正式format通过。

## 边界、未验及请求

marker自己无法保存、已观测错误后记录前被杀、guard不能证明原根安全、介质不可写、恶意删除/全组回滚/克隆、同inode一致回退/外部freshness继续未解决。首次身份/完成初始化、原语内部未暴露的Open/清理和全部只读文件/目录Close及全syscall故障没有全面接入。已有锚/intent/HALT严格拒绝不放宽，不自动补建/清除或认领旧目录。

race（WSL无Go/C工具链）、物理EIO/磁盘满/掉电、Android/iOS节点、独立工程/具名专业审查及新CI批准not_run。实施者自审单独保存，不冒充管理者/独立批准；完整F1–F8/安全/阶段前置仍未闭合，P2P与生产资金未开启。

1. 集成者先核对49份runtime hash与旧45份原件，审核v1/v2本地类型及单次责任/lease顺序，再更新根 `package.json`、`scripts/check.mjs`、`.github/workflows/foundation.yml` 加入resource独立向量、定向消费者、实际Linux进程入口；不要用旧“完整anchor已返回error仍自动恢复”或旧Close错误结果证明本版。
2. 全局current/SESSION_LOG/source-snapshot/NEXT_TASK/MILESTONES/manifest由钱包单写。closing-handoff-check实际退出与raw保留；本对话不sync、不认领他人dirty，不保存里程碑版本/提交/tag。
3. 下一步先完成本批独立/专业审查并梳理剩余初始化及内部IO恢复边界，经阶段前置后才推进P2P。机器入口为validation/source-manifest/changes/protected-source-check.json，管理者直接读取，无需回信。
