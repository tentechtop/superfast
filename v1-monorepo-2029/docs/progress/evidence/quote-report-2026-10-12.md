# 完整报价声明与 ReportID 候选

批次 F6-QUOTE-REPORT-20261012 / M0.04，2026-10-12。读取 AGENTS、AI_HANDOFF、current/NEXT_TASK，实际 handoff:status/check 均0；起点364源，摘要 `dbb778115d8c56ae4a06472a5140fccccd3963f6fc305e5362f29c4177069388`，候选0.19.0 / 163 draft，无漂移。保留其他开发者未完成改动、Windows取消及每个实际完成里程碑的本地版本管理要求；当前M0未完成，不打完成tag。

## 要求与新增代码

`superfas-node/internal/protocol/quotewire/wire.go` 复用已登记 Borsh 原语与 NetworkContext，新增完整未认证报价声明的 EncodeReport / DecodeReport / ReportID。八字节 `SFQUOTE1` 域、版本与独立用途后，绑定网络三元组、规则、市场/epoch、轮次/报价nonce、资格身份/密钥版本、历史快照高度/承诺、来源/epoch/instrument、单位/整数、观测范围/承诺及来源/采集时间、声明有效高度。没有混入钱包nonce或共识view。

布局为533字节None或541字节Some，Option tag偏移508。None宿主不得携带隐藏非零value，Some0与None不同；按正且只可收紧541的预算、完整header/长度/Option顺序严格拒绝未知/截断/尾随。所有错误返回nil/zero对象/zeroID，返回载体复制。全部字段宽度、偏移与确定错误顺序见 README 和 [候选规范](../../protocol-freeze/quote-report-candidate.md)。

ReportID候选是完整规范字节的单次SHA256，不是签名算法/prehash选择、签名证明或有效价格。价格是LE32整数载体，旧quotemedian为BE32，关联需要明确转换。零值、全u8精度、最大数值及倒序高度是可表达声明，不能据语法放行市场资格、时效或风险使用。来源时间缺失不由本机采集时间替代，承诺不代替可获得/可验证证明。

## 独立事实和真实执行

另一作者依据文本契约且未读取Go生成独立标准库Python资料：8完整报告/ID、53解码（2合法+51拒绝）、12编码（2合法+10拒绝），**73固定事实**。涵盖独立字段pattern、最大u64/256位、chainID与price最高位、None/Some0、语义未批准边界、header跨用途、截断、Option/长度、多错优先及正好预算。

初生成实际exit0，UTC08:28:15，早于Go正式运行；[generation-command.json](quote-report-2026-10-12/generation-command.json) 保存实际命令/raw、Python及corpus完整snapshots、同次运行来源。正式运行前只格式化本批新增资料/实际修改CI，并对格式前后corpus深比较相同；没有重生成或缩减事实。

[final-python.json](quote-report-2026-10-12/final-python.json) 为distinct final replay，同次 [final-python-runtime.json](quote-report-2026-10-12/final-python-runtime.json) 记录CPython3.12.14、实际executable和加载模块文件SHA；内建无文件模块不伪造文件来源。脚本自身exclusive写输出，未沿用上批会提前退出的runpy包装器。

[final-native.json](quote-report-2026-10-12/final-native.json) 保存 **实际10命令全0，Linux 7顶层 / 106 PASS，无FAIL/SKIP，12源码/配置绑定稳定**。Go1.24.6 Windows宿主明确Linux/amd64/CGO0、offline/local/readonly与隔离cache；新包gofmt/vet及ELF64-LE-x86_64机器62构建后，在WSLUbuntu-22.04实际执行，不是Windows产品构建。20份stdout/stderr直接Buffer写入并核SHA/字节数，WSL UTF16LE宿主警告原字节保留。

root external-package Go测试消费全部73事实，成功预算分支对照独立完整fields/raw/ID，拒绝分支核错误code及零返回。另实际执行26声明字段单独变化的字节/ID绑定、533+541=1074个proper-prefix拒绝、时间None/Some0、隐藏value、预算先行与输入/输出隔离。1074是循环调用数，不冒称1074独立PASS或SHA256无碰撞证明。未重复旧包、模型、采集HTTP、手机预览或资金测试。

## 审查及修复边界

正式Go前独立审查发现root测试原把error=null的四个合法预算边界全部送拒绝分支，且把不同encode/decode家族复用ID当全局重复；已改为成功/拒绝分别验证、family内唯一及命名前缀，并固定全部layout/scope/count、未知字段与尾部检查。生产wire、独立Python事实不变；这是预运行静态修复，没有虚构失败Go执行。一次只读旧文件路径猜测失败，随后从实际borsh路径读取，未影响源或作为验收。

生产作者的 [cross-review.md](quote-report-2026-10-12/cross-review.md) 只审他人test/Python/corpus，排除自有实现；另一独立作者的 [engineering-review.md](quote-report-2026-10-12/engineering-review.md) 核当前完整source/raw/ELF/provider与初生成关联，无重复功能测试。它们为局部工程审查，具名专业/全协议模型/原生批准仍not_run。

## 状态与下一步

新增6 draft至候选0.20.0 / 169，旧163artifact元数据/版本/LF不变；node go.mod和旧依赖不变，CI只加入新Python replay/upload配置，远程未运行。完整冻结ready=false / 41pending，M0.04 in_progress / not_release_ready，不据新字节模块关闭F6报价权限或M0。

生产报价signsuite与proof schema、密钥注册/市场资格/历史snapshot、nonce/重复冲突、coverage/半数/时效/来源恢复、数据可用性、确认后价格生效/risk顺序仍未完成；没有签名、真实P2P发送/接受、报告池或有效价格状态。账户资金、完整共识恢复及钱包设备安全签名/逐笔Agent提交、Android/iOS/race和具名专业审查仍未通过。下批沿完整报价身份/公开认证与F2/F3交易签名领域依赖推进，不重复同源codec验证或预览打包。

本批进程均退出，ignored ELF/cache保留，无真实秘密、旧sol网络、外部行情、AI API、手机操作或Windows交付。源码/raw/provider/ELF/review关联、旧artifact保护、格式/静态/冻结严格ready拒绝与handoff:sync/check保存 final-closing.json；源码摘要是观察点，不代替验收或完成版本。

首收尾 final-closing.json 的两条格式命令均0，随后helper误将cross-review的未关闭发现计数0与空array比较，关联检查失败；原报告/raw保留。这不是功能测试或审查失败，仅修helper明确检查literal0或empty array，生产/Go/Python/source不变且不重测。最终关联/冻结/交接另存 revised-closing.json。
