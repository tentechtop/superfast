# Linux 运行与统一打包

2026-10-26 preview.18 已分别生成 Windows/Linux 新包并提取验包；保留旧包和稳定性进程。本版 Linux 为交叉构建，未重做原生运行/GUI，Windows 实际安装升级卸载未验收。当前包哈希及日志范围见 [稳定候选交付](delivery-preview18-stability-20261026.md)。下文各旧版内容保持历史范围。

2026-10-25 当前 preview.16 接入普通 MetaMask 发布前候选，Windows/Linux 仍使用统一入口，旧输出不覆盖。当前状态、普通版 allowlist 阻塞及全部包哈希见 [发布前记录](metamask-stable-preflight-20261025.md)；下文 preview.15/13 保留对应历史范围。

2026-10-25 当前钱包版为 preview.15，产物在 release/0.2.0-preview.15；实际 Snap 验收、修复与本版哈希见 [本轮记录](metamask-extension-acceptance-20261025.md)，原生功能见 [preview.14 交付](delivery-preview14-wallet-20261025.md)、[钱包指南](native-wallet-guide.md)。本页下列 preview.13 命令示例保留历史范围；统一打包入口使用 package.json 当前版本和全新目录。不要覆盖稳定性测试使用的 preview.13。

当前版本为 0.2.0-preview.13。完整 Electron 桌面端与 Go 核心支持 Linux x64、arm64；Windows 仍交付 x64 Setup 和 Portable。两项目须保持相邻，构建依赖 Node.js 24+ 和 Go 1.25.12。用户运行分发包不需要安装 Go、Node 或 npm。

## 开发者命令

在 superfast-admin 中运行；首次依赖安装或锁文件变化后先 npm ci。不要并发运行打包命令。

```powershell
npm ci
npm run check
npm test
npm run build
npm run package:windows
npm run package:linux
```

统一入口还支持显式目标及新的输出目录：

```powershell
npm run package -- --platform=windows --arch=x64 --out=release/0.2.0-preview.13/windows-review
npm run package -- --platform=linux --arch=x64 --out=release/0.2.0-preview.13/linux-x64-review
npm run package:linux -- --arch=arm64 --out=release/0.2.0-preview.13/linux-arm64-review
npm run build:core -- --platform=linux --arch=arm64
```

默认输出是 release/<版本>/windows-x64 和 release/<版本>/linux-all；Linux 默认同时生成两种架构。desktop:dist、desktop:linux 是兼容入口，分别执行同一 Windows/Linux 流程。desktop:unpacked 仅供开发预览，不代表完成分发验收。

流程依次执行 check、test、build、锁定 Go 核心构建、Electron 封装、Linux 权限归档或 NSIS 编译、分别提取验包、生成 SHA256SUMS.txt、verification.json 和 BUILD_STATUS.json。只有 status=verified 代表这次包内容验收完成。生产依赖来自现有锁文件，不自动升级依赖，不发布。

已有输出目录直接拒绝，不覆盖旧包。全局 .local/packaging.lock 防止资源目录被并发构建改写；中断后只在核实记录中的 PID 已退出时处理遗留锁，然后换新输出目录。失败产物保留 status=failed，不能作为交付包。package.json、package-lock.json 根版本及 packages[""].version 必须一致。Windows Setup、Portable 分别提取检查；Linux 两包分别检查 ELF 架构、执行权限、ASAR、生产依赖及核心 SHA-256。构建门禁不等同于实际安装或桌面交互测试。

Linux 使用 tar.gz：跨平台构建时明确保存目录/ELF 执行权限，禁止链接、特殊文件和 setuid；不把 Windows 的文件模式直接当作 Linux 可运行证据。Electron 与核心的架构必须匹配。

## Linux 用户运行

将适配本机架构的压缩包解到**本用户可写的新目录**，例如 ~/Applications/superfast-preview13。不要把不同架构混合解到同一目录。

```sh
mkdir -p "$HOME/Applications/superfast-preview13"
tar -xzf superfast-Node-0.2.0-preview.13-Linux-x64.tar.gz -C "$HOME/Applications/superfast-preview13"
cd "$HOME/Applications/superfast-preview13"
./superfast-node-desktop
```

需要本地 Linux 图形会话和 Electron 系统库（GTK3、NSS、ALSA、GBM 等），并允许正常的非 root Chromium 沙箱。请使用普通用户；本版不提供自动禁用沙箱的降级路径。本轮 x64 在 Ubuntu 22.04/WSLg 的隔离依赖目录下实际启动了完整客户端；arm64 桌面包已构建验包，尚未在原生 Linux arm64 图形桌面实际运行。Android/Termux 不是 Linux 桌面运行证据。

Linux 管理端配置、加密钱包、缓存和日志使用可执行文件目录的 data/，不可写时报错，不回退 ~/.config。默认关闭窗口即退出并等待本应用启动的节点安全停机；如系统有托盘，可在设置里显式启用。登录启动默认关闭，启用时只写本应用的 XDG autostart 项并只打开面板。没有托盘的会话也能关闭窗口退出。

节点创建、公开连接信息导入、同钱包分别签署四份登记、加入第五全节点、日常卡片启停等流程与 Windows 相同。默认公共网络未配置，不自动启动链。Linux 节点托管通过权限 0600 的私有 FIFO 提供真正的 stdin pipe，创建后立即解除路径链接；EOF 停机保留配置、身份和账本。

更新 Linux 分发版前先退出应用及其托管节点，保留旧程序目录作回退，在新目录解包并核对哈希；data/ 及独立账本的位置需由用户明确保留或复制备份，不由应用自动迁移。删除程序目录会删除其中 data/。不存在 Linux 自动安装/升级/卸载器验收结论。

## 手机 Termux

本轮仅在用户提供的手机上新建隔离目录运行 arm64 核心，以应用 UID、私有 stdin EOF 和临时 USB ADB 回环通道验证全节点同步、停止和账本重开。不读取旧节点或钱包，不恢复 FRP，不暴露公网端口，不安装手机桌面客户端。

手机后台保活、省电策略、跨 NAT/WAN、长期验证者运行及 Termux 图形桌面未验收。完整证据、版本及剩余项见 [本轮交付](delivery-preview13-20261025.md)。
