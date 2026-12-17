# MANAGER-NODE-026：父终止状态传播到恢复子会话

已确认并最小修复：父 boot.Session 的 Close、Abort、成功 HALT 或已报告终止故障完成后，新发起的子 recovery.Session.Snapshot 不再返回旧可用状态，而是空 StateView/Status 和父 Snapshot 实际返回的错误。子 Close 原路径保持，拒绝不会把 child.closed 提前置 true，也不跳过 journal 资源释放。

## 源码与契约

生产旧源 SHA-256：02d04979b0698d63341d8715d879c5dfd616874dc9bf0a0b6660addd2211f7a2；修后：b06882bc7ba4877a9d57ccf9bc0635350f2f012c3c4083dd705c573b5ebdee33。仅增加两行边界注释和三行父 Snapshot 检查，没有新增 bool/token、账本副本或父/shared 接口。新消费者 SHA-256：16ab30acf265fbfa7e2dc41f97b657459ac1edf0328347d5b20242e48a6c5a23，在旧源和修后运行间完全相同。

唯一现有非测试调用方 host.go 在启动 ACK 前取恢复状态，正常退出先子后父；HTTP 使用另一运行服务。现 README 没有允许父终止后子继续成功读取的条款，也没有跨层排空屏障承诺。新增检查复用父现有 closed→ErrClosed、unknown→ErrUnknown、halted→ErrHalted 的优先级；它不另造底层 cause。Report 返回值及父后续 Abort 的原公开 cause 仍由测试识别。

锁序为 child mutex→parent mutex，父检查返回释放父锁后再取 journal mutex；父相关 API 不回调 child。若读取先完成父健康检查，再与父终止重叠，它仍可在线性化于健康检查后返回成功。只有终止完成后新发起的调用被保证拒绝；这不是排空已开始 IO、跨设备 fencing 或专业安全保证。本批串行完成屏障覆盖父传播，未穷举父/子重叠调度。

## 实际失败与修后结果

使用同一公开 recovery-v1 签名 fixture、真实 boot/enrollment/Pebble/signed-journal，在独立临时根运行；没有新签名/交易或真实密钥凭据。旧源仅执行新 selector 一次，exit1：两个场景×四种终止的 8 个叶子例，96 次终止后读取均返回 nil 错误，未满足零结果拒绝断言；没有其他断言或 data-race 失败。旧 ELF、源码、首次 stdout/stderr、命令及 hash 保留，不覆盖该失败。

修后只运行 ^(TestRecoveryParentLifetime|TestRecoverySessionCopiesSnapshotAndClose)$ 一次，Linux Go1.24.6、CGO1、Zig0.14.1、-race，exit0。2 个顶层测试、10 个叶子例以及两层场景分组共 14 个 PASS 条目，无失败或 data-race 警告。新增 8 个叶子例分别有 4 个正常 aliases 完整状态样本、12 个零结果父错误拒绝、8 个显式 child-closed 样本和 9 次 Close；合计 96/96 拒绝，真实日志锁关闭前仍保留，关闭后可读回 2/3 条原记录及连续序号。

原 TestRecoverySessionCopiesSnapshotAndClose 因 Snapshot 实现改变而适用复跑一次，源码未改。两个场景各 pre8+isolation1 成功；并发样本分别 success3/closed5、success7/closed1，完成关闭后各 8 次零结果拒绝。实际成功数只描述本次调度，不当作穷举交错证明。其他旧账户/crypto、23kill、六race、钱包 C/JNI、原015/F001 未运行或研究。

## 磁盘、故障与来源边界

新消费者在父终止返回后比较 accounts.log 和固定 identity/anchor/intent/enrollment/terminal 文件内容；读取拒绝、子关闭及正常 Get 清理没有额外修改或创建这些固定文件。现有 adapter 仅 Get 的 186 字节 replay checkpoint 和原 identity 原始键保持一致，不复制编码器。Pebble 的 WAL/SST/MANIFEST 物理文件及文件时间戳不在不变断言内，正常 adapter reopen 可能重排物理文件。

ReportDevelopmentFailure 的公开 synthetic cause 仅验证 API 终止传播，不能算真实 IO 故障注入。HALT/unknown 的错误身份跨只读区间保持；父 Abort 是区间后的必要资源清理，正常重开探测的 running/Abort 写也单独标出。公开探测确认 clean/unclean 分类或 HALT/latch 拒绝仍保留，没有清 HALT/reset 的接口。子 journal.Close 若真实失败且父已关闭，原 Report 会 join ErrClosed 与 cause、无法向已释放父持久保存责任；本批没有新增承诺。

旧/新 ELF 分别为 bf8671b7e420283feee086cd946501e348447740159c798f8ae029dba99c8dcd（25681856字节）和 fab35c08dd0f88a6f1d6a4a1e3a4cb1635e5a3caa92b919ccb98c44fb739a0af（25681896字节）。build-info 均记录 go1.24.6、Linux/amd64、CGO1、race=true。159 个仓库构建输入前后精确关联，阶段间仅 recovery.go 改变；现运行时 63 文件是原 62 文件中改 1、另增 1。既有 Go/Zig 与缓存复制到本批私有目录，旧缓存未写，无下载或 Windows 安装/构建。

## 集成交接

记录 24 条实际命令：一次旧消费者预期失败、两项 diff 的正常 exit1、最后全局 handoff:check 的预期源码漂移，其余 exit0。全局检查开始通过；收尾仅报告两个本批 Go 路径，未 sync 全局。recovery.go 原本已是 untracked 的他人/本方累计文件，本批仅认领保留前像后的五行 delta，不认领整仓 dirty。

独立源码与专业审查仍未完成，后续由管理者安排钱包侧审这一个 Go 小补丁。最小根脚本选择器/全局登记请求见 ci-request.md；没有父或 shared API 请求。Trust 仍 unverified_development_state，所有 finality/production/funds=false，无 Submit/签名/RPC/新鲜性权能。全链、F1–F8、P2P、资金和里程碑不提升，不建版本/提交/tag。
