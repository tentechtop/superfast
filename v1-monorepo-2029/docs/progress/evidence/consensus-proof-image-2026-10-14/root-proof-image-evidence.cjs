const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),dir='docs/progress/evidence/consensus-proof-image-2026-10-14',sha=b=>crypto.createHash('sha256').update(b).digest('hex'),r=JSON.parse(fs.readFileSync(dir+'/validation-first.json')),ref=JSON.parse(fs.readFileSync(dir+'/reference-generation.json')),bridge=JSON.parse(fs.readFileSync(dir+'/contract-scope-bridge.json'));assert.equal(r.result,'passed_scoped_received_proof_image');const native=fs.readFileSync(dir+'/actual-new-linux-consumer.stdout.raw','utf8'),pid=native.match(/actual child pid(\d+) full image ACK/)[1],modes=(native.match(/prepared actual mode=0700 uid=0 euid=0/g)??[]).length;const doc=`# 2026-10-14 收到的 TC/QC1 同文件观察映像

工作批次 F1-F7-CONSENSUS-PROOF-IMAGE-20261014，M0.04 仍 in_progress。本批实现同一实际文件内的 TC 单调 floor、最高收到 QC1、各已接受 view 第一完整 proof 和冲突双 proof 的耐久停用状态。它是共识恢复前置，尚不是可共识出块节点，也未闭合钱包转账、验证者、质押/委托/撤资或奖励。

| 要求 | 实现及实际覆盖 |
| --- | --- |
| 完整 given Context/全集合/原证明 | proof_journal.go 复用旧 bootstrapCore/checkTC、已核PoP keys、七域 binding 与全W严格3Y>2W；QC1另有251字节verifier/876证书预算，原PREPARE原字节验签。given历史、成员注册/唯一权益仍未认证。 |
| 换轮不能抹最高观察，逻辑命题与附件分开 | TC不清QC1或首proof历史；sameID的合法不同签名者附件 NO_ADVANCE；已保存历史view的不同ID冲突先于lower拒绝，双proof实际追加后terminal，最高observed不降，无效输入不触发halt。 |
| 单文件精确ACK后发布 | 新44B域绑定完整旧bootstrap，kind1/2/3保存完整raw；next map/映像/frame/预期seq和SHA在唯一Append前完成；全seq/payload/digest匹配才发布。未知或关联失败shared poison。旧日志/签名算法未复制或改写。 |
| 全重放/不修坏尾 | 全文件outer记录核对后逐条重新验证全部crypto、转换和冲突历史；kind2不能替代双proof terminal，terminal后任何记录整拒；不得制造原live ACK。完整未ACK尾可在Open的新本地Sync边界重建，不能证明旧ACK或清knownHALT。 |
| 资源与真实平台 | 局部4096成员/256记录非协议人数或权益上限；新1771最大outer payload/digest经实际文件核对，4成员inner QC_TRAILING是预期拒绝，未宣称4096有效PoP/BLS覆盖。实际Linux私有目录0700/euid、guard、普通并发和SIGKILL恢复；无race/物理断电保证。 |

新源只增3Go、契约、独立Python/固定资料/native说明及Linux CI，共8份。旧369登记对象、LF及原始字节保持；旧同版模型、crypto及TC-only行为套件未重跑。新文件复用原固定Go依赖/已核缓存，没有安装依赖、改生产main/RPC、操作APP或Windows交付。

独立资料唯一生成实际0，24facts：1bootstrap、2个各5步完整ACK历史、8observe拒绝、13replay拒绝。5个新PREPARE消息用公开TEST标量生成11签名/6聚合，3旧TC字节复用不重签，4given PoP核对。12输入、4代表性py_ecc源码及Python工具before/after稳定；这是代表性provider绑定，不是完整import/bytecode读取追踪。原始corpus ${fs.statSync('tests/vectors/consensus/proof-image-v0.1.json').size}B，SHA ${sha(fs.readFileSync('tests/vectors/consensus/proof-image-v0.1.json'))}，已WX封存。

生成用契约04e2ec7d…保存在contract-before-reference.snapshot；随后独立审查纠正“已ACK记录”措辞：live才由ACK更新，Open的完整重验/当次Sync不能证明原ACK。当前契约2d75db7e…仅该段变化，contract-scope-bridge.json逐字核对全文唯一替换；没有改wire、数学、Go、参考事实或重新生成期待。原生成hash继续指原snapshot，不伪配当前doc。

唯一新实际validator ${r.commands.length}命令全0；使用已存在 .build/f2-point-module-cache、proxyoff/readonly/CGO0/Go1.24.6跨编译Linux ELF，再Ubuntu-22.04实际运行。新过滤器 ^TestProofJournal 得到38PASS/0FAIL/1helperSKIP（8实质top）；24事实与PASS节点计数不同。helper父skip是subprocess guard，不能算验收pass。作者原gofmt是-w实际动作（原combined流保存、分离流 unavailable），根执行首次-l检查；既有README/currentdoc格式检查复用。

ELF ${r.binary.bytes}B SHA ${r.binary.rawSha256}；${r.providerBindingsBefore.length}个selected go-list元数据路径、8新源和4工具before/after稳定。旧同module test代码包含在编译元数据，runtime仅新过滤器，不声称旧suite行为执行；不是编译器实际读取trace。内核 ${r.actualKernel}，UID ${r.actualUID}，fs magic ${r.actualFilesystemMagic}只能称ef53家族，不唯一认定ext4。${modes}次fixture实际观测本轮0755→0700/rootUID，不回填其他历史执行。

实际child PID${pid}收到第二历史最后完整5步映像ACK，含最高QC1与older冲突双proof，真实SIGKILL/waitstatus后完整文件、全部replay和25字段恢复一致。普通16wrapper并发仅一个firstQC ACK，非race。四private append错误和foreign-header真实ACK是私有scripted故障核对；actual0755目录guard是实际guard。原流/source/工具及ELF绑定见validation-first.json与actual-*raw；独立source/工程关联审查仅有限工程评价，professional=false。

没有历史/区块认证、ValidQC/protocol lock、Safe1、STATUS/timer、own EXIT/投票、完整view入口/恢复、fencing/反回滚、链执行/最终性或资金权限。全F1-F8冻结与专业审查仍未完成；软件0.0.1，M0.04未完成，不创建完成里程碑tag或提交，不推送/发布。继续按完整前置与M1→M2→M3→M4闭合系统钱包。
`;fs.writeFileSync('docs/progress/evidence/consensus-proof-image-2026-10-14.md',doc,{flag:'wx'});
fs.appendFileSync('docs/progress/SESSION_LOG.md',`\n- 实现8新源：同文件TC floor/QC1最高观察/全已接受view首proof/双proof冲突terminal，TC不清、同ID不同合法附件无增权，unknownIO/错误ACK不发布next map并sharedpoison；全文件再验/坏尾拒绝。旧369源raw保持，无生产main/RPC/钱包资金接入。gen后仅doc一段ACK/完整未ACK尾重建限定文字修正，原04e2 snapshot/current2d75唯一text桥；数学/字节/source/facts不改、不重gen，旧历史ACK不伪造。\n- 独立oncePython0/24facts/10ACKsteps/8observe13replay，5PREPARE/11publicTEST签名/6aggregate，3旧TCraw复用不重签。唯一validator14cmd0/新filter38PASS0FAIL1helperSKIP8实质top，实际childPID${pid}完整映像ACK→SIGKILL→allreplay/25字段恢复，${modes}actual0700/euid观测；1771outer容量/digest非4096成员有效BLS。16wrapper普通并发不是race；privatefault/foreign-headerACK与actualdirectoryguard分开。作者-w动作原记录复用且-l首次由root；README/currentdoc已过同源check不重跑。\n- ELF${r.binary.bytes}B/${r.binary.rawSha256}、8源/4工具/${r.providerBindingsBefore.length}selected metadata beforeafter稳定、旧369对象raw/LF保护；旧同module test可compile但runfilter无旧行为。没有dependencyinstall/APP/API/Windows/锁或另一owner操作；无物理断电/全IOcut/race/专业认证/完整共识和资金。source review与工程关联保存本批原始目录，M0.04/software0.0.1/全freeze未完成，不tag/push/release。\n`);console.log(JSON.stringify({evidenceWritten:true,pid,privateModeObservations:modes,providerPaths:r.providerBindingsBefore.length,facts:ref.facts}));
