# 报价公开验签事实与 Go 消费测试交叉审查

审查者 `/root/quote_proof_owner`，2026-10-12，结论：在下述限定范围内 `passed`，未关闭发现为空。本人是新 `proof.go` / API 的作者，本记录明确排除该生产实现的自审；只审 root 编写的外部包 `proof_test.go`、另一作者的独立 Python 与固定 JSON 事实。没有执行 Go、Python、签名生成或事实重放。

固定语料静态计数为 2 个公开合成 key / PoP、8 条专用 key 名称、64 条报告签名事实，其中 6 成功、58 拒绝。拒绝分类为 NETWORK 6、SIGNATURE 30、KEY_ID 2、KEY_VERSION 2、UNVERIFIED_KEY 1、SIGNATURE_LENGTH 3、REPORT 8、LIMITS 3、RESOURCE 3。计数来自读取固定 JSON，属于材料计数，不是本审查者运行密码学测试的结果。

## 已核对的消费与边界

- Go loader 拒绝未知顶层 / typed 字段与尾随 JSON，核对 format、version、完整 contract、2 / 8 / 64 家族规模及各家族非空唯一 caseID。2 个公开 key 只通过旧 `VerifyPoP` 获得 opaque `VerifiedKey`，没有由公开 scalar、裸 key 或 bool 绕过该 factory。
- 8 条 key 名称逐条调用新 `QuoteKeyID` 并核对独立固定摘要；完整 preimage 宽度 / domain 在 Go 中检查，完整 165 字节与网络、版本、公钥关系由独立 Python 从文本契约核对。不是 Go 输出反向生成预期值。
- 64 条签名事实逐条调用 `VerifyRaw`。58 拒绝逐条核对稳定外层错误、零 match 与全部 3 个零 getter，REPORT / SIGNATURE 保留组件错误；6 个成功逐条核对返回声明、ReportID 与 QuoteKeyID。
- 正例包含 None、Some0、SomeMax u64、keyVersion 0、533 收紧预算及零价格 / decimals255 / 倒序声明高度。成功仍仅密码学匹配，测试没有将这些值视为报价资格或有效价格。
- 负例覆盖各声明字段的代表字节修改、网络和 keyVersion 假设不同、key 名称 / 给定 key 不同、正确 key 名称下的错误签名者、ReportID prehash、Basic DST、PoP / key domain / 旧 PREPARE domain 替换、identity / 零值 / 非规范 signature、完整消息 option / domain / version / purpose / 长度以及预算优先顺序。此范围不是对每个 533 / 541 字节的穷举变异。
- 输入在成功返回后整体修改、getter 返回的数组 / 声明修改，不改变再次读取的私有 match。4 个 goroutine 共享只读输入和已 PoP key；并发测试不包含并发写 slice，也不能代替 race 验收。
- root 在首次正式 Go 执行前把 network helper 改为明确的 3 项 list，每项独立复制；不再以字段内容作为 map key，避免内容相同导致字段被覆盖。审查核对的是已修改的测试源码。
- Python 从完整 SFQUOTE1 / SFQKEY01 文本布局推导原始字节和 SHA256 名称，使用固定标准 POP / signature DST、公开测试 scalar 1 / 42，不读取新 Go。正常模式逐条重放固定事实，生成模式和输出使用排他创建；本审查者没有调用任一模式。
- Python 在同一执行中记录实际加载的 provider 文件 / 原始摘要、distribution METADATA / 版本与锁定 requirements、实际 runtime、输入源码 / corpus 摘要。主证据仍须绑定真实外层命令 exit、raw outputs、ELF 和当前测试源码；本静态审查不代替这些运行证据。

完整历史权限、市场资格、nonce、防重放、来源真实性、时效、coverage、有效质押、链确认、风险生效、原生钱包资金与专业审查均未在该消费测试中实现或批准。Windows 交付取消继续适用。
