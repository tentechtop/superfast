# F2 core 独立工程审查（2026-10-12）

审查者：`/root/core_batch_reviewer`，独立于本批实现者。结论：本次限定工程范围通过审查，未发现未解决的可操作代码问题；这不是专业密码学、协议安全或上线批准。

## 范围与代码结论

- `verify` 使用严格压缩点入口；私有、不可由普通调用者构造的 `VerifiedKey` 只从成功的标准 PoP 检查产生，零值拒绝，返回公钥为副本。聚合入口拒绝重复规范公钥与身份聚合公钥，并在 pairing 边界检查曲线、子群与非身份条件。
- 两个标准 POP DST 分离。PoP 验证规范公钥字节；聚合验签使用一个完整原始 message，无自动 prehash、本地前缀或套件回退。大小及 signer 工作预算只能收紧，不是协议验证者人数上限。
- `certwire` 只产生 `UnverifiedQC1/QC2/TC`：精确头、长度、完整集合位图宽度/padding、预期 Context、复制隔离，以及 QC2 内唯一精确 inline QC1 的 Context/view/block/prepareID 关联。签名点、权重、可信历史及最终性都不由此包认定。
- `certificate-interop` 为私有测试连接器：每个 QC2 阶段分别做完整集合 Tally、选中公钥 PoP、完整 PREPARE/COMMIT 原始 message 聚合验签。恰好 `60/90` 权重拒绝；打乱输入成员后，快照和位图对应公钥都按相同成员 ID 排序。失败分为 syntax/weight/crypto；缺失固定语料直接失败。
- Python 参考直接构造字节并使用固定 py_ecc 8.0.0，不读取 Go 期望输出。源目录及两个 DST 的检查已补齐。`composite-key-wrong-proof` 仅证明错误 PoP 被拒绝，不宣称完成经典 rogue-key 攻击验证。

## 已执行证据关联

审查者没有重跑通过的业务检查；读取父任务保留的命令、原始输出、源码绑定及二进制，独立核对 SHA256/大小和测试输出计数。

| 证据                            | 实际记录与核对结果                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `final-native.json`             | 15 条命令实际退出 0；30 个原始 stdout/stderr 文件摘要与大小匹配；19 个 LF 源码绑定匹配；sourceStable=true |
| crypto Linux ELF                | 6 个顶层测试，58 个 PASS 名称，0 FAIL/SKIP；原始输出和 ELF64/LE/x86_64 摘要匹配                           |
| certwire Linux ELF              | 6 个顶层测试，21 个 PASS 名称，0 FAIL/SKIP；原始输出和 ELF 摘要匹配                                       |
| interop Linux ELF               | 4 个顶层测试，34 个 PASS 名称，0 FAIL/SKIP；原始输出和 ELF 摘要匹配                                       |
| `final-verify-python.json`      | 5 个 key PoP、32 个固定案例；结果逐项匹配语料；3 个 LF 来源、4 个 provider 文件摘要匹配                   |
| `final-certificate-python.json` | 15 个固定案例；syntax/weight/crypto/none 分类逐项匹配；4 个 LF 来源摘要匹配                               |

编译器是已安装的 Go 1.24.6 Windows 宿主，目标明确为 `GOOS=linux, GOARCH=amd64, CGO_ENABLED=0`；三个 ELF 由 WSL Ubuntu-22.04 `--exec` 实际执行。这不是 Windows 构建或安装交付。只读并发检查不等于 race detector 验收。

新 interop 测试模块的最终 go.mod 仅增加固定 gnark-crypto v0.19.2、bitset v1.20.0、x/sys v0.30.0 的间接依赖；本批生产节点 go.mod 未改变。go.sum 与已有隔离点模块相同。`go mod verify` 是缓存摘要检查，不是漏洞或密码学审计。

上述三份最终报告的原始 SHA256、最终代码/模块锁绑定和 ELF 摘要见相邻 `engineering-review.json`。生成阶段 wip 报告保留原始历史，不替代最终绑定。

## 保留门槛

专业密码学/协议审查、完整 48 项证书契约矩阵、可信历史集合/注册/唯一有效权益、完整 FinalProof 与账本运行、Android/iOS 原生密码学、race detector、生产依赖选型及安全审计均为 `not_run` 或尚未实现。本批测试快照不提供历史权益权威，不能认定 ValidQC、HotStuff-2 最终确认、实际链或钱包资金可用。

审查过程修正：第一次只读摘要辅助命令把已是绝对路径的 provider 再拼接 cwd，产生 4 个路径错误；未改变文件或运行结果。改用原绝对路径后，四个 provider 摘要全部匹配。该错误不属于产品构建或测试失败。
