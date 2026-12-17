# Superfast Unified Source Archive

本仓库统一归档本地清理前的所有 **Superfast** 系列项目源码，已剔除 `node_modules`、编译产物（`dist/`、`release/`、`bin/`、`.build/`、`*.exe`、`*.apk`）、Android 模拟器镜像（AVD）、本地测试链数据以及本地开发签名证书/密钥文件。

## 目录结构

| 目录 | 原本地路径 | 说明 |
| --- | --- | --- |
| `v1-monorepo-2029/` | `F:\workSpace2029\superfast` | 早期 Monorepo（2026-10-11 ~ 10-16）：TypeScript / Rust / Android / Windows / 节点与管理端原型及全量文档 |
| `v2-workspace-2030/super-fast-cosmos/` | `F:\workSpace2030\superfast\super-fast-cosmos` | Cosmos SDK + Cosmos EVM 链源码（Go，SFAST 18 位精度、固定经济模块与多验证者验收工具） |
| `v2-workspace-2030/superfast-admin/` | `F:\workSpace2030\superfast\superfast-admin` | Electron + React 桌面节点管理端与外部钱包 E2E / MetaMask Snap 源码 |
| `v2-workspace-2030/superfast-node/` | `F:\workSpace2030\superfast\superfast-node` | Go HotStuff-2 + EVM1 独立节点源码（包含本地未推送提交及最新工作区改动） |
| `v2-workspace-2030/superfast-wallet/` | `F:\workSpace2030\superfast\superfast-wallet` | 多端原生钱包源码（Android / Windows / 工具脚本）及 5 份上游钱包二开无损改动层 |
| `wallet-ai/` | `I:\workspace2026\superfast-wallet-ai` | React + Vite 移动端钱包设计预览前端、设计文档、构建脚本及 MetaMask Mobile 二开无损改动层 |

## 上游钱包二开改动层（`*-overlay/`）还原说明

为避免将 MetaMask Mobile、Rabby Extension、Rabby Desktop、RabbyX、Rabby Mobile 等体积庞大的第三方上游完整仓库重复提交到本仓库，所有基于第三方开源钱包二次开发的子项目均以**无损改动层（overlay）**归档：

- `v2-workspace-2030/superfast-wallet/extension-rabby-overlay/`
- `v2-workspace-2030/superfast-wallet/windows/rabby-desktop-overlay/`
- `v2-workspace-2030/superfast-wallet/windows/rabbyx-extension-overlay/`
- `v2-workspace-2030/superfast-wallet/android/rabby-mobile-overlay/`
- `v2-workspace-2030/superfast-wallet/android/metamask-mobile-overlay/`
- `wallet-ai/mobile/metamask-mobile-overlay/`

每个 `*-overlay/` 目录均包含：
- `UPSTREAM_RECORD.json`：上游仓库地址、精确基线 commit SHA 及改动文件统计
- `files/`：所有被 Superfast 修改或新增文件的完整原路径副本
- `deleted-files.txt`（如有）：相对上游基线被删除的文件列表

如需恢复任一钱包的完整可编译源码树：先克隆 `UPSTREAM_RECORD.json` 中的 `upstreamRepository` 并检出 `baseCommit`，删除 `deleted-files.txt` 列出的路径，再将 `files/` 整体覆盖进去即可。
