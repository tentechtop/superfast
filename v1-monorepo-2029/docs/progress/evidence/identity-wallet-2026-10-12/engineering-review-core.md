# 身份、唯一权益和证书组合独立工程审查

审查者：`/root/wallet_confirmation`，2026-10-12，批次 `F2-IDENTITY-WALLET-20261012`。结论：`passed_with_scope_limits`。这是独立 AI 工程审查，非具名专业协议、密码学或资金安全批准；不关闭 F1–F8、依赖安全和原生门槛。

本审查者没有编写本次 keyidentity、stakeview、Go/Python 组合、根集成规范或 CI/check 改动。审查者编写了钱包授权候选，因此**不独立审查或批准自己的钱包源码、测试和授权安全性**；其独立审查由 root/另一 owner 保存。本报告对根集成规范中的钱包段只确认其未宣称真实 UI/资金能力，不替代钱包审查。

## 已核对范围

静态审查 keyidentity 的固定 header/布局、网络三元组、声明和公开点检查及其 Go/独立 Python 固定资料；stakeview 的唯一 position 计数、独立资格/分母、完整公钥映射、精确整数和承诺/复制；新隔离 identity-stake-interop 的声明→keyID→PoP→权益/上下文→位图→QC1/QC2/TC raw-message 检查；新集成规范、测试 provider 版本锁及 Ubuntu CI/check 接线。准确路径和审查时 LF 摘要见 [机器报告](engineering-review-core.json)及[只读证据关联](engineering-review-association.json)。没有复跑测试、编译、业务、旧检查、网络或平台构建。

keyidentity 对 pure Ed25519 的 237 字节实际声明验签，四类对象精确宽度与未知 tag/suite/版本拒绝符合本候选布局。派生名称包含完整 chainID 的全部 256 位，网络与用途明确分离；nonce/请求激活高度签入，但不参与持久 keyID。声明验签结果没有所有权、PoP、注册、nonce 历史、生效或权益权威。本候选的数学解压和 complete 加法思路对照 [RFC 8032 §5.1.3/5.1.4](https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1.3) 作工程核对，纯变体入口对照 [Go1.24.6 Ed25519 源码](https://raw.githubusercontent.com/golang/go/go1.24.6/src/crypto/ed25519/ed25519.go)。`[L]P=identity` 的严格 prime-order 准入是项目额外 draft 条件，未冒称 RFC 强制规定；自写公开数学检查仍需专业审查与成熟 provider/资源评估，不能据本报告上线。

stakeview 全局拒绝重复 positionID，包括改变 owner、validator、金额或资格的重复行。共识按 validator 聚合，治理按 principal owner 聚合，布尔资格分别处理；只检查调用方假设，不按本机在线或签名者删分母。映射须恰好覆盖完整共识集合，重复 validator/key、缺失和多余映射拒绝。每笔工具金额≤256 位，聚合精确 big.Int 可超过该宽度；排序与承诺绑定全部账目/映射，并将只治理变化也绑定进候选 setDigest。输入量先有界，预算失败拒绝整体。保留私有状态，返回金额/数组/上下文复制；nil/零值视图拒绝。稳定本金 ID 与资格历史本身没有认证，不能以候选唯一 ID 检查证明真实资金未重复发行。

隔离组合逐份校验声明网络/validator/BLS carrier、规范派生 keyID 与实际 raw-key PoP；构造映射后保留 UnauthenticatedView。使用规范排序后的完整 members 关联 PoP key，反转输入顺序不会改变 bitmap/key 对应。权重由完整候选集合 `3Y>2W` 判断，不从选中签名数计算分母。QC2 先分别检查内联 QC1 的 PREPARE 签名，再验证外层 COMMIT 签名；不是拿一个聚合签名替代两阶段。固定 Python 期望在 Go 执行前构造，不调用 Go；新 oracle 使用独立 py_ecc 与 bundled cryptography。代码仅在 `_test.go` 的未导出组合中返回检查错误，没有 ValidQC、FinalProof、投票或账本应用 API。

CI 仍仅 Ubuntu；两条 pip 命令使用 folded YAML 与测试依赖明确版本，实验 BLS 使用独立 target，Ed25519 provider 位于 Python prefix。root check 在 Linux 接入独立 test module，production node go.mod 保持独立；shared TS/client 测试入口包含新授权测试。远程 CI、race 和该 host 上的 package install 尚未运行，配置不能作为实际通过证据。没有恢复 Windows product 构建、打包或工具链安装。

## 证据关联与已处理事项

只读关联核对实际通过：三份新 native report 的 22 条 commands/44 份原始 stdout/stderr、33 份 native source bindings（含重复依赖关联）、共 40 份 Go/Python source bindings、7 份 provider bindings，以及三个 ELF64 LE x86_64 文件与实际 WSL 命令/output。raw PASS 数与报告一致：keyidentity 8 顶层/45 名称、stakeview 7/42、interop 3/38；没有 FAIL/SKIP。这里只验证现存 bytes/记录的对应关系，没有再次执行 ELF。

原生成 identity-stake oracle 的 provider 绑定仅含 Python wrapper，审查提出补上实际 cryptography `_rust.pyd` 并说明来源，同时将“owner-signature”改为“declarer-signature”。root 已修复并正常重放改变后的 oracle，`final-interop-python.json` 绑定当前源码、五个 provider 文件和九份固定案例；旧生成报告保留为旧观测。没有要求复跑同源码已通过的 Go 组合。

keyidentity Python 初始生成原始 stdout/stderr 未单独保存。owner 以 [实际工具回执](../f2-identity-wallet-2026-10-12/keyidentity-python-receipt.json)补记原 argv、chunk/exit 0 和生成 report 摘要；本报告明确只关联 report 与当前源码/provider，**不补造原始流摘要或该调用的直接 runtime-version 观测**。stake Python 六份固定参考报告亦只作为记录范围内的资料事实，不扩大为原始命令流。

## 限制与后续门槛

未发现本次限定范围内尚未关闭的 actionable 工程问题。没有声称证明真实历史/可信起点、声明人账户所有权、注册/轮换/nonce 激活、公钥/本金追责、资格状态机、PoS 资金账务、F1 完整最终证明、全消息/分片/持久化、Android/iOS/Hermes、真实 UI/签名、遥测性能或专业协议/密码学正确性。关键依赖仍未完成，所有新增候选保持 draft。钱包独立审查、安全依赖及完整冻结门槛由根进度分别管理，本报告没有发放运行链或真实资金许可。
