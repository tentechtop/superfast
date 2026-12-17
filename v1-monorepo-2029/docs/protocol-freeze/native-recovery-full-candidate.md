# 原生 BIP39 / pure NFKD / PBKDF2 前置候选

2026-10-16，draft。接续原最小BIP32段；不是已验收的秘密宿主、创建/导入产品或资金授权。

## 原生内的管线

`nrf_import_material`接收英文助记词及原始UTF-8附加口令的native字节，先复制、检查固定profile的输入预算和严格UTF-8/NUL，再做pure NFKD Unicode15。归一化后的英文单词、单空格、12/15/18/21/24词数、2048词表及SHA256 checksum全部检查；内部结果仅为既有vr_material的entropy、精确index及**原始口令字节**，不trim、不casefold、不替换CGJ。输入前后预算继续为各1..1024字节，沿用旧profile，不是AI响应大小限制。

`nrf_derive_material`从16/20/24/28/32字节entropy生成规范英文BIP39助记词；对原口令做同一NFKD，MbedTLS PBKDF2-HMAC-SHA512以salt=`mnemonic`+normalizedPassphrase、2048轮、64字节seed接到原exact BIP32内核。外部只返回profile/index/publicKey/address。正常库没有seed输出函数；`nrf_derive_mnemonic`组合导入/派生，`nrf_derive_payload`复用旧SFRECOV1解码/profile/index绑定后派生。

payload wrapper并不验证AEAD，也不建立可信metadata或地址授权。未来宿主必须先验证完整容器和认证状态，再核对派生身份；这些尚未实现。这里的C函数和指针都不是权限token。

## Unicode依赖与容量边界

锁定官方utf8proc2.8.0/commit1cb28a66ca79a0845e99433fd1056257456cef8b，archive SHA097cf4361b43cb51e662065a8d3e9339a9fd57ec59aee3965d746d058dd82217；其数据和实际运行版本为Unicode15.0.0。代码MIT、附带Unicode数据许可证。四个实际源码/头/数据/许可证逐文件及树固定，不使用Android/iOS平台Normalizer，也不跟随新Unicode版本自动改变恢复结果。

只调用低层iterate/decompose_char/decompose/encode_char，flags固定STABLE|DECOMPOSE|COMPAT，没有COMPOSE/CASEFOLD/IGNORE/STRIP/CHARBOUND，不调用map convenience函数。保留显式CGJ，超过30 nonstarters也不插入stream-safe CGJ；组合顺序完全由锁定库完成，不自写canonical排序。

先逐scalar在32项真实暂存中分解并精确计算UTF-8预算（Unicode15单scalar最大compat分解18项），只有全部输出确定能放下，才调用整串分解。这样不让旧库在NULL计数或不足容量的整串缓冲上行走；输入被放大超过profile预算时完整拒绝，不截断。原始实现的初版通过和随后容量审阅修订都保留；生产normalizer变化后重跑适用完整新消费者，不重跑旧Go/Python或seed-only72套件。

官方15.0.0 NormalizationTest原始SHA为fb9ac8cc154a80cad6caac9897af55a4e75176af6f4e2bb6edc2bf8b1d57f326。prepare脚本只翻译官方五列及旧固定恢复资料，不调用任何normalizer/KDF或读取新C输出回填期待值。

## 清理、取消与测试隔离

原生owned副本、UTF-32分解暂存、UTF-8暂存、checksum、salt、seed和材料在所有退出清理，失败完整清空固定输出；成功的导入材料仍由可信native调用者负责后续生命周期与清理。blind先owned复制，真实宿主仍须CSPRNG、稳定不重叠指针和nr_monotonic_ms同一时钟的deadline。

取消/时钟在阶段、归一化循环、KDF前后、BIP32及最终输出检查。库内2048轮PBKDF2单次调用没有中途callback，取消在其返回后拒绝并清理，不承诺瞬时抢占。公开测试实际观测完整seed/identity已填充后让同一native时钟过期，确认返回EXPIRED且输出全零。清理不证明全部编译器/OS副本或物理擦除；Unicode/词典流程不承诺恒定时间，独立与侧信道审查未完成。

公开seed/normalization/阶段hook仅在独立NR_PUBLIC_TEST库；正常两ABI静态库实际符号检查无nr_test_/nrf_test_。旧seed-only consumer默认不建、不运行，CI只构建本批新消费者。

## 实际验证与剩余门槛

WSL Linux内核的NDK Bionic静态公开程序：官方19,074行×五列=95,370次NFKD对照；旧固定101个端到端案例（66有效/35拒绝，含CGJ/Unicode15/顺序/预算/UTF8/checksum）；24官方entropy→seed→address；取消、完整失败清理、扩大量超限、KDF后及identity发布前真实期限拒绝通过。两种Android API24 ABI编译/生产符号隔离通过，ARM64未运行；Linux静态消费者不等于Android runtime/App UID或真实手机。

没有真实秘密、熵发生器、秘密lifetime宿主、JNI/noBackup/AEAD认证身份或产品创建/导入/逐笔签名。实际设备/API、remote CI、独立工程、具名专业和侧信道未验；完整冻结、安全与资金门槛保持，不能因算法资料通过开放真实钱包。

来源：[utf8proc版本与修订](https://juliastrings.github.io/utf8proc/releases/)、[固定源码](https://github.com/JuliaStrings/utf8proc/tree/1cb28a66ca79a0845e99433fd1056257456cef8b)、[Unicode15官方归一化资料](https://www.unicode.org/Public/15.0.0/ucd/NormalizationTest.txt)。
