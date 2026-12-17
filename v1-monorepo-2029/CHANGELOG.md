# Changelog

每个完成的里程碑在这里记录软件版本、实际能力、验证证据和限制，版本关联本地 Git 提交及 annotated tag。完整规则见 [里程碑版本管理](docs/milestone-versioning.md)。

## Unreleased

当前 M0 工程与完整协议冻结仍在进行，没有完整里程碑发行版本。

- 已实现隔离的协议编码、身份/权益、同步日志、报价权重算术与 Hyperliquid oraclePx 采集/精确整数换算等开发前置。当前报价采集分项见 [验证记录](docs/progress/evidence/hyperliquid-collector-2026-10-12.md)。
- Android 钱包和管理端新增共享 AI 设置、实际模型/思考选择及文本对话。两端 x86_64 APK 已在 Android16 模拟器安装并连接用户的本地 API，钱包设置冷启动恢复及管理端切工作区/取消分项通过；详细范围见 [AI 产品联调](docs/progress/evidence/wallet-ai-chat-2026-10-13.md)。完整链、创建/导入、账户资金、设备安全签名与 Agent 真实交易闭环尚未完成。
- 新增钱包共享完整签名候选封装，已与隔离的 Linux Go 恢复验证器实际互操作；仅公开固定资料，不提供设备签名、资金提交或回执。见 [衔接记录](docs/progress/evidence/account-envelope-client-2026-10-13.md)。
- 新增隔离的助记词恢复与公开地址派生候选，修正NFKD的stream-safe差异；仅公开资料验证，产品创建/导入与设备签名尚未完成。见 [恢复前置](docs/progress/evidence/wallet-recovery-profile-2026-10-13.md)。
- 新增完整签名封装到账户计算、原子内存提交及完整开发回执的连接器；实际共享编码由 Linux 新组合消费。给定状态仍未认证，产品设备签名与真实链回执尚未完成。见 [提交前置](docs/progress/evidence/signed-account-execution-2026-10-13.md)。
- 新增内部原生签名 provider，已在 Android 模拟器执行公开固定资料，并与共享封装及 Linux 验证器互操作；ARM64 仅构建。设备安全包装、用户逐笔授权与产品钱包仍待完成。见 [原生签名前置](docs/progress/evidence/native-signature-provider-2026-10-13.md)。
- Windows 当前交付已取消，保留历史材料。
- 新增 Android 原生包装钥匙内部适配，构建及真实无安全锁拒绝分项通过。模拟器尚未设置安全锁，用户选择先继续其他开发，密钥创建/认证正路径保持未完成。见 [原生适配记录](docs/progress/evidence/android-vault-key-2026-10-13.md)。
- 新增本地密文容器 C 编解码，已在 Android 模拟器验证完整结构和固定拒绝；用户随后已选择恢复地址方案 A，原生秘密加密保管、设备认证与逐笔签名仍未完成。见 [保管前置](docs/progress/evidence/wallet-native-custody-2026-10-13.md)与 [实际方向决定](docs/progress/evidence/wallet-key-profile-decision-2026-10-13.md)。

以上不是已完成里程碑或正式发行承诺。验收状态以 [current.json](docs/progress/current.json) 及其证据为准。
