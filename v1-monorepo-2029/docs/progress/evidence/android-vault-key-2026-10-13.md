# Android 原生包装钥匙前置 · 2026-10-13

批次 `F8-ANDROID-VAULT-KEY-20261013`，M0.04/F8。新增内部 `AndroidVaultKeys`，实现固定 walletID/alias、真实安全锁检查、AndroidKeyStore AES256 每操作认证钥匙创建/打开、严格 KeyInfo 校验和同一 CryptoObject 的 Cipher 准备。没有 JS/Agent bridge、秘密恢复材料、资金签名或产品创建/导入入口。

[集中契约](../../protocol-freeze/android-vault-key-candidate.md)与 [模块接口](../../../native/wallet-custody/android/README.md)规定 API30+、GCM/NoPadding、随机化加密、强生物识别或设备凭据的每操作认证；不存在不重新生成，碰撞不覆盖，不删除钥匙。API24–29、iOS和完整 APP UID验收仍未完成。Cipher 准备不代表认证、解密或本笔内容许可。

KeyInfo 文档的每操作期限 -1 与既有 SDK36 Factory 默认0存在表达差异。本机源码和 [观察记录](android-vault-key-2026-10-13/sdk-source-observation.json)保留；最终仅接受0/-1，同时要求 auth-required、精确认证类型和其他策略，所有正期限/其他负数拒绝。这不是取消认证。SDK源码不证明实际设备 provider返回；本批没有生成钥匙，实际 KeyInfo正路径未测。

## 实际结果

既有 JDK21/SDK36/D8 编译候选与独立公开 CLI，在 emulator-5554 的 `app_process`、shell UID2000执行。没有安装新 APK/诊断 APP或改产品、API/用户数据、PIN及实体手机。前后实际顶层 Activity均为 `com.superfastwallet.preview/com.superfastwallet.MainActivity`，记录原行相同。

- r3实际通过21个输入拒绝及当时的 Keyguard一致性断言，随后测试 alias查询发生异常；不是整个运行通过。
- r4只续接未通过的设备/alias路径，明确跳过已通过21输入检查。本次6断言通过、0失败，6项 not_run，其中一项是旧输入检查的复用标记。Keyguard再次读取属于当前环境检查，不能把这6项都称作全新独立案例。
- 真实 `isDeviceSecure=false`，候选 create/open 均拒绝 `DEVICE_LOCK_REQUIRED`，新公开测试 alias前后均不存在。**未创建钥匙、未读取实际 KeyInfo、未认证、未执行 AEAD正路径。**
- r4复用8份未改变的包装钥匙 class，仅重新编译修订消费者；Java class版本52，DEX jar13585字节，SHA256 `75972d8dfda235005d76e0caf8985c60deb3a01f67def631329736e0ccb9e27c`，实际设备文件哈希一致。最后9条命令全部0，详见 [native-validation-completed.json](android-vault-key-2026-10-13/native-validation-completed.json)。

## 失败与定向接续

前三轮记录和所有原始流、源码快照/工具脚本保留，未以重跑覆盖失败：

1. JDK21 对 `--release8` 的过时选项警告遇 `-Werror` 导致 javac退出1。只抑制 obsolete-options警告，保持 release8、其他 lint与 Werror；复用已过版本/格式观测，不改候选政策。
2. 首设备运行在测试 Context bootstrap退出1，仅记录 generic exception。静态源码要求 Looper，新消费者实际观测 thread/main Looper原均为空，初始化后 Context取得成功；原失败的具体 exception cause未记录，不能倒填。
3. r3 Context成功且实际安全锁未设，22断言通过后 alias查询generic异常。r4新进程实际观测 AndroidKeyStore provider原未注册；只在测试 bootstrap调用真实官方 framework install，注册后 alias查询成功。这不是假 provider或认证绕过，也不把未记录的 r3异常类当已知。

测试 bootstrap的反射、Looper/provider初始化和异常类型诊断只用于 shell CLI。正常 APP 初始化、真实 UID、生成/认证/密文发布与 native生命周期另待。根记录问题 JSON 的首次 PowerShell嵌入引号导致 Node解析失败、没有文件写入；已改用脚本落盘，不重复功能检查。见原失败三份 `native-validation*.json`、两份消费者 revision记录与 `root-tool-observations.json`。

## 用户决定与审查

实际安全锁缺失后已发设置问题。用户明确回复 **“暂不设置，先继续其他开发”**，见 [user-reply](android-vault-key-2026-10-13/device-lock-user-reply.json)。保留认证要求，正路径仍 not_run；不再重复催设置、不代设或获取 PIN，后续转到不依赖安全锁的已授权工作。这不是资金授权，也未取消钱包目标。

独立 [源码及 bootstrap审查](android-vault-key-2026-10-13/review-bootstrap.json)和 [实际工程审查](android-vault-key-2026-10-13/engineering-review.json)绑定五源、计划格式等价、SDK/tool/class/DEX、设备字节及三失败/当前结果和前台。工程审查仅确认构建、无安全锁拒绝及 alias范围，专业批准为 false，不能算密钥保管、钱包或链验收。

登记5份新 draft artifact，旧297对象/LF保持，candidate0.40.0/302份。M0/M0.04仍 in_progress，软件0.0.1，没有完成里程碑提交/tag或推送。收尾命令实际结果见 `closing.json`；源事实、临时 DEX位置及环境限制见本目录各记录。

下一步继续不依赖安全锁的原生恢复/密文接口和可信账户、模拟、耐久提交/回执前置，复用既有 provider、恢复、codec/计算/节点 store。包装钥匙正路径待用户主动完成安全锁及实际 APP/认证验证后接续，保持专业和完整冻结门槛。
