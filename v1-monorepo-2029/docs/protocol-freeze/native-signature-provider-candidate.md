# 原生账户签名 provider 候选

版本 0.1.0，draft，M0.04/F8，2026-10-13。本批解决现有 Go 公开验证/恢复候选不能作为设备秘密签名宿主的缺口：锁定官方 libsecp256k1，提供隔离 C 内部适配，构建 Android x86_64/arm64 的真实二进制，并仅消费明确的公开测试标量。不是产品资金签名 API，不提供 React Native bridge，不接真实密钥、Keystore 或节点 RPC，不降低完整冻结及原生/专业/逐笔资金门槛。

## Provider 与工程决定

候选 provider 为 Bitcoin Core libsecp256k1 v0.8.0，commit `6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d`，MIT。来源、原始下载体、SHA256、完整源码及许可证绑定由 acquisition 记录保存。以 TLS 获取官方 tag/ref/源码归属，尚未在本机用维护者 GPG key 验证，不能把网页 Verified 或归档 SHA 当成独立供应链/专业批准。

[官方 README](https://github.com/bitcoin-core/secp256k1/blob/v0.8.0/README.md)说明签名和公钥生成采用 constant-time/memory-access 实现，并提醒 Bitcoin 之外的用途仍须评估。这里引用的是上游设计属性，不是本批测量的侧信道结论。只启用 recovery，禁用 ECDH/Schnorr/extra keys/MuSig/ElligatorSwift/silent payments、上游 benchmark 和测试目标；CMake/NDK 使用已有工具，不安装 Windows 产品工具链。

采用 recoverable ECDSA、默认 RFC6979 HMAC-SHA256 nonce、无额外 nonce 数据。消息整数按曲线阶归约后进入 nonce 的 bits2octets，签名输出 low-s。公开 key 为 65 byte 无压缩，签名为 rBE32/sBE32/parity1；parity 只能 0/1，极罕见 recovery-ID 2/3 固定拒绝，不截断为合法 parity。与既有账户封装的完整 signing digest 和 low-s 恢复规则相接；不将本候选编码号当作生产 suite 分配。

这是已授权的原生依赖工程评估。生产派生路径、秘密宿主/认证、所有资金及管理签入内容尚未完整固定；不从 provider 选择推定已批准生产 profile、EVM raw 权限或软件发行。Android Keystore 的存在也不证明直接支持 secp256k1；后续安全包装和解封装必须实际验证，见 [Android 官方说明](https://developer.android.com/privacy-and-security/keystore)。

## 内部 C 边界

`tests/native/secp256k1-provider/` 为隔离消费者，不被两端产品导入。内部 opaque signer 由固定 32 byte 标量和显式 32 byte blinding seed 创建；先检查全部输入，标量要求 0<k<N。通过 provider 检查密钥并 randomize 私有 context，失败不返回 signer。此 seed 在测试中公开固定，仅验证 randomize 接线；不能当作生产 CSPRNG 或用户认证证据。

公开读取返回复制的 key，内部签名方法只接受恰好 32 byte digest 并输出 65 byte 值。正常返回的拒绝清零固定大小输出并给固定 code，不回传 key/seed/provider 原文；不可恢复的 provider 完整性故障由私有 callback 终止进程，不承诺继续执行、错误返回或全零结果。拒绝 null、错长度、非法标量；不支持 DER、27/28、high-s 或其他曲线。调用方只能传仍存活的合法 opaque signer、长度对应的可读/可写缓冲，不可并发释放或伪造指针，释放后的再次访问属于普通 C 未定义行为，不宣称可返回安全错误。释放清零自身持有的标量及可控缓冲并销毁 context；普通 C 内存、编译器/库内部副本、系统备份/崩溃及物理攻击的秘密擦除不被本批证明。

最低层密码学方法不证明逐笔确认。未来只能由受保护的原生钱包在完整解码/可信模拟与用户本笔核对后调用；不允许将它作为 Agent 可调用的 `sign(bytes)`，或由 JS bool/登录会话授予资金权限。native 认证、失效、设备保护、创建/导入、秘密显示和签后耐久任务接口另行集中闭合。

## 本批实际验收

- 独立 Python 只读既有完整公开账户 raw/digest，依据 RFC6979 和整数曲线计算新的确定性 low-s 签名、公钥与完整 envelope/ID；不读 C/provider 输出、不重跑旧向量生成器，不使用用户秘密。
- 新 C consumer 比较完整公开 key/signature；改变 blinding seed 不改变数学输出，重复同输入确定；非法标量、载体长度和失败零输出明确检查。digest=0、N、N+1 等验证 bits2octets，不能只用碰巧小于 N 的普通摘要。
- Android x86_64 与 arm64 实际交叉编译、ELF/ABI/provider/config/source/license 绑定。仅对已授权 emulator-5554 尝试新 x86_64 CLI，保持钱包前台和数据；不安装诊断 APP，不操作实体手机。arm64 未实际运行则明确 not_run，不把构建当运行。
- 已签输出以既有完整封装格式送入既有 Linux 恢复器的新输入，比较完整公钥/地址/digest/ID；仅新组合消费者，不重编或重跑旧验证器套件。
- 独立源码及实际原始流/资料/ELF关联审查，专业批准 false。失败保留后修受影响部分，完整 F8 不由局部通过提升。

钱包实际创建/导入、生产 profile、硬件/包装存储、原生用户核对、可信账户/模拟、持久提交与链最终回执仍未完成。
