# 原生秘密生命周期与密文宿主最小贯通

2026-10-16，M0.04候选分项，完整钱包未验收。新C宿主自己从内核取熵、钱包ID及新鲜blind；原生单次句柄、同一单调时钟期限、取消与最终发布形成一个生命周期，秘密不交给JS。内部生成函数目前仅固定256-bit熵／index0／空附加口令的前置，没有产品创建入口。

密文经实际AEAD验证后，在原生解码旧payload、重新派生并完整核对profile/index/65字节公钥/地址。Java包内宿主固定真实Context的noBackup根和UID，JNI拥有密文字节；认证完成必须绑定本次原生持有的全部AAD及密文，接受真实AuthenticationResult和原CryptoObject，秘密Java结果数组复制入C后清零，外部只得公开身份。无RN注册、认证布尔、秘密getter或签名接口。

新公开组合检查30组／205断言通过，涵盖RNG失败、部分读后失败、EINTR／短读完整收集、取消、重复／竞争句柄、AEAD篡改、有效tag但profile／地址／公钥错配、实际过期与固定目录／owner／store读回。观察到的911次清零调用不代表911业务案例。另有9组JDK完整输入绑定检查通过。

两种NDK API24宿主与JNI库编译通过，正常库无测试seam或软件GCM实现；Java编译API36，现有钥匙策略仍要求API30及真实安全锁。初公开GCM消费者缺constant_time.c链接失败及修复保留。原恢复／AEAD／store等同版套件未重跑，也未打新APK或操作手机。

公开程序运行于WSL Linux内核，不是Android Context／JNI／AppUID或真实Keystore认证证明。原生UI、owner后台销毁接线、创建／导入及备份、真实系统认证、新钱包密文发布、逐笔签名、独立专业／侧信道、完整冻结与资金闭环仍未完成。provider或KDF返回前不强制抢占，返回后拒绝迟到结果并清理；不宣称全部托管／系统内部副本的物理擦除。

源码／复用库／二进制关联、真实命令与未完成项见[closure](native-custody-host-2026-10-16/closure.json)，下一实现见[handoff](native-custody-host-2026-10-16/handoff.json)。候选0.62.0／506draft，2明确Java修订及13新登记，491其他对象保持；软件0.0.1，无完成里程碑、提交或tag。
