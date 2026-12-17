# Android 包装钥匙独立源码审查

本批有界静态范围 passed，专业批准 false。五份当前来源与公开计划精确绑定，未编译 Java、运行 D8/Java/ADB、旧套件或设备。完整哈希和覆盖见 [JSON](source-review.json)。

逐次认证期限仅接受 0/-1，同时仍要求 auth-required、精确 strong-biometric/device-credential 类型和全部钥匙策略。已核对既有 SDK36 的 Builder、Factory、KeyInfo 与 KeyStore2ParameterUtils：timeout0 不写 AUTH_TIMEOUT，Factory 初始化0并直接返回；[KeyInfo文档](https://developer.android.com/reference/android/security/keystore/KeyInfo)写 -1。这是源码与文档表达差异，修订在首次编译前，原严格 -1 草稿已保留，不能称为实际设备失败或 KeyInfo 返回值测量。[认证参数](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUserAuthenticationParameters(int,%20int))仍按每操作 duration0 创建。

固定ID/别名、实际安全锁检查、碰撞与缺失拒绝、每次重开重查、无导出和原生错误清理均一致。static lock 只保证本类同进程串行，跨进程/classloader/外部同UID写入没有原子创建保证。CryptoObject 包含同一个已初始化 Cipher，nonce 返回副本；没有内容授权、实际认证、doFinal、取消或一次消费。

公开 CLI 使用 shell UID 和仅测试的框架 Context 反射，记录实际事实。无安全锁时只检查拒绝及 alias 不存在，创建/KeyInfo/认证/AEAD 均未执行；有锁时也逐项记录观察和未执行，不从初始化或其他拒绝推定认证成功。真实 APP UID、秘密宿主、密文发布/防回滚、失效和生命周期、其他平台、资金许可与专业验收仍未完成。
