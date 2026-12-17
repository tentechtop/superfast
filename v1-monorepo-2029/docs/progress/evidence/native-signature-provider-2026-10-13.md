# Android 原生签名 provider 前置

批次 `F8-NATIVE-SIGNATURE-PROVIDER-20261013`，M0.04。现有 Go 恢复与派生包只处理公开测试资料，不能用作设备秘密签名宿主。本批增加内部 C opaque signer，并锁定 libsecp256k1 v0.8.0；实际 Android 进程产生的新签名已由既有共享封装和 Linux 恢复器验证。产品设备创建/导入、安全存储、用户逐笔签名与真实资金回执尚未完成。

## 实现和依赖

契约：[native-signature-provider-candidate.md](../../protocol-freeze/native-signature-provider-candidate.md)。源码在 `tests/native/secp256k1-provider/`：私有 context/标量、65 byte 公钥副本、32 byte digest 的 RFC6979 low-s 签名、固定错误/正常拒绝全零，以及 destroy 后可控内存清理。C 内部 API 没有 React Native/Agent 入口、秘密 getter、网络或资金许可。调用方须提供合法缓冲、存活指针及同步生命周期；不宣称能检测 UAF/伪造指针。灾难性 provider 故障终止进程，不伪装成正常错误。

官方 provider commit `6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d`，MIT。三个 TLS 下载体完整保存；2,440,876 B archive SHA256 `3fe9fd705f4fdf2fe90d6e04b6c1fedd7e8f244a119315886f6468f52c2dfc33`、189 源文件/许可证与锁文件逐字节关联。见 [provider-acquisition.json](native-signature-provider-2026-10-13/provider-acquisition.json)及 [reviewer-acquisition.json](native-signature-provider-2026-10-13/reviewer-acquisition.json)。GitHub 签名状态仅上游观察，本机 GPG 未验证；constant-time 是上游设计属性，本批没有侧信道测量或专业批准。

只启用 recovery，其余模块、上游测试/benchmark/示例及安装目标关闭，已有 NDK27.1/CMake3.22.1/Clang18.0.2 交叉编译 Android API24、16 KB 页对齐，不安装工具、不恢复 Windows 产品交付。Release 配置、实际编译命令、依赖表、ELF 头/段及所有原始流均保存。

## 实际结果

| 路径              | 实际结果                                                                                                                                                     | 证据                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 独立 Python       | 9 个新完整公钥/签名/恢复事实；6 协议封装及 0/N/N+1 摘要边界、独立字面锚；一次生成 exit 0                                                                     | [reference-generate.json](native-signature-provider-2026-10-13/reference-generate.json)、原始流及 source/corpus snapshots |
| Android x86_64    | ELF 1,253,456 B，SHA `caaf540405dca6983321969373e5a0783497a852741cf58870a97827705f5453`；emulator-5554 实际相同字节执行，9 vectors/156 assertions/0 failures | [native-validation.json](native-signature-provider-2026-10-13/native-validation.json)                                     |
| Android arm64-v8a | ELF 1,334,536 B，SHA `9efad69c371df4e8fb4613b10a300e325ea5fd06778c06a5ab612e47e6a8994b`；实际构建，运行 not_run                                              | 同上及独立 ABI cache/commands/readelf snapshots                                                                           |
| 新签名到验证器    | 实际原生输出 9 公钥/签名；其中 6 经既有共享 TS 编码并由旧 Linux ELF 验证，完整 key/address/digest/ID 相符                                                    | 实际 device stdout、native packets、Linux stdout及新 `interop.cjs`                                                        |

独立 Python 使用 stdlib HMAC/RFC6979 和公开整数曲线数学，只签固定公开 scalar1/2。旧 raw/digest 和纯函数只读复用，不运行旧生成器，不读 C/Go 输出造预期。JSON仅排版，完整解析值与原数学资料相同，原始 snapshots 不覆盖。

C 消费者检查完整 65 byte 公钥/签名、重复确定性、不同公开 blinding seed 下相同签名、输入/输出副本、非法标量/长度/null及失败清零。高-s/id2或3的极罕见产生、分配失败、灾难性 callback 与侧信道仅静态检查，未动态触发。测试 seed 不证明 CSPRNG、硬件保护、用户动作或秘密擦除。

首轮 header/format 为 exit 0，实际 CMake 配置 exit 1：官方 NDK legacy 把 `CMAKE_SYSTEM_VERSION` 固定为1，旧检查错误地用它当 API24。仅改为官方 `ANDROID_NATIVE_API_LEVEL`，ABI 使用 `ANDROID_ABI`，要求仍 exact24/两 ABI，没有宽松回退。此前“ABI变量未填”推断撤回：官方 legacy 源实际有相关 normal 变量赋值，首轮在 API gate 即停止，未观察 ABI gate 失败。原 [native-validation-first.json](native-signature-provider-2026-10-13/native-validation-first.json)/6 raw/helper 保留，原 CMake 经逆三个 token 重建并完全匹配旧 raw hash；明确 reconstructed，非修前采集。

修订后仅接续受影响配置/构建和新组合：18 命令均 exit 0，复用已过 header/format，不重复 Python、旧 codec/proof/plan/store 套件、旧 JS 编译或旧 Linux verifier 编译。26 当前来源和189 provider文件稳定。作者仅 clang-format 工具观察，原 stream 未保存；根的正式 raw 单独归档。独立源码原审查/修订和 [engineering-review.json](native-signature-provider-2026-10-13/engineering-review.json)保留，专业批准 false。

## 交付边界和恢复点

没有新诊断 APP、产品 APK、页面或 UI 操作；仅 serial emulator-5554 的公开 CLI，实体手机只 inventory，无操作。用户 API、数据和钱包前台不被修改；本批没有重新观察钱包前台。Keystore、认证、真实秘密、BIP39/BIP32 原生恢复、完整 native 确认/解码、可信账户/模拟、持久提交及链最终性仍未完成。内部 digest 签名不能作为资金 API；未来只由受保护原生钱包在本笔核对后调用。

10 个新 draft 登记候选 0.37.0/285，旧275对象及LF哈希保持；41 pending/ready false，M0.04/M0 in_progress，软件0.0.1不变，无完成里程碑 commit/tag、远程推送或发行。下一批集中固定生产恢复/profile和原生密钥安全包装、认证/本笔全字节签入契约，复用 provider；不重复这批公开 CLI，不把它当钱包业务完成。收尾 format/freeze/handoff sync/check 的真实结果见本目录 `closing.json`。
