# 首次初始化已观测错误的阶段证明

MANAGER-NODE-008。先归档57份runtime及两份顶层交接。不改正常初始化或R03接续资格、不改211身份或481故障格式，不另写恢复日志。

| 已有阶段 | 正常无error崩溃 | 已报告错误的旧行为/必要补强 |
| --- | --- | --- |
| root/父目录Sync，尚无完整identity | 缺identity严格拒绝 | 已拒绝，无完整first不可安全标记；保持未覆盖，不扩接续 |
| identity打开/部分 | 读不出完整身份，严格拒绝 | 保持拒绝；不修复、不补KV来存marker |
| identity完整write/Sync/Close，KV尚无 | 原first可恢复，创建KV | 旧guard要求KV导致无法marker；新增故障专用“原根+完整原inode first、KV确实缺失、completion确实缺失”证明 |
| KV完整创建/根Sync/kv_created，completion缺失 | 按旧完整first与KV规则接续 | 已观测mkdir/目录Sync等error时，仅严格验证原根/完整first/实际安全KV或明确缺失阶段，保存责任 |
| boot原子Apply已确认，completion缺失 | 原完整首次pair可R03 | 原boot错误锁存保持；新阶段证明不放宽DB条件 |
| completion打开/部分 | 严格拒绝 | 部分不证明完整first，不新增接续/marker保证 |
| completion完整write/Sync/Close却返回error | 旧代码g仍pending，正常check拒绝存marker，重开却可能接受seal | 保留创建FD inode，即使writeIdentity失败；单独验证完整seal==first和原inode，存marker，绝不把运行guard改成completed |
| 完成且无error | 正常后续boot | 原机制保持；普通SIGKILL不主动锁存 |

故障专用证明只交既有latch writer的validator：原root 0700/UID/无链接/元数据与实际lease同inode且锁已取得；完整immutable first 0600/UID/单链接、同创建/读取FD inode、字节精确相同；已知KV inode必须匹配，KV缺失仅在尚未完成且未曾持有KV时允许；completion缺失或完整同first/原inode两种明确状态。每次marker写前/后重核同一状态；不创建KV、不晋升g.pending、不绕过正常g.check。

prepare阶段首次身份/目录持久错误在内部释放lease前尽可能保存；completion错误由原core先unknown/单次责任，在DB/lease释放前保存。marker仍复用faultBoot v1。部分文件/元数据不安全/根替换/无法证明原inode不标记，保持严格失败及未覆盖；marker不能保存、记录前被杀、物理介质及外部freshness不宣称解决。旧HALT/fault/intent/anchor/enrollment规则和阶段前置保持。
