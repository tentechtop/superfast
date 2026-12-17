# 原生恢复 provider 最小段候选

2026-10-16 续接。仅接收 BIP39 算法产生的64字节种子，在 native 内执行固定 `m/44'/60'/0'/0/index`，输出 profile digest、精确 index、公钥和 legacy Keccak 地址。没有真实秘密输入、JNI/JS、钱包创建/导入、存储或签名授权入口，不是完整恢复 provider 或生产批准。

## 固定算法及依赖

复用旧 nsp_signer 的随机化 libsecp256k1 context、公开公钥输出及销毁清理；子钥只调用 libsecp256k1 secret scalar tweak-add，不使用 Go NonConst 或 JS BigInt 私钥运算。HMAC-SHA512 使用锁定 MbedTLS3.6.7的 md/sha512/platform_util，未编译 TLS、网络或其他密码模块。legacy Keccak只计算已公开公钥，复用 chfast/ethash v1.1.0 的 Keccak C 原语，未引入其PoW或网络。许可证为libsecp MIT、MbedTLS选Apache2替代、Keccak Apache2。

provider-lock固定原始官方归档SHA、commit/tag、逐源文件和树摘要；CMake复核全部选定源/头文件及构建辅助文件，拒绝漂移，不在构建中自动下载。原 libsecp commit为6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d；MbedTLS归档a7e8bcbec0e6f761b4af24f25677626b35f762f68eef79c08677a363212d11f6；Keccak commit83bd5ad51acf7d7fdba215347cc805d51a194d2b、归档9c2b342411d6c68983a6b1cae752cf4b65d105b582b9e3f277f5112c9b76c90f。

主钥HMAC的key精确为12字节`Bitcoin seed`，master IL必须非零且小于n。五层索引固定、按大端编码；非硬化层用压缩公钥。子IL=0允许，IL≥n或结果为零直接失败；绝不跳号。保留32字节前导零。最终公钥非压缩65字节，地址取legacy Keccak(public[1:65])的末20字节。输出沿用既有profile-v1.txt digest。

## 生命周期及秘密边界

输入复制进native owned缓冲，所有退出使用既有vr_clear及nsp销毁清理，失败清空整个输出。该清理不证明物理擦除、编译器/OS全部副本或侧信道安全。真实宿主必须在native提供新鲜CSPRNG blind、稳定不重叠的内存、取消flag和本次deadline；deadline必须由同一nr_monotonic_ms/CLOCK_MONOTONIC时钟生成，不能混用Android elapsedRealtime/BOOTTIME或墙钟。每层及最终发布检查取消/时限，不赋予任何资金权限。

正常库只编译真实HMAC。罕见无效输出的注入接口是独立测试库的NR_PUBLIC_TEST私有、逐调用接口，无全局可变provider。生产静态库符号检查确认没有nr_test_derive。指针/lifetime不符合C契约属于未定义行为，不能把C指针当授权token。

## 已验证与未完成

独立Python复用旧公开ECC/Keccak算法，直接消费24个已锁定官方BIP39公开seed，各取0/1/2147483647共72个身份，不重跑旧NFKD/PBKDF2套件，不读取新C结果回填。另生成IL=0/1、标量1前导零和精确路径/chain/message资料。C消费者检查主/每层IL越界、零子钥、provider失败、逐层取消、过期/参数/完整失败清零。

两种Android API24 ABI编译通过；x86_64 NDK Bionic静态公开程序在WSL Linux内核实际72身份/2有效seam/4391多数为清零字节断言通过，明确不是Android runtime或App UID验收。ARM64仅编译/ELF/生产符号检查。当前实体11785d69未获得USB调试授权，未在手机运行，不使用旧模拟器结果回填。

pure NFKD Unicode15/BIP39 checksum/PBKDF2完整native段、native安全创建/导入UI、可信noBackup/JNI、AEAD派生身份核对、Keystore/AppUID认证、逐笔签名和可信节点资金仍未完成。候选在有效路径使用恒定时间取向的既有secret scalar原语，尚未完成独立工程/具名专业、侧信道/内存或全部平台审查，不能宣称完整恒定时间秘密宿主已验收。CI仅配置，远程未运行。
