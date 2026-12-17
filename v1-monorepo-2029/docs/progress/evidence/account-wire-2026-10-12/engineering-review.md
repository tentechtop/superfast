# 原生账户声明字节工程审查

日期：2026-10-12。审查者：`/root/account_wire_reviewer`。结果：`passed`，未关闭发现为空；这是跨作者 AI 工程审查，不是具名协议、资金或密钥专业批准。完整逐项源码及证据摘要见 [engineering-review.json](engineering-review.json)。

本审查读取其他作者的 `accountwire` 生产包、root 外部测试、独立 Python/固定事实、书面契约和实际运行材料。审查者未执行 Go、Python 或业务测试；仅核对已有文件、哈希、字节关联与保存审查。

## 源码与契约

两个未签 native-account 变体严格对应 317/285 字节；独立 SFTXPRE1 域、版本、用途与入口、三项网络、规则、主体、代际/nonce、期限两端、费用/资源上限、目标及转账金额全部覆盖。CloseAccount 无金额字节，隐藏非零 AmountLE 宿主值拒绝。头部、类型、完整长度、方向预算及错误优先级与契约一致；编码失败为 nil，解码失败为完整零对象，数组/输出不保留输入别名。零金额/地址、最大载体和反向高度只是语法，未被提升为可接受操作。

## 预执行修订

生成 corpus 的 contract metadata 起初不在临时 Go loader 中；最终 loader 以完整强类型消费 17 个 metadata 字段，并严格核对 16 个 intent 字段、4 statements、63 decode、24 encode、12 positives 及非空唯一 case ID。初版 Python 的 6 个字面锚点只在生成时运行，修订 verify_anchors 使每次重放都核对。两项均在正式 Go 前修复，原生成命令、raw、全部原稿与修订记录保留；没有重新生成 corpus，也不是 Go 失败。

## 已有实际材料关联

核对正式 10 条命令的真实零退出码、20 份 stdout/stderr 原始字节、12 个稳定 LF 源码绑定、目标 Linux amd64/CGO=0 与实际 ELF64 机器类型/大小/SHA256。已有 WSL 输出为 4 个顶层测试、107 个 PASS 名称，没有 FAIL/SKIP。独立 Python 重放为 87 分支事实（63 decode/24 encode，12 正例/75 拒绝）、4 个完整声明及 6 个实际字面锚点。没有重复运行旧测试或本批功能。

生成另有 2 份原始输出；生成和正式重放各 62 个实际 runtime 文件及解释器摘要逐项相符。生成 **main** 与 source 关联原始 source snapshot，正式重放关联修订 live source；未错误地用新 source 否定旧证据。解释器启动加载的 _distutils_hack 如实记录并核摘要，字节参考算法没有外部库依赖。原 corpus、pre-format snapshot 和最终格式化 corpus 的 JSON 内容相同。旧 186 个登记产物的 metadata、version 与 LF 摘要均保持。

## 保留范围

这只通过未签字节载体工程分项；完整 F1-F8、最终整数/签名与原生/EVM 映射、可信状态/模拟、账户费用和关闭原子执行、真实 Android/iOS 逐笔安全签名及专业验收未完成。没有运行链、钱包资金、远程 CI、Windows 交付或里程碑完成标签。
