# Android 钱包包装钥匙候选

版本0.1.0，draft，M0.04/F8。恢复方向 A 已确认；本批实现 Android 系统包装钥匙的内部适配，不开放钱包秘密、原生资金签名或 JS/Agent 接口。原生秘密恢复、AES 密文发布、内容确认及可信账户/链回执按 [保管集中契约](wallet-native-custody-candidate.md)继续实现。

## 入口与失败

`AndroidVaultKeys` 使用调用进程 UID 的 AndroidKeyStore。仅接受16字节非零 walletID，派生固定本地 alias，不接受调用方路径/自由 alias，也不读 API 凭据钥匙。真实 native Context 的 KeyguardManager 查询安全锁，不能用 JS bool 替代。API30+创建包装钥匙；API24–29能力尚未实现，明确拒绝该新候选功能，不宣称取消整个产品平台。

创建要求安全锁已设置，alias 不存在。以 AES256、GCM、NoPadding、随机化加密、每操作认证生成钥匙；认证类型为强生物识别或设备凭据，duration=0，不给长期解锁或无认证回退。再次创建同 alias 拒绝；`open` 只打开现有钥匙，缺失或失效不重新生成。没有删除、自动迁移或原生资产入口。钥匙与未来密文文件不是同一原子事务，失败可能遗留孤儿钥匙，需后续显式恢复。

现有钥匙用真实 KeyInfo 校验 AES256、generated origin、encrypt/decrypt、GCM/NoPadding、user-auth-required、per-use 和允许认证类型；可导出钥匙拒绝。每次准备 operation 重开和重查 policy。安全等级及硬件是否强制认证分别返回公开事实，不把软件、TEE、StrongBox 或未知等级混同；这些观测不能单独批准生产安全。

KeyInfo 文档写每操作期限为 -1，但既有官方 SDK36 的 SecretKeyFactory 实现将无 AUTH_TIMEOUT 期限初始化为0并直接构造 KeyInfo，Builder每操作参数也为0。候选集中明确仅接受期限0或-1，并同时要求auth-required及精确strong-biometric/device-credential类型；任何正期限或其他值拒绝。这是已观察源码与文档的表达差异，不能放宽为缓存解锁或无认证。SDK源码不是实际设备provider运行结果；后续仍记录真实KeyInfo及真实认证/密码操作是否成功，本次无钥匙生成则该正路径not_run。

内部 Cipher 初始化 encrypt 由 provider 产生12字节 nonce；decrypt只接长度12的 nonce副本。返回的 CryptoObject 必须由未来 native认证界面使用同一 Cipher，并以实际密码操作成功为准；不能据 callback bool、CryptoObject存在、钥匙生成或 Cipher初始化宣称解密/签名成功。Prepared operation的取消/一次消费需独立 native生命周期组合，本批未实现内容核对、doFinal及逐笔许可。

所有正常失败使用固定 code，不回传 platform异常消息/材料。Throwable fatal错误不承诺可恢复。内部类无React Native bridge，秘密/签名/API配置均不进入本批输入；Java/native同进程反射或恶意依赖不是本适配的安全隔离边界。

## 验证与覆盖

根使用既有 JDK、Android SDK android.jar 与 D8编译真实 Java候选和只公开身份的测试 CLI；只在选定 emulator-5554、shell UID 的 app_process运行，无新APK/诊断APP、无产品UI/API/用户数据或锁屏凭据更改。测试 bootstrap 可用框架反射取得 Context，只在测试代码，不作为产品UI或bridge接口。

实际读取 isDeviceSecure 并执行候选拒绝/创建与 KeyInfo检查。若没有安全锁，创建须固定拒绝且alias保持不存在；此时真实生成/认证/AEAD均 not_run，不以拒绝案例算保管成功。若存在安全锁且创建成功，只观测公开 KeyInfo 与未经认证的实际操作，不能代替人类认证或完整APP UID验收。仅在证据满足时报告该分项。

源与公开计划案例由另一作者静态审查；根保存实际 javac/D8/DEX、设备字节哈希与结果。不会重复已通过的恢复、签名、密文codec和账本套件。完整认证正路径、跨UID/失效/后台、真实APP、API24–29/iOS、密文发布/防回滚及具名专业审查仍未完成。

依据：[认证参数](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUserAuthenticationParameters(int,%20int))规定 duration=0 的每操作认证；[KeyInfo](https://developer.android.com/reference/android/security/keystore/KeyInfo)提供已生成钥匙的权限、每操作期限及安全等级事实。实现须核对实际 Android provider的返回值，不据接口名称推定已验证。
