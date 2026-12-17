# 钱包完整封装与 Go 恢复验证衔接

批次 `F8-ACCOUNT-ENVELOPE-CLIENT-20261013`，M0.04，draft。对应转账链路中“设备签名输出 → 钱包完整封装 → 节点恢复验证”的封装衔接前置；本批没有设备签名输出、创建/导入、生产提交或转账回执。

## 实现

新共享 `accountEnvelope.ts` 严格组装和解码既有 SFTXSEN1 候选，NativeTransfer 398 字节、CloseAccount 366 字节；复用旧 unsigned decoder，检查版本/suite、完整长度、r/s/low-S/parity，宿主与调用预算、固定错误和独立拷贝。只做语法与标量规范性，不产生恢复成功或资金权限。两端可复用同一模块，产品 UI 未增加诊断数据。

新 TS runner 真正解码/组装候选包。新隔离 Go CLI 在实际 Linux 进程读取这些 bytes，调用既有 accountproof 恢复验证器，输出公开身份、签名摘要和候选 ID。它不接受 packet 的预期字段作为验证结果，无链、RPC、余额修改或生产 AcceptedTransaction。新 checker 从独立旧公开事实核对实际结果，已配置 Linux CI 同一链路；远程 CI 未执行。

## 实际结果

- 首次本批 Node 测试工具返回 0，122/122、0 fail/skip，针对新封装消费者和宿主/复制/预算/标量。TAP 原始流未归档，首次同 shell 中先前 tsc 的独立 exit 未保留；观察记录注明限制，未重新跑不变的122用例。
- 后续独立格式、lint、产品类型、shared build、新 runner 5 命令实际0；14源绑定稳定。runner 60份资料中22份确实 decode→encode→decode，38份语法拒绝后保留原公开资料，不能称全部60由客户端生成。
- 实际 Linux ELF 5285412B，SHA256 `844a2d12973da9e97da34f61005617b2a410de112afe95014e707fc249fa978b`；13命令为9个0和4个预期输入拒绝1。60份被实际独立进程处理，5份恢复匹配、55份拒绝；5个公开key/address/digest/candidateID精确符合旧独立事实。
- 22份客户端语法成功中17份由真实恢复器拒绝（1 RECOVERY、16 SIGNER_MISMATCH），因此封装可读不等于验签成功。Go 输出 acceptedTransaction、fundsAuthorized、applied 全false。
- 将所有 packet 的预期码改为OK、预期公开key改为错误资料后，真实Go输出完全不变，证明此次实际验证未由预期元数据驱动。wrong-format、重复case、非法hex及超过1MiB载体实际固定拒绝、无成功stdout。
- 新 CI checker 首轮将 runner 的 encode=`not_attempted` 误写成 `not_run`，工具实际1；first snapshot/观察保留。只修该元数据词，工具实际0核对60/22/5/55，未重跑Go或Node套件，也未改变产品代码或放宽算法检查。

静态源码和实际资料关联由独立 agent 审查，专业批准为false。原247冻结登记内容/版本/摘要保持；新增8个候选 artifact，并不把完整冻结或M0/M3标完成。账户nonce/费用/激活、可信余额/模拟、设备密钥与逐笔签名、持久提交、最终确认及回执仍为后续链路前置。没有新诊断APK、没有重建/更改用户AI配置、没有Windows目标或工具链安装。

## 材料

同名目录保存 `node-first-observation.json`、`formal-validation.json`、原始命令流、`client-packets.json`、`linux-interop.json`、`go-result.json`、改变预期的实际输入、4份拒绝载体、`source-review.json` 和实际材料审查。源码、编译输出、加载的非stdlib Go包、ELF及输入/输出分别绑定；Node首次缺原始流不被补写为伪造原始输出。

新代码为共享封装和可复现的隔离互操作入口；它不是已跑通的钱包业务。设计依据见 [封装契约](../../protocol-freeze/account-envelope-client-candidate.md) 与已登记 [签名恢复候选](../../protocol-freeze/account-proof-candidate.md)。
