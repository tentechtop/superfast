# superfast Windows · Rabby Desktop fork

继承 `../AGENTS.md` 与 `../../AGENTS.md`，本文件补充用户的最新方向：Windows 必须直接基于 Rabby Desktop 上游完整源码继续开发，不再从零实现钱包或仅仿制其视觉样式。

- 固定上游来源见 `SUPERFAST_UPSTREAM.json`；原 LICENSE、Git 历史、README 和源码保留。上游 README 中的安装、启动、发布脚本不是本项目已执行记录。
- 新主线在本目录；旧 `../src/`、`../release/0.1.0-preview.3/` 和任何已有数据原位保留，不覆盖、不迁移、不删除。不要把旧自研 WalletService 接入本主线。
- 复用上游 React UI、Electron 生命周期及桌面扩展桥接；钱包 keyring 和审批应采用有许可的兼容 Rabby/RabbyX 源码。当前兄弟目录 extension 的 MV3 包不等于桌面扩展兼容包。
- 未处理 `SUPERFAST.md` 的安装脚本、更新/遥测、身份、数据隔离和内置密码问题前，不执行原始 npm install / npm start 或打包对外分发；可按任务自主实现这些必要差异，不需要另行申请常规改动批准。
- 首次依赖获取使用受控的 `--ignore-scripts` 流程核验 root 与 release/app 两套锁文件；再按已检查的步骤单独构建。不得使用官方 Rabby 下载二进制、发布令牌、证书或共享密码。不得照搬 CI 中上传与 Lark 通知脚本。
- 保留上游代码结构、来源和许可证；superfast 品牌改动需同时覆盖 productName/appId/图标/文案/协议及存储隔离。不要全仓字符串替换破坏内部桥接方法。
- 只使用新的隔离测试身份；不读取实际钱包/浏览器 profile，不启动旧节点，不运行 GUI 自动化。构建、桥接测试、实际链和 GUI 使用验收分别记录。

当前构建与验证状态见 SUPERFAST.md。
