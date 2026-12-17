# 报价签名匹配独立工程审查

2026-10-12，reviewer /root/quote_proof_reviewer，结果 passed。独立审查其他作者的专用 QuoteKeyID、完整 raw 单 PoP 键公开签名匹配、新 Python 固定事实与已有原生证据；未重新执行功能测试，不能代替具名专业密码学/协议审查或完整 F1–F8 冻结。精确绑定与事实见 [engineering-review.json](engineering-review.json)。

SFQKEY01 的165字节名称绑定完整 network、u64 reporter version 与规范公钥，独立于旧身份名称。VerifyRaw 对同一私有快照进行严格解码、SHA256 报告 ID 与标准 MinPK POP 原消息单键匹配，严格96字节附件，无 ReportID prehash、部分字段或裸key/布尔旁路。调用者预期网络/版本仍只是输入假设。错误顺序、全部失败零 match、零 getter 拒绝、成功状态私有不可变及值复制与契约一致。

正式 Go 前，README 已把“辨别合并签名”改为单key API边界，避免宣称能区分数学等价的生成来源，Go/API未改。独立初次 Python 真实生成63事实后，仅单独新增并执行1个零价格/255精度/None发布时刻/倒序高度的真签名正例；首63对象及其初始源码、完整fixture、命令原始输出均保留。最终正常 replay 读取64事实：6成功、58拒绝，另有8 key名称/2 PoP；补充源/输入/输出/driver完整snapshot链条相符，当前fixture与补充输出和pre-format原始字节相同，格式没有改事实。

已逐一复算11项命令的22份原始 stdout/stderr、20项当前 source/config LF摘要、初次与补充命令的4份原始流和所有完整snapshot。Linux实际5顶层/77唯一PASS，无FAIL/SKIP。ELF64 little-endian x86_64，5470217字节，SHA256 40bb9a8fc943dd2ce614b1c4436291fb07856cbe22fd24230f8301a4a6cc19a9；现有Windows Go1.24.6宿主只构建Linux amd64/CGO0，在既有WSL实际执行新单包一次。离线 readonly 模块verify/vet通过，没有运行旧包功能测试或更改生产依赖。WSL stderr为localhost代理提示，exit0，本包不联网。

三个 Python 动作各130个实际loaded provider文件和11份distribution metadata摘要与当前缓存相符；最终wrapper同次实际stdlib模块/CPython executable摘要相符，内建_json无独立文件未虚构摘要。独立按文本布局重组8个165字节名称并核对固定preimage/摘要；这属于资料与执行关联审查，没有重新运行oracle或以Go重生成期望。

签名匹配不认证行情、注册/轮换、资格、nonce历史、完整质押分母、coverage/半数、时效/外部证明、HotStuff-2最终确认或risk生效。生产suite、运行链/钱包资金、Android/iOS/race/远程CI及具名专业审查仍未完成，M0不因本分项验收完成，不创建里程碑完成标签，Windows交付继续取消。
