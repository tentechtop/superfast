# 钱包原生保管前置 · 2026-10-13

批次 `F8-WALLET-NATIVE-CUSTODY-20261013`，工作包 M0.04。完成的是本地密文容器的严格 C 编解码，以及恢复地址和原生保管接口的集中材料。尚未实现产品创建/导入、秘密加密保管、设备认证、逐笔签名、可信账户、节点转账或真实回执。

## 恢复地址待用户决定

[方案及依据](../../protocol-freeze/wallet-key-profile-choices.md)、[ADR 0006](../../architecture-decisions/0006-wallet-key-profile-and-native-custody.md)和 inventory 已审查。A 推荐使用英文 BIP39、BIP32/secp256k1 和 `m/44'/60'/0'/0/index`；B 使用待确定的 Superfast 专用 coin 路径。同一助记词、附加口令和索引在不同路径下会控制不同地址。

`D-WALLET-KEY-PROFILE` 已发送且尚未收到答案，详见 [question-dispatch.json](wallet-native-custody-2026-10-13/question-dispatch.json)。推荐项、工具接受和等待时间均不代表用户选择。本次与此前已确认的账户序列 A 是两个不同决定。

根 [AGENTS.md](../../../AGENTS.md)要求：“影响共识安全、资金权利、资金授权、治理权重或已确认产品范围的改变，仍需重新与用户对齐。”恢复路径决定实际控制地址，因此产品恢复路径仍需用户确认。已先完成可核对的方案、材料审查与不依赖选择的容器实现；此等待不阻止可信账户和耐久链等独立前置继续。

## 实现与实际验证

[集中契约](../../protocol-freeze/wallet-native-custody-candidate.md)定义原生秘密界面、系统安全包装、逐次认证、完整交易核对和耐久文件发布的必要条件。这些是待实现要求；本批 C 模块只实现其中的本地文件结构。

`tests/native/vault-envelope/vault.c` 固定解析 SFVAULT1、165 字节 AAD、17..4112 字节不透明 ciphertext/tag，总长 182..4277。它限制长度、版本、套件、非零 wallet/profile 标识、索引和公开钥前缀，以固定错误顺序拒绝，失败清空完整输出，成功返回自有值副本。成功只置 `format_parsed`，`authenticated / secrets_available / funds_authorized` 仍为 false。没有 AEAD、随机性、曲线点/地址验证、Keystore 或文件写入。零 nonce 仅结构上允许；不能用于证明生产 nonce 安全。

另一作者以标准库独立生成一次 47 项公开合成资料：15 encode、32 decode、8 成功、39 精确拒绝；含完整字段/字节、6 个 literal 检查及输入不变性检查。原始输出和格式前快照保留；JSON 格式修订经完整对象等价核对，未重新生成资料。见 [reference-generate.json](wallet-native-custody-2026-10-13/reference-generate.json)与 [pre-format.json](wallet-native-custody-2026-10-13/pre-format.json)。这些合成字节未经实际加密。

根唯一实际执行 `node .build/vault-build.cjs`，18 条新命令全部退出 0：生成独立资料 header、受影响格式检查、两 ABI 各 configure/build/deps/readelf、选定模拟器状态/ABI/API/push/chmod/hash/run 和完整输出核对。原始 stdout/stderr、命令、缓存、编译命令、ELF、header 和源绑定保存在 [native-validation.json](wallet-native-custody-2026-10-13/native-validation.json)。未重跑旧签名/恢复/编码/账本套件。

| 项目                       | 实际结果                                      | 边界                      |
| -------------------------- | --------------------------------------------- | ------------------------- |
| Android x86_64             | emulator-5554、API36，47 项、224 断言、0 错误 | 独立公开 CLI，无 APP 集成 |
| 完整结果核对               | 8 份 blob/AAD/字段、39 个固定拒绝精确匹配     | 只证明结构与拷贝语义      |
| Android arm64-v8a          | API24 目标构建通过                            | 实际运行 not_run          |
| 恢复路径                   | 材料与源码审查通过                            | 用户选择未收到            |
| 原生秘密/设备认证/真实资金 | not_run                                       | 无实现或验收              |

x86_64 ELF：123776 字节，SHA256 `edab6a3db0a5dbe16f6fe572d0b8acd364bae4bedfcadb01d980cebec0c8ad6c`；ARM64 ELF：133904 字节，`e9e4d6299a3e95e00e10f6ea1dd6227663603875e499d05d20ede02bca4c9f67`。以实际保存文件与 raw 为依据，ARM 不按构建推定运行通过。

## 修订、审查与限制

静态审查发现 6 个资料 ID 含大写字母，而初版测试和 header 工具仅接受小写；执行新 C 之前修正字符集合，保存两份原始源码。没有把该发现记为实际 C 测试失败。两项 Python 负预算资料在 native `size_t` 中明确携带 `SIZE_MAX`，验证配置拒绝；不声称 C 接收了负整数。作者 clang-format 退出 0 为工具观察，未单独保存原始双流，见 [作者记录](wallet-native-custody-2026-10-13/code-author-observations.json)。

独立 [材料审查](wallet-native-custody-2026-10-13/custody-material-review.json)、[源码审查](wallet-native-custody-2026-10-13/source-review.json)与 [实际证据审查](wallet-native-custody-2026-10-13/engineering-review.json)分别记录覆盖范围与当前绑定。AI 工程审查不是专业安全批准；完整 F1–F8、native 保管、逐笔资金授权和产品闭环仍未通过。

本批没有安装 APK、打开诊断 APP、操作产品界面、密钥/用户数据/API 配置或实体手机。已有钱包前台未重新观察，不能声明本批验证了前台。只操作选定模拟器的新公开 CLI。此前一次只读 `dumpsys trust` 工具输出没有单独归档，未用于判断是否设置安全 PIN；真实 `isDeviceSecure`、认证与密钥失效测试仍 not_run。既有 host NDK/CMake 用于 Android 交叉构建，不恢复 Windows 产品交付。

## 接续与版本

注册记录、收尾命令及结果分别见本目录 `registration.json`、`closing.json`。新增资料维持 draft，旧 285 个 artifact 对象与 LF 哈希保持；M0/M0.04 仍 in_progress，软件仍 0.0.1，未完成里程碑不打提交/发行完成标签。保留另一对话的节点文件所有权和其他 dirty。

收到恢复地址实际选择后记录原话并更新决定；继续原生安全包装、原生秘密导入/创建、逐笔完整核对签入和可信账户/耐久最终回执必要前置。复用既有 provider、恢复算法和账户组合，不把本地容器解析当作安全保管或完整钱包，也不重复同版本已通过检查。
