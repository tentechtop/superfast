# superfast Wallet · Windows

**当前主线已切换为 [rabby-desktop/](rabby-desktop/SUPERFAST.md)。** 用户明确要求直接基于 Rabby 官方源码，新的 Windows 实现采用完整 Rabby Desktop `v0.41.5-prod`，保留上游 UI、主进程和扩展桥接继续适配。下述 preview.3 是旧独立预览的历史说明，已停止迭代；代码、产物与已有数据原位保留，不自动迁移。当前只完成新 fork 源码就位和差异审查，尚未构建新的可运行版本。

`0.1.0-preview.3` 是独立 Electron 本机钱包预览：可以创建和确认助记词、导入助记词或私钥、加密保存、解锁/锁定/改密码/备份，并通过明确配置的 EVM RPC 签署和发送 18 位精度的原生 SFAST。当前只支持一个账户及 Ethereum 路径 `m/44'/60'/0'/0/0`，不覆盖已有钱包，不提供删除钱包操作。

本机钱包不依赖执行浏览器扩展。RabbyDesktop `v0.41.5-prod` / `39b04238052ba559ccae1c962cbafcfb3286ca4c` 仅作架构参考，没有复制其应用源码；来源见 `UPSTREAM.json` 和 `THIRD_PARTY_NOTICES.md`。本项目未加入官方 RabbyX 下载、遥测、自动更新或发布身份。

## Windows 开发与构建

Node.js >= 24；固定 ethers 6.15.0、Electron 44.9.1、electron-builder 26.15.3。

```powershell
Set-Location 'F:\workSpace2030\superfast\superfast-wallet\windows'
npm ci
# 若安装环境没有自动下载 Electron 开发运行时：
node node_modules/electron/install.js
npm run check
npm test
npm run build
npm start
```

`npm start` 必须主动运行，不会启动区块链。开发数据在 `windows/.local/data/`；打包后在 EXE 所在目录的 `data/`。也可运行 `electron . --data-dir=绝对路径` 指定新的独立目录。不可写或非本项目已有目录会失败，不回退 AppData、不迁移旧钱包、不读取浏览器 profile。不要把开发测试资金和正式资金混用。

```powershell
npm run package:dir
# 需要安装包时另行构建：
npm run package:windows
```

输出为 `release/0.1.0-preview.3/`，保留旧版本。当前目录包未配置发布签名证书，使用默认 Electron 图标；未做 GUI、安装、升级、卸载实测。构建不会自动运行、安装或发布应用。

## 账户与密钥

创建时展示 12 个助记词，并随机要求确认其中三个；确认前不保存钱包。导入支持合法 BIP39 助记词或 32 字节十六进制私钥，密码至少 12 个字符。`wallet.vault.json` 使用随机 salt/IV、scrypt `N=131072,r=8,p=1` 和 AES-256-GCM，认证账户元数据并原子落盘；新建与导入禁止覆盖已有文件。更改密码需当前密码，成功后锁定。

主进程保存解锁密钥；窗口使用 sandbox、contextIsolation、有限 IPC 和精确主 frame 来源检查。秘密仅由明确用户操作经专用 IPC 瞬时输入或展示，不写日志、剪贴板、HTTP 或持久化渲染存储。备份须解锁并再次核验密码，展示 60 秒后清除并锁定。创建展示最多五分钟；手动锁定、窗口失焦、关闭或五分钟无钱包操作会锁定并清除待确认授权。状态轮询不延长空闲时间。JavaScript 字符串和运行时内存不具备物理清零保证，不声称抵御已控制用户会话/操作系统的攻击。

## SFAST 转账

先填写 RPC 和预期 EVM Chain ID，点击核验选择网络；未配置正式公共网络。先核验 `eth_chainId`，再准备转账，展示发送/接收地址、RPC、Chain ID、精确金额、最大手续费、合计、nonce、gas limit 和到期时间。再次点击确认后才签名广播。只有原生 SFAST 正数金额，最多 18 位小数；不接受任意交易 data 或任意消息签名。当前仅向普通无代码账户转账：准备和确认都核验 `eth_getCode`，拒绝合约/委托代码及低位 `0x0000…0000` 至 `0x0000…ffff` 保留预编译地址。

主进程生成 90 秒单次 approvalId，绑定账户、会话、网络和交易快照。确认重验 chainId/nonce/余额，并在异步检查与签名后再次核验有效期和会话；锁定、密码操作、切换账户/网络、取消或另一次准备均使旧审批失效。网络未知或广播失败不会自动重试；如结果不确定，显示本地计算的交易哈希供核对。页面的“已提交”不等于链上最终确认。

只读网络检查保留独立的 RPC/Chain ID/地址绑定，修改输入会清除旧结果。RPC 与 Chain ID 一致本身不能证明该网络是正式 superfast 公链。

## 本地扩展接口

```powershell
npm run inspect:extension -- '..\extension\dist'
```

仅检查独立 superfast 名称的本地构建、Manifest、文件类型、链接、大小与 SHA-256；单文件上限 64 MiB，总量 300 MiB。返回 `superfast-local-extension/v1` receipt；不下载或执行扩展，扩展的 `executionAllowed/signingAllowed` 仍为 false。该门禁不代表本机 SFAST 钱包不可签名，而是扩展与本机钱包的逐笔授权桥接尚未完成。Electron Chrome API 子集不保证完整 MV3 钱包兼容。

## 验证与边界

`WalletService` 可直接从 Node 导入，用于真实链验收；API 见 [wallet-service.md](docs/wallet-service.md)。自动化测试覆盖加密存储、秘密生命周期、单次审批、并发失效、收款代码与预编译拒绝、18 位金额、异步 UI 输入绑定和产物边界。生产 WalletService 已在新隔离 Windows Cosmos EVM 链成功签名发送 1 asfast 与 1.000000000000000001 SFAST，验证重启持久化、密码变更和审批失效；仅使用临时身份与测试资金。

这不等于 Electron GUI、安装或完整安全审计。当前未实现 ERC20 转账、DApp/任意消息签名、多账户/硬件钱包、Chrome 扩展运行及正式公共网络识别。详细证据与包摘要见 [verification.md](docs/verification.md)。
