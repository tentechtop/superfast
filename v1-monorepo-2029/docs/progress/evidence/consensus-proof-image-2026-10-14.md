# 2026-10-14 收到的 TC/QC1 同文件观察映像

工作批次 F1-F7-CONSENSUS-PROOF-IMAGE-20261014，M0.04 仍 in_progress。本批实现同一实际文件内的 TC 单调 floor、最高收到 QC1、各已接受 view 第一完整 proof 和冲突双 proof 的耐久停用状态。它是共识恢复前置，尚不是可共识出块节点，也未闭合钱包转账、验证者、质押/委托/撤资或奖励。

| 要求 | 实现及实际覆盖 |
| --- | --- |
| 完整 given Context/全集合/原证明 | proof_journal.go 复用旧 bootstrapCore/checkTC、已核PoP keys、七域 binding 与全W严格3Y>2W；QC1另有251字节verifier/876证书预算，原PREPARE原字节验签。given历史、成员注册/唯一权益仍未认证。 |
| 换轮不能抹最高观察，逻辑命题与附件分开 | TC不清QC1或首proof历史；sameID的合法不同签名者附件 NO_ADVANCE；已保存历史view的不同ID冲突先于lower拒绝，双proof实际追加后terminal，最高observed不降，无效输入不触发halt。 |
| 单文件精确ACK后发布 | 新44B域绑定完整旧bootstrap，kind1/2/3保存完整raw；next map/映像/frame/预期seq和SHA在唯一Append前完成；全seq/payload/digest匹配才发布。未知或关联失败shared poison。旧日志/签名算法未复制或改写。 |
| 全重放/不修坏尾 | 全文件outer记录核对后逐条重新验证全部crypto、转换和冲突历史；kind2不能替代双proof terminal，terminal后任何记录整拒；不得制造原live ACK。完整未ACK尾可在Open的新本地Sync边界重建，不能证明旧ACK或清knownHALT。 |
| 资源与真实平台 | 局部4096成员/256记录非协议人数或权益上限；新1771最大outer payload/digest经实际文件核对，4成员inner QC_TRAILING是预期拒绝，未宣称4096有效PoP/BLS覆盖。实际Linux私有目录0700/euid、guard、普通并发和SIGKILL恢复；无race/物理断电保证。 |

新源只增3Go、契约、独立Python/固定资料/native说明及Linux CI，共8份。旧369登记对象、LF及原始字节保持；旧同版模型、crypto及TC-only行为套件未重跑。新文件复用原固定Go依赖/已核缓存，没有安装依赖、改生产main/RPC、操作APP或Windows交付。

独立资料唯一生成实际0，24facts：1bootstrap、2个各5步完整ACK历史、8observe拒绝、13replay拒绝。5个新PREPARE消息用公开TEST标量生成11签名/6聚合，3旧TC字节复用不重签，4given PoP核对。12输入、4代表性py_ecc源码及Python工具before/after稳定；这是代表性provider绑定，不是完整import/bytecode读取追踪。原始corpus 330399B，SHA e62afede78614b3d57b110e3d422075d782520a8bca065759271bd7a8a1aa7e5，已WX封存。

生成用契约04e2ec7d…保存在contract-before-reference.snapshot；随后独立审查纠正“已ACK记录”措辞：live才由ACK更新，Open的完整重验/当次Sync不能证明原ACK。当前契约2d75db7e…仅该段变化，contract-scope-bridge.json逐字核对全文唯一替换；没有改wire、数学、Go、参考事实或重新生成期待。原生成hash继续指原snapshot，不伪配当前doc。

唯一新实际validator 14命令全0；使用已存在 .build/f2-point-module-cache、proxyoff/readonly/CGO0/Go1.24.6跨编译Linux ELF，再Ubuntu-22.04实际运行。新过滤器 ^TestProofJournal 得到38PASS/0FAIL/1helperSKIP（8实质top）；24事实与PASS节点计数不同。helper父skip是subprocess guard，不能算验收pass。作者原gofmt是-w实际动作（原combined流保存、分离流 unavailable），根执行首次-l检查；既有README/currentdoc格式检查复用。

ELF 6076657B SHA ac10f56e6d821cd9df7e5ed5f8a7345b598da25364d7c6c6b15e8010c82b8351；910个selected go-list元数据路径、8新源和4工具before/after稳定。旧同module test代码包含在编译元数据，runtime仅新过滤器，不声称旧suite行为执行；不是编译器实际读取trace。内核 6.18.33.2-microsoft-standard-WSL2，UID 0，fs magic ef53只能称ef53家族，不唯一认定ext4。33次fixture实际观测本轮0755→0700/rootUID，不回填其他历史执行。

实际child PID42收到第二历史最后完整5步映像ACK，含最高QC1与older冲突双proof，真实SIGKILL/waitstatus后完整文件、全部replay和25字段恢复一致。普通16wrapper并发仅一个firstQC ACK，非race。四private append错误和foreign-header真实ACK是私有scripted故障核对；actual0755目录guard是实际guard。原流/source/工具及ELF绑定见validation-first.json与actual-*raw；独立source/工程关联审查仅有限工程评价，professional=false。

没有历史/区块认证、ValidQC/protocol lock、Safe1、STATUS/timer、own EXIT/投票、完整view入口/恢复、fencing/反回滚、链执行/最终性或资金权限。全F1-F8冻结与专业审查仍未完成；软件0.0.1，M0.04未完成，不创建完成里程碑tag或提交，不推送/发布。继续按完整前置与M1→M2→M3→M4闭合系统钱包。
