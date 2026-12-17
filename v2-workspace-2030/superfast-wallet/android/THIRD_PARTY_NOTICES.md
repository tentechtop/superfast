# 来源与许可

本目录是独立原生 Android 钱包实现，没有复制 Rabby 手机源码，也未链接 Rabby 的 JavaScript 包。不使用 Rabby 的品牌、服务、扩展身份、遥测或证书。项目新写源码的对外发行许可证尚未由用户指定，不自动套用依赖许可证。

## 加密与运行时依赖

依赖 URL、版本和 SHA-256 固定于 `tools/dependencies.lock.json`，来源为 Maven Central。构建先核验 JAR 哈希，逐项收集 `tools/licenses/` 原许可、版权与 NOTICE 到 APK `assets/licenses/crypto-*`；APK 内同时附 `assets/crypto-dependencies.lock.json`。

| 组件 | 版本 | 许可 | 用途 |
| --- | --- | --- | --- |
| Web3j crypto / abi / rlp / utils | 4.8.9-android | Apache-2.0 | BIP39/BIP44、Ethereum 地址、EIP-155 原生签名与编码 |
| Bouncy Castle bcprov-jdk18on | 1.83 | Bouncy Castle 许可（原文随附） | 依赖使用的标准密码算法 |
| Jackson core / databind / annotations | 2.18.11 | Apache-2.0，含第三方 NOTICE/许可 | Web3j 运行时依赖 |
| slf4j-api | 2.0.17 | MIT | Web3j 日志接口依赖；应用无秘密日志 |

Web3j 英文 BIP39 词表资源一并保留；没有自行发明密钥派生、椭圆曲线或签名算法。内层 vault 使用标准 JCA PBKDF2/AES-GCM，外层由 Android Keystore 实现。

- 公开地址 Bech32 算法依据 [BIP-173](https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki)，作者 Pieter Wuille 与 Greg Maxwell，BSD-2-Clause。文本位于 `app/src/main/assets/licenses/Bech32-BSD-2-Clause.txt`。
- 原观察测试的公开地址向量经相邻 Cosmos 工程 `@cosmjs/encoding` 独立计算；APK 未包含该 Node 包。钱包测试使用公开标准向量或本轮临时身份，不使用真实钱包。
- Android 原生 UI、网络、JSON 与 Keystore API 由设备系统提供。SDK/JDK 是构建工具，不复制进 APK，其发行包保留各自许可证。

包内 `assets/THIRD_PARTY_NOTICES.txt` 为简要来源说明。测试 APK 和正式预览包分开，不把设备测试入口或临时密钥打进正式 APK。
