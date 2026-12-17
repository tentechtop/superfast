# 账户完整封装候选源码审查

日期：2026-10-13。审查者：`/root/proof_source_finish_review`；Python/JSON 二次只读审查：`/root/proof_source_finish_review/python_static_check`。结果：`passed`，`unresolvedFindings: []`，`professionalApproval: false`。九个本批源码、规范、向量与 CI 文件的 LF SHA256 见 [source-review.json](source-review.json)。

这是其他作者代码的独立 AI 工程源码审查。审查者只读取文件、检查 JSON 数据及计算哈希，未执行 Go/Python 功能测试、构建、ADB 或旧套件；实际 Linux 命令、provider 加载及 ELF 关联由 root 分别保存，不从源码审查推定通过。

## 核对结果

三个独立 8 字节域、完整 Borsh 头和 raw、285/317 字节 raw 与 366/398 字节 envelope、范围预算及固定拒绝顺序一致。raw 的全部网络、规则、sender、代际/nonce、高度、费用、目标与金额进入签名。标量严格范围、拒绝 high-s、仅 0/1 parity、x=r 未压缩恢复及签名复验明确，恢复公钥的完整 Keccak 地址须与 sender 相同。错误固定且失败返回完整零值。

成功 Match 的状态私有，输入及每次 Snapshot 的 envelope 均独立复制；公钥、签名、digest、ID 和 intent 为值类型。旧 intent/NetworkContext 只核对与复制有关的类型形状，不扩大为旧 codec 算法重审。

Go 测试绑定完整 contract/layout metadata、六个字面锚、显式齐全的 16 个 intent 字段、4 个完整 fixture、60 个 envelope 和 10 个 digest 事实、7 正例/63 拒绝、全部 16 个签入字段 tamper，且枚举 398+398+366+366=1,528 个 proper prefix。复制、零值和独立并发调用有对应测试源码。本段描述覆盖设计，未声称审查者执行这些测试。

Python 的 Keccak 仅使用标准库整数运算，legacy suffix/padding、24 轮常量和旋转/置换一致；两个 Keccak 锚及四个公开公钥/地址锚在生成和重放时均检查。secp256k1 公开测试数学独立使用 py_ecc。Python 重放 70 个分支事实，不自行校验完整 metadata 或遍历 prefix；后两者由 Go 测试绑定，证据不得混用。

新 Go 依赖锁在隔离 go.mod/go.sum 内；本批 CI 包含 reference 重放、证据上传及显式仅 Linux 的 account-proof Go 步骤。远程 CI 未因此宣称已运行。

## 保留边界

候选只证明公开地址与完整签入字节的控制关系，不选择生产签名 suite、地址派生或交易格式，不认证余额、nonce、当前规则或本笔用户确认。Match 不是 AcceptedTransaction、SignPermission、SimulationSuccess 或 AppliedState。完整协议冻结、安全、账户原子执行、可信模拟、真实 Android/iOS 设备签名与专业门槛仍未完成；旧 201 产物和原生产节点依赖不改，Windows 交付不恢复。
