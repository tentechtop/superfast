# 原生完整恢复算法前置（2026-10-16）

实际代码已接通熵／英文助记词、原始附加口令、pure NFKD Unicode15、BIP39 checksum、PBKDF2-HMAC-SHA512及原精确BIP32路径。复用既有payload、签名provider上下文与词表，不把秘密放入JS或Go NonConst实现。它仍是隔离候选，产品创建／导入入口未开放。

最终生产源对应的公开消费者在WSL Linux内核运行通过：19,074行官方归一化资料的95,370次对照，固定101例（66有效、35拒绝），24份官方熵到种子和地址，以及取消／过期后输出清零。另一个生命周期消费者实际观察KDF和地址已算出后让同一原生时钟过期，验证拒绝并完整清零；超大兼容分解也完整拒绝。572,653断言和期限轮询次数不等于同等数量的业务案例。

容量审阅发现必须在整串utf8proc调用前证明缓冲足够，已增加逐scalar真实暂存及精确UTF8预算，随后仅重跑受影响的新消费者。初版成功、修订前源和prepare脚本expected=null失败都保留。旧72份seed-only、Go/Python恢复、AEAD及密文store同源通过检查未重复。

现有NDK的Android API24 x86_64静态、ARM64编译与两生产库无测试seam符号检查通过；WSL静态执行不代表Android运行或App UID。新下载脚本只做语法核对，工作流仅配置／格式通过，远程CI未运行。

代码自查、依赖锁定及字节关联已保存；独立工程、具名专业、侧信道、真实熵与秘密生命周期、JNI／noBackup／AEAD身份核对、锁屏认证创建／导入、逐笔签名和资金闭环仍未验收。完整F1–F8及阶段依赖保持。软件0.0.1，无完成里程碑、提交或tag。

机器证据与准确源码／10份二进制关联见[closure](native-recovery-full-2026-10-16/closure.json)，恢复点见[handoff](native-recovery-full-2026-10-16/handoff.json)。节点资源故障49份归档另按受影响范围续审，根CI仅接线／plan通过；后继enrollment-resume仍未审，不因全局源码快照自动批准。
