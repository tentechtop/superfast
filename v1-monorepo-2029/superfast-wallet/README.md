# Superfast AI Crypto Wallet

独立 React Native 钱包，使用已确认的 Studio 银灰、石墨与暖橙设计。资产位于首页顶部，以 AI 对话和任务延续服务链上操作，写交易始终逐笔确认。

2026-10-11 已初始化 RN 0.84.1 Android/iOS 原生工程。M0 使用 `packages/wallet-ui` 共用首页壳与原生按钮、`packages/node-client` 连接真实本机运行接口；尚未实现钱包密钥、资产查询、交易、AI 或精细玻璃组件。未知资产显示“—”，不会生成演示数据。JS bundle 已检查，安装/真机尚待验收。

开发、检查与本机服务见 [根 README](../README.md)、[开发顺序](../docs/development-plan.md) 和 [M0 验证](../docs/foundation-verification-2026-10-11.md)。原生构建需要 Android SDK 或 macOS/Xcode；工程模板和 JS 打包不代表安装包可用。

本目录规范：[AGENTS.md](AGENTS.md)、[DESIGN.md](DESIGN.md)、[Studio](../docs/studio-design-direction.md)、[按钮](../docs/button-material-design.md)、[Agent](../docs/wallet-agent-design.md)。旧 `src/theme`、v3/v4 与 HTML 设计稿保留为历史，当前工程只引用 Studio 令牌。
