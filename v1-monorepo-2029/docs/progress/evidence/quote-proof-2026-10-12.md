# 完整报价 BLS 公开签名匹配

批次 F6-QUOTE-PROOF-20261012 / M0.04，2026-10-12。按 AGENTS/AI_HANDOFF/current/NEXT与实际handoff:status/check接续，起点369源、摘要 `1369350c2bc7b12fb57661240b74d85be67b6ce3554ff4a01f1375d8a6bee94c`，候选0.20.0 / 169 draft，无漂移。保留其他开发者未完成改动及Windows取消；每实际完成里程碑做本地版本管理，当前M0未完成，不生成完成tag。

## 新实现与权限边界

新增独立 `tests/protocol/quote-proof-candidate` Go模块，复用已有MinPK/POP验证器、opaque已PoP VerifiedKey及完整quotewire。node go.mod和旧169artifact不变，未下载安装或选择生产provider。`VerifyRaw` 对完整SFQUOTE1原始声明核显式预期网络三元组/版本、专用QuoteKeyID及单密钥签名；不签ReportID、不prehash、不添加第二前缀、不接多签名者列表。API不判断数学等价签名的生成来源。

专用KeyID由新SFQKEY01域、版本/用途/独立候选suite、完整网络、u64 keyVersion与48字节规范公钥形成165字节Borsh名称后单次SHA256，不复用旧节点/共识身份namespace。名字、版本相符和PoP仍不认证历史注册、市场资格或本金。预算正且仅收紧541，签名固定96；长度先于有界复制，owned message同时用于解码/hash/验签。固定错误顺序与复制API见 [候选规范](../../protocol-freeze/quote-proof-candidate.md) 和模块README。

成功返回私有immutable CryptographicMatch，声明仍是Unverified；getter值复制、零对象拒绝，任何失败全零且没有部分ID/报告。生产报价suite/DST、历史密钥生效、nonce/轮次/资格与快照、coverage/half/时效/来源证明数据可用性、链确认/risk生效仍须集中冻结。匹配签名不会产生AcceptedReport/ValidPrice/SignPermission。

## 独立密码学事实

独立作者未读新Go，用已锁定py_ecc8.0.0缓存和公开测试数值构造2个PoP、8个KeyID名称及完整原始消息签名。初生成 **63案例（5成功/58拒绝）**，实际exit0、UTC08:59:19–40；[generation-command.json](quote-proof-2026-10-12/generation-command.json) 保存完整原source/corpus快照、实际命令及raw。

随后独立审查建议明确展示未认证语义：只对新增零价格/255精度/倒序区间声明单独签名与验证，实际exit0、UTC09:01:16–18，原63案例对象不变。新输出 **64案例（6成功/58拒绝）**。独立 [supplement-command.json](quote-proof-2026-10-12/supplement-command.json)、driver/前后src/corpus完整snapshot与 [supplement-python.json](quote-proof-2026-10-12/supplement-python.json) 保留全过程，不称首次已含64或重生成旧63。

最终 [final-python.json](quote-proof-2026-10-12/final-python.json) distinct/exclusive replay核64+8+2，记录同次实际130个加载provider文件及11 distribution的路径/版本/METADATA摘要，与锁定requirements对应。[final-python-runtime.json](quote-proof-2026-10-12/final-python-runtime.json) 另记录同次CPython3.12.14 executable与实际stdlib/native模块；包装器仅argv/runpy并捕获成功SystemExit采集来源，不构造密码学预期。内建无文件模块不伪造文件来源。

事实覆盖None/Some0/Some最大时间、0版本与预算、声明各字段代表字节篡改、错误network/expectedversion/已PoP另一key/旧keyID名称、ReportID或旧命题/Basic/PoP域签名替代、长度与identity/零签名、Option/格式/尾随和多错先行。不是逐个533/541字节都做pairing，也不是全协议模型或行情正确性证明。

## 真实新模块执行

[final-native.json](quote-proof-2026-10-12/final-native.json) 为唯一正式新包执行：**实际11命令全0，Linux5顶层 / 77 PASS，无FAIL/SKIP，20源码/配置绑定稳定**，UTC09:08:47–09:09:28。Go1.24.6 Windows宿主明确Linux/amd64/CGO0、offline/local/readonly、隔离cache及既有只读modulecache；新模块go mod verify、gofmt/vet及ELF64-LE-x86_64机器62构建后在WSLUbuntu实际运行。22份stdout/stderr Buffer原字节保留，含UTF16LE WSL宿主警告。

root external-package测试消费全部64签名事实与8名称，2个PoP通过真实旧factory进入新适配；58失败检查类别/零match/三个getter，REPORT/SIGNATURE保留原因；6成功核完整声明/ID/keyID。另核零key、输入及返回值隔离、4并行只读调用。并行正确性不代替race检查。没有重复旧组件测试、采集HTTP、模型或手机预览；依赖验证用于新模块引用的已锁provider。

## 工程审查与修订

正式执行前，仅澄清README不能识别“合并签名”的数学生成过程，改为API只收单key；root将网络fixture helper的内容keyed map改为三条列表，避免相同字段值覆盖目标。没有修改生产Go逻辑、旧资料或放宽签名规则，也没有虚构失败测试。

生产作者 [cross-review.md](quote-proof-2026-10-12/cross-review.md) 只审他人test/Python/corpus，独立作者 [engineering-review.md](quote-proof-2026-10-12/engineering-review.md) 核源码/raw/ELF/provider与初63→单补1→final64来源关联；不自审、不重跑功能。具名专业与全模型审查仍not_run。

新增8 draft至候选0.21.0 / 177，旧169metadata/版本/LF与node依赖保持，完整冻结ready=false / 41pending，M0.04 in_progress / not_release_ready。Ubuntu CI增加新Python replay/upload与隔离模块测试配置，远程未执行；未恢复Windows交付。

还没有生产签名器、报告提交/池或P2P、历史资格/链锚/nonce/时效/覆盖检查、最终价格状态、风险引擎或钱包资金链路。完整共识恢复/经济/交易与原生Android/iOS安全密钥/逐笔Agent、race和专业批准未完成。下一沿集中资格快照/唯一计权/覆盖时效与完整账户交易签名领域推进，不将密码学Match直接喂给聚合或风险使用。

本批进程退出，ignored缓存/ELF与原证据保存；无真实秘密、外部行情/API、旧sol网、手机操作或资金。当前source/raw/ELF/provider/review、旧artifact保护、格式/静态/冻结strict拒绝及handoff:sync/check收尾见final-closing.json；源码摘要不批准业务或完成版本。
