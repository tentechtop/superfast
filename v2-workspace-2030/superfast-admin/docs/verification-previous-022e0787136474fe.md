## 2026-10-17：未配置网络的运行按钮与错误提示，0.2.0-preview.3

修复用户截图中的交互问题：网络状态尚未读取或确认未配置时，运行按钮禁用并显示「等待网络配置」及原因，不调用启动 IPC。已保存的节点仍可运行；桌面桥接清除内部远程方法错误包装，保留可读原因。默认网络继续按用户此前决定暂缓配置，本轮没有使安装包接入可运行网络。

17 项服务/桌面逻辑测试、12 项 React DOM 测试、类型检查与格式检查通过，Setup/Portable 构建及最终包资源核对通过；核心哈希与删除隐私交易后的质量构建一致。没有执行安装器、进行桌面自动化或重新运行真实节点/性能验收。当前用户应用和已安装配置未改动。报告与产物哈希见 [本轮记录](windows-network-prompt-20261017.json)。

---

## 2026-10-17：Windows 安装流程，0.2.0-preview.2

已生成自带运行环境和当前删除隐私交易后核心的 Windows x64 Setup 与 Portable。Setup 支持选择程序安装目录、桌面/开始菜单快捷方式及完成后打开面板；首页提供「运行节点」与「停止节点」按钮。默认网络按用户本次答复后续配置，当前包显示未开放状态，不会创建演示节点。

本轮 `npm test`：16 项服务/桌面逻辑测试、11 项 React DOM 测试通过；类型检查、格式检查、前端构建与两个 Windows 包构建通过。最终 Setup/Portable 均解出资源核对，节点核心哈希与当前质量构建完全相同。新隔离 stage 的真实启动器验证首次准备/启动、重复点击去重、保存配置复用、中文空格路径、两轮安全启停及端口释放；所有临时节点已停止。

未执行安装器或进行安装/升级/卸载、快捷方式点击、桌面渲染/输入自动化；未做本轮公网或性能验证。发布文件 SHA-256 和范围见 [本轮记录](windows-installer-20261017.json)。下文为历史管理面板验证，不自动算作本轮通过范围。

---

# 管理面板验证

2026-10-17，Node v24.16.0。React + TypeScript + Vite 独立构建，节点工程不包含页面或前端构建产物。

- `npm run check`、`npm run build`、`npx prettier --check .` 通过。
- Node 服务 8 项测试通过：会话/Origin/Host、RPC 白名单与重定向、精确 uint64 转发、日志边界、过期配对、静态资源、进程所有权与并发启动关闭。
- React DOM 6 项通过：精度、StrictMode 会话初始化、RPC ID、空清单、失效会话、轮询旧数据保留和取消。
- `npm audit --registry=https://registry.npmjs.org` 返回 0 vulnerabilities；默认镜像 audit 接口不支持，未将其误报为成功。
- 新隔离四节点 `superfast-stage-20261017-030750-94370097` 实际 HTTP 验收通过：六类状态 API、历史区块/回执、四份日志、禁用配对状态、静态构建、鉴权拒绝、进程启停和服务关闭后的节点恢复。
- 全部 stage 已停止；不保存会话令牌、不恢复历史节点、不使用桌面自动化。

公开证据：[quality.json](verification-20261017-round4/quality.json)、[admin-report.json](verification-20261017-round4/admin-report.json)、[生产输入哈希](verification-20261017-round4/production-inputs.json)。本轮链、延迟、故障、经济和回执记录见 [节点验收](../../superfast-node/docs/verification-20261017-round4.md)。

界面仅做 React DOM 测试与构建，未做浏览器视觉/点击验收。真实 stage 关闭配对，PNG 有效/过期边界以 mock 服务回归和节点已有签名/PNG 测试覆盖，不宣称实际钱包扫码通过。面板仅本机会话管理，无公网、多租户和节点配置在线编辑能力。
