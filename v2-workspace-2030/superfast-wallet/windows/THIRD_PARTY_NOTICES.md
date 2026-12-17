# 第三方来源

本项目的 Windows 宿主应用代码为独立实现；RabbyDesktop 用于核查架构、平台能力与接入边界，不是已完整移植的运行依赖。

- RabbyHub/RabbyDesktop，tag `v0.41.5-prod`，commit `39b04238052ba559ccae1c962cbafcfb3286ca4c`。许可证原文保存在 `licenses/RabbyDesktop-LICENSE.txt`。上游许可允许修改和再发行，但保留 Rabby 品牌/Logo 权利。来源：[固定 LICENSE](https://github.com/RabbyHub/RabbyDesktop/blob/39b04238052ba559ccae1c962cbafcfb3286ca4c/LICENSE)。
- 未使用其 `scripts/install_rabbyx.sh`、官方 RabbyX zip、发布证书、自动更新、统计或 Sentry 身份。
- 独立浏览器扩展项目具有自己的上游历史和许可证；Windows 构建不将其源码或构建产物自动打包。
- Electron 44.9.1 与 electron-builder 26.15.3 为本工程构建依赖；npm 锁文件固定实际依赖树。Electron 分发内自带的 LICENSE / LICENSES.chromium.html 应随分发保留。没有复制相邻管理端的 node_modules 或运行数据。
- ethers 6.15.0（MIT）是本机钱包运行依赖，负责 BIP39/BIP32、Ethereum 地址、交易编码与 secp256k1 签名；许可证随 `node_modules/ethers/LICENSE.md` 打包。加密库使用 Node.js 内置 crypto 的 scrypt 与 AES-256-GCM，不自行实现密码学算法；传递依赖固定在 package-lock.json。
- 此声明不是全部传递依赖的许可证审计；对外正式发行前应补充可复现的软件清单与各依赖许可证汇总。

