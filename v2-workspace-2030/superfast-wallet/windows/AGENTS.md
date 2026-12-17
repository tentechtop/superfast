# Windows 子项目

最新方向：本目录的产品主线是 `rabby-desktop/` 加 `rabbyx-extension/`，用户明确要求直接使用 Rabby 完整源码。下面有关独立 WalletService、只把 Rabby 作参考和扩展门禁关闭的内容仅约束已停止迭代的 `src/` 历史预览；不得拿它们阻止当前官方源码适配，也不得把旧测试套用到新主线。新主线约束见两个子目录的 AGENTS.md，当前验证见 `rabby-desktop/docs/rabby-verification.md`。

先读 ../AGENTS.md。本工程是独立 Windows 宿主预览，不是旧管理端。

- 固定来源记录在 UPSTREAM.json；RabbyDesktop 只作架构参考，目前没有迁入其应用代码。保留上游许可，不复用品牌、下载器、发布或遥测身份。
- 用户在 2026-10-27 明确授权本机创建、导入、密钥管理和原生 SFAST 转账。preview.3 的 WalletService 使用固定 ethers 6.15.0 与 Node crypto；保持单账户、18 位精度和逐笔确认。旧只读预览限制由本次授权更新。
- 私钥只在主进程。秘密仅在主窗口专用 IPC 下主动创建、导入或密码复核备份时瞬时展示；不得进入日志、HTTP、剪贴板、持久化渲染存储或诊断。不得提供任意 data/消息签名、任意文件读取、任意 RPC 或进程执行。
- 创建必须确认备份才落盘；导入不得覆盖现有 vault。AES-GCM + 固定强 scrypt 加密与原子写；手动/空闲/失焦锁定、密码变更、账户/网络变化和超时必须使转账审批失效。确认只接受单次 approvalId。
- 本机钱包功能不等于 Chrome 扩展适配。扩展执行门禁保持关闭，直到逐笔授权桥接和 Chrome API 兼容完成独立测试；Electron 使用 Chromium 不代表完整 MV3 支持。
- 数据只用本项目专用目录；不读浏览器 profile、相邻项目数据或历史钱包。
- 测试只用本目录 tmp 下新建的隔离身份并清理；不读取真实钱包、不启动旧节点。区分替身单元测试、生产服务真实链验收与未执行的 GUI/安装验收。
- 运行 npm run check、npm test、npm run build；打包使用 npm run package:dir，版本与锁文件同步且每版新输出目录。不自动安装、发布或 GUI 自动化。

