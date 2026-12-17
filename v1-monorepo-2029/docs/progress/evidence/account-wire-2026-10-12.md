# 原生账户未签字节编码实际证据

F2-F3-ACCOUNT-WIRE-20261012 / M0.04，2026-10-12。新增 [accountwire](../../../superfas-node/internal/protocol/accountwire/wire.go) 完整表达原生币转账与关闭账户，复用原 Borsh / NetworkContext。它是未签声明编码器，尚无签名、交易 ID、账户/费用执行或钱包资金闭环。

## 实际完成

专属 `SFTXPRE1`、版本/用途/入口及两种操作 tag，加上全部网络三元组、规则、20 字节发送者、代际/nonce、有效高度双端、总费用/资源/单位费率预算、20 字节接收方。转账包含完整 LE256 金额，恰好 317 字节；关闭恰好 285 字节，没有金额字段，host 隐藏金额非零拒绝。全部 16 个宿主字段保留，不经过浮点转换。

未知头、用途、入口、kind、超限、截断或尾随按 [固定顺序](../../protocol-freeze/account-wire-candidate.md) 拒绝；失败返回 nil bytes 或完整零对象。成功分配输出，解码复制全部值数组，不保留 raw 输入别名。两方向字节预算独立且均先验证配置。

u64/LE256 是候选载体，不固定最终账本位宽/币制/原生 EVM 序列。零地址/金额/预算、最大整数或反向高度仅可表达，不能据此接受交易。资产隐含唯一原生币，未扩充为任意资产、订单、合约调用或 Ethereum envelope。关闭接收地址入完整声明，实际余额减费用和关联权益保护需后续权威执行。

## 独立样本、修订和真实执行

独立 Python 只读取书面契约，标准库算法构造 4 份完整声明、87 分支案例（63 decode / 24 encode，12 成功 / 75 拒绝）。6 个字面字节锚检查偏移、宽度、端序和变体。仅一次生成实际退出 0；源码、初资料、书面契约、生成记录及 stdout/stderr 原字节按不可覆盖方式保存。

正式运行前交叉审查指出两项问题：root 严格 loader 尚未声明 fixture 的 contract metadata，ID 判空在前缀拼接后失效；参考程序字面锚只在生成时检查，却在普通重放报告 6。root 改为 typed 消费全部 17 项 contract metadata，固定 4/63/24 和 12 成功，并先检查原 ID；参考程序每次 verify 执行全部 6 锚和家庭 ID/数量检查。初始源码 `d828bb71…` 和修订源码 `918a1f4d…` 分别完整保留，[修订记录](account-wire-2026-10-12/reference-revision.json) 说明原因；87 个资料对象没有改变或重新生成。这些是静态修订，没有 Go 测试失败。

[首次正式运行](account-wire-2026-10-12/final-native.json) 的 10 条命令全部退出 0：限定新资料/文档/CI 格式化及检查、独立 Python 重放、Go 版本/目标确认、gofmt、仅新包 vet、Linux ELF 编译、WSL 环境与原生运行。Go 1.24.6，linux/amd64，CGO=0，local/offline/readonly，隔离编译缓存。没有重跑旧包功能、旧模型、行情 HTTP、手机或 Windows，也没有重复已验证的旧依赖 mod verify。

实际 Linux 4 顶层、107 个 PASS 名称，无 FAIL/SKIP。完整原始声明与 87 分支逐一核对全字段/bytes/错误及 nil/zero 失败；四份声明全部合法长度以下前缀拒绝并不泄漏字段，另验证输入输出复制和两个预算方向。PASS 数量不冒充独立案例数量。

12 项源码/配置稳定绑定，20 个正式 stdout/stderr 原始 Buffer、ELF 头/机器号/大小/摘要及 WSL 执行路径相互关联。Python 3.12.14 同次记录 62 个真实 runtime 文件及 executable：包含源码、标准库/原生模块及解释器启动加载的 `_distutils_hack` 等实际来源，算法不依赖第三方库。不把启动 provider 隐藏为“全部标准库”。生成阶段旧 `__main__` 摘要使用初源快照，正式阶段使用修订源；最终 raw 资料与格式化语义单独关联，见 [收尾记录](account-wire-2026-10-12/final-closing.json)。

## 审查、登记及剩余范围

[交叉审查](account-wire-2026-10-12/cross-review.md) 由生产作者只审他人 test/ref/资料/doc/CI；[独立工程审查](account-wire-2026-10-12/engineering-review.md) 检查生产、测试与 source/raw/ELF/runtime/修订关联。未重复执行功能，未解决发现为空，不代替具名专业批准。

登记 6 新 F3 draft 产物，candidate 0.23.0 / 192；旧 186 个版本、状态、metadata、LF 摘要及节点依赖保留。完整冻结仍 ready=false、41 pending，M0.04 in_progress / not_release_ready，不打里程碑完成 tag。CI 仅追加参考程序与证据上传配置，未运行远程 CI。

接下来集中完整资金签名/恢复/envelope 与地址控制、最终金额/nonce/代际及原生 EVM 映射、费用和关闭原子执行、可信模拟/展示与逐笔安全设备签名；报价历史资格/快照、覆盖与时效、全共识/恢复/原生专业门槛继续未闭合。只读服务 ready=503 与钱包尚无资金业务的实际状态不变，Windows 交付继续取消。
