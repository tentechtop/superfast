# Superfast

AI 交易执行区块链：PoS / HotStuff-2 设计基线、原生 SuperCore 与 SuperEVM、React Native 钱包及独立管理客户端。

2026-10-11 已开始 M0 工程基座。当前可运行的是本机进程状态服务；没有链、区块、资金交易或管理登录。完整实施顺序见 [开发规划](docs/development-plan.md)，规则冻结门槛见 [protocol-v1](docs/protocol-v1.md#16-集中冻结包与上线阻断项)。

## 本地验证

继续开发先读 [AI 接手入口](AI_HANDOFF.md)，执行 `npm run handoff:status` 和 `npm run handoff:check`，再读 [下一任务](docs/progress/NEXT_TASK.md)。[完整计划](docs/development-plan.md) 定义范围/验收，[里程碑看板](docs/progress/MILESTONES.md) 从权威状态生成；每批按 [模板](docs/progress/SESSION_TEMPLATE.md) 更新日志和恢复点。没有 node_modules 也可直接执行 `node scripts/handoff.mjs status` / `check`。

需要 Node 22.11+、npm，以及当前 go.mod 指定的 Go 工具链。项目已锁定依赖；公测前需核查受维护版本与安全更新。

```powershell
cd F:\workSpace2029\superfast
npm ci --ignore-scripts --no-audit
npm run freeze:check
npm run test:freeze
npm run test:quorum
```

2026-10-12 用户要求优先完成区块链和钱包，并取消当前 Windows 构建、打包及相关工具链安装。当前 Windows 上按工作包执行独立检查；`npm run check` 包含本机 Go 构建，`npm run dev:node` 会通过 `go run` 编译，不在取消期间执行。已有只读进程和产物保留。完整基座 CI 当前仅安排 Linux，远程运行尚未验收。

`freeze:check` 只核对 F1–F8 清单、文件引用及 LF 摘要，一致性通过时仍可能 `ready=false`。`freeze:ready` 在完整冻结未满足时返回非零，不补造审查或运行模型；`test:quorum` 仅检查固定集合的加权算术。完整交易业务仍按开发规划的前置推进。

本机服务默认 `http://127.0.0.1:19100`：`GET /v1/runtime` 返回实际进程，`GET /health/live` 返回 200；`GET /health/ready` 在链未初始化时返回 503。链、共识、交易与管理能力均未开放。不能将该 URL 作为可用金融网络。

## 工程目录

- `superfas-node`：Go 运行程序；保留已有目录拼写。
- `superfast-wallet`：独立 RN Android/iOS 原生项目与首页连接壳。
- `superfast-admin`：独立 RN Android/iOS/Windows 原生项目，节点与钱包两个工作区。
- `packages/node-client`：共用 API 客户端、格式验证和错误分类。
- `packages/wallet-ui`：共用原生页面壳、连接组件、按钮和 Studio 实底主题；资金业务模块尚未实现。
- `contracts` / `scripts` / `tests`：单一 schema、生成及检查工具、真实运行服务联调测试。

客户端启动：在各自目录运行 `npm start`，随后 `npm run android` / `npm run ios`；管理端保留历史 `npm run windows`，当前不执行。需要对应 SDK、编译工具及设备，原生编译/安装和 UI 联调尚须分别验收。保留的本机只读进程可用上述回环端点。Android 开发可用 `adb reverse tcp:19100 tcp:19100` 连接同一设备上的回环地址；该方式须在实际设备验收，不能把手机 localhost 当作电脑地址。真实局域网访问需后续 TLS/身份与管理配对实现。

两个客户端直接使用 TSX/StyleSheet；现有 HTML 预览保留为设计参考。钱包与管理端采用已确认的 Studio 方向，但完整页面、毛玻璃/触觉、AI、安全存储和钱包功能仍待实现。

每批提供实际验证记录，不把 SDK 测试、JS bundle 或交互预览当作三端功能验收。

内部原生构建入口、预览签名和下载恢复见 [原生预览构建](docs/native-preview-build.md)。历史 Windows 节点便携 ZIP 与源码保留，当前不恢复构建或包装；Android 两端已配置独立 preview 变体。具体 APK/安装/真机和历史 Windows 桌面安装器缺项以最新进度证据为准。

## 本地 Git 版本管理

项目根目录使用一个本地 Git 仓库，`main` 保存节点、钱包、管理端、共享模块、设计资源和文档的共同版本。提交使用已有 Git 作者配置；初始版本可通过 `git log --reverse --oneline` 查看。当前未配置远程仓库。

依赖、构建产物、Android/iOS/Windows 本机缓存和配置、环境变量及私有签名文件由 `.gitignore` 排除。RN 模板的公开 `debug.keystore` 保留用于开发；发布签名文件另行保存。`.gitattributes` 将文本在 Git 中规范为 LF，Windows 的 `.bat` / `.cmd` 检出为 CRLF，图片、字体和 Gradle wrapper JAR 保持原始字节。

日常开发先查看差异，再按当前任务选择文件提交；功能分支使用 `codex/` 前缀：

```powershell
git status --short
git diff
git switch -c codex/feature-name
git add -- path/to/file
git diff --staged
git commit -m "说明本次改动"
git log --oneline -8
```

提交前按 [AI 接手入口](AI_HANDOFF.md) 更新交接状态并运行适用检查。本地 Git 历史保存在 `.git` 中，完整备份项目时一并保留该目录。
