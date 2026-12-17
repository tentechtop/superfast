# 2026-10-25 Windows 稳定性与交付验收

版本：**0.2.0-preview.11 / Windows x64，未签名预览版**。本轮完成代码修复、源码回归、真实隔离节点验收、手机原生全节点测试和分发包检查。**没有执行 Windows 安装、升级、卸载或桌面界面验收**；Hyper-V 查询返回权限不足，没有可使用的隔离 Windows 环境。没有在日常系统执行安装器。

机器可读证据：[windows-delivery-20261025.json](windows-delivery-20261025.json)。其中记录当前源码指纹、已有未提交改动、每项真实检查、包哈希和未执行项目。节点行为本轮没有修改；其大量既有未提交重构未混入本阶段提交，管理端仍没有独立 Git 仓库。

## 修复与涉及文件

| 问题 | 修改 | 文件 |
| --- | --- | --- |
| 默认安装器会终止应用及子进程 | 覆盖进程检查，发现应用仍在运行就要求通过托盘安全退出，不调用强杀；首次安装探测目标目录可写性 | `build/installer.nsh` |
| 升级先删除旧程序，新包解压失败可能无法启动 | 同位置升级不预卸载；先在安装盘的新临时目录解压、验证程序文件 SHA-256，再逐文件备份、替换。处理到的替换失败会恢复备份，恢复受阻会明确保留目录并中止 | `tools/nsis-program-files.mjs`、`build/installer.nsh` |
| 卸载依赖系统临时盘和默认递归恢复逻辑 | 改为同盘、按包内文件清单备份及恢复；仅非递归删除空目录，不遍历 data、独立账本或其他用户文件；程序文件被换成目录时拒绝处理 | 同上、`desktop/data-paths.test.mjs` |
| afterPack 时 EXE 资源尚未写完，安装校验哈希会失效 | 使用固定 electron-builder 的 afterSign 阶段；该版本即使不签名，也在资源处理后触发该 hook。最终包再次逐文件核对；稍后添加的 elevate.exe 单独列入清单 | `electron-builder.json`、`tools/nsis-program-files.mjs`、`tools/verify-desktop-packages.mjs` |
| 只探测 data 根，缓存或日志子目录可能不可写 | 各子目录分别实际写入并删除临时探测文件，失败时不设置 Electron 数据路径，也不回退 AppData | `desktop/data-paths.mjs`、对应测试 |
| spawn 成功即显示运行成功，启动前失败没有持久错误 | 等待本次配置对应链的 RPC 就绪；按节点保存 starting/stopping/failed，意外退出包括退出码 0 都显示异常。失败启动和安全关闭超时保留真实进程所有权 | `server/processes.mjs`、对应测试 |
| 缺少卡片重启，其他页面可能误显示停机成功 | 增加同节点串行的安全停止再启动及受限 API；按 ID 防重和隔离错误；以实际进程状态显示过渡状态，调整四按钮布局 | `server/app.mjs`、`src/useNodeControls.ts`、`src/NodeList.tsx`、`src/style.css`、对应测试 |
| 各退出入口不一致，停机失败后 HTTP 服务已被关闭 | 托盘、关闭窗口和 Windows 会话结束统一走排空逻辑；关闭期间禁止新建/控制，失败保留服务供安全停机重试。关闭窗口默认仍进入托盘 | `desktop/lifecycle.mjs`、`desktop/main.mjs`、`server/app.mjs`、对应测试 |
| 系统随机端口偶尔落入浏览器禁用范围 | 管理服务及新节点选择高位回环端口，并由实际 bind 处理占用重试 | `server/ports.mjs`、`desktop/profiles.mjs`、服务测试 |
| 历史验收脚本不足以检查新恢复路径 | 增强真实无效签名、幂等重复登记、部分激活、重启、父进程退出及手机脚本；新增可复用的包提取校验工具 | `tools/*acceptance.mjs`、`tools/verify-desktop-packages.mjs` |

版本同步更新 `package.json` 和 `package-lock.json`，没有升级依赖。构建重试分别使用新目录；**只交付下面的 `preview.11-release` 产物**，其他本轮目录属于调试构建，不用于安装。

升级保护处理了可捕获的解压、哈希和文件替换失败；突然断电后的自动恢复，以及杀毒软件/权限阻止回滚的情况，尚未实际验收。失败时应保留提示中的临时目录，恢复其中旧程序前不要启动。更换安装目录时要求先卸载旧安装，保留数据后在新位置安装，不自动迁移钱包或账本。历史版本遗留、未列入当前包清单的文件会保留，不通过清空目录清理它们。

## 本轮实际验证

| 命令或验收 | 结果与范围 |
| --- | --- |
| `npm ci` | 按锁文件完成；Node.js 24.16.0 / npm 11.13.0 |
| `npm run check` | 通过 |
| `npm test` | 36 项 Node 服务/桌面测试 + 24 项 React DOM 测试通过，0 失败/跳过。路径和生命周期的 Electron 接口使用替身，未运行 Electron UI |
| `npm run build` | 通过；包含在最终 `desktop:dist` 流程内 |
| `GOTOOLCHAIN=go1.25.12 CGO_ENABLED=0 go build ./...` | 全部核心包构建通过 |
| `go build -trimpath -o tmp/build/superfast-node.exe ./cmd/superfast-node` | 通过，哈希与包内核心一致 |
| `go test ./cmd/superfast-node ./internal/posnode -run 'Managed\|Desktop\|Bootstrap' -count=1 -timeout 5m` | 两包通过。实际运行时使用正则 `Managed|Desktop|Bootstrap`，表格中的反斜杠仅用于 Markdown |
| `npm run desktop:dist -- --config.directories.output=release/preview.11-release` | Setup、Portable 和 NSIS 编译通过，未执行安装器 |
| `node tools/verify-desktop-packages.mjs release/preview.11-release .local/preview11-release-inspection` | 两包分别解出，76 个 payload 文件逐一匹配 unpacked 文件；21 个桌面/服务/前端资源匹配当前源码，版本、默认网络、核心及四项生产依赖通过，未混入运行钱包/身份/账本/日志 |

核心未改变行为，所以本轮未运行完整 `tools/quality.ps1`，也未运行 race、性能或生产安全审计。46 包/1777 项 Go 全量质量属于 preview.7 的历史证据，不能记为本轮重跑。

### 真实本机新链

新目录为 `superfast-node/tmp/superfast-stage-windows11-20261025-145336-e745a45c`，链 ID `superfast-stage-20261025-065337-f6276c0781efd350`。只使用临时身份、同一临时钱包、中文/空格独立目录及回环端口；实际运行的是从 Setup 提取、与最终交付核心逐字节同哈希的二进制。

实际完成逐个四节点创建、公开连接导入、预创世 P2P、四份双签登记、固定经济政策及创世冻结；前三份不打开账本。错误密码不改变配置，无效钱包签名被运行中的核心拒绝，相同登记重试只返回既有结果、人数不增加。第四份登记后，在实际写完两份节点激活配置时由验收脚本注入异常，重新从磁盘加载再完成另外两份，未放宽核心校验。另做全部激活后中断恢复和原账本重启。注入异常是可控故障测试，不是断电验收。

四验证者共同最终确认区块 `GNxT3aW4xVzhpQUNsguMkNbCaMT5wni38Ehuf9unBXbn`，状态根 `7h7BeoThf3tG2nbJgeoMaTiaptUqwy6gdJXANnCvcKq6`。第五全节点从公开清单同步到同块、同根，停止并复用原配置和账本后仍能查询该块。所有本次进程结束，十个回环端口重新 bind 成功。

另外的新链通过真实鉴权管理 API 验证：独立启停、重复启动拒绝、重启只替换目标 PID且配置字节保持、端口占用拒绝及重试、四节点账本继续推进。另一新全节点完成两次启停、管理父进程直接退出后 EOF 停机、原账本重新打开及配置重载。DOM 测试与这些真实接口测试分开记录。

### 用户本轮授权的手机测试

实际连接的手机为 Android API 36 / arm64-v8a。使用本轮源码编译的 Linux arm64 原生核心，在新目录 `/data/local/tmp/superfast-stage-04963de6fd64c8f9bb8fda81` 运行普通全节点；未安装 APK，未恢复旧节点或接触手机钱包。

四个 Windows 验证者与手机使用本轮临时 USB ADB 回环通道。手机验证高度 337 对应区块 `HxwbfG2Xs4GYqfWwehMcgZLtuHgoK8dfyb4sbkr1L68b`、状态根 `HNv5TEYPMBqgXYwpDPZyvYATophwuvMKq46t1z9646QS` 与 Windows 一致，观测到高度 338。两次 managed EOF 停机、原配置/身份/账本重开通过。ADB socket 经独立 cat 管道接入原有 managed stdin 校验，未改变或绕过核心要求。

早期直接传 ADB socket 被核心正确拒绝，首次 30 秒冷同步窗口也超时；最终以 180 秒上限完成真实检查。这些失败不隐藏为成功。全部测试进程停止，新增 ADB forward/reverse 已逐条移除；保留手机原有两条其他用途的 forward。主机端口重新 bind、手机 RPC/P2P 连接拒绝检查通过。手机隔离测试目录保留，未删除身份或账本。

这是 USB 通道下的跨设备全节点验收，不能外推为跨 NAT、WAN、公网、手机验证者或 Android 后台长期稳定性通过；没有将功能日志用于性能 SLO。

## 交付物与哈希

目录：`F:\workSpace2030\superfast\superfast-admin\release\preview.11-release\`。

| 文件 | SHA-256 |
| --- | --- |
| `superfast-Node-0.2.0-preview.11-Setup-x64.exe` | `674b295e5079c2bf953a8d32fd52fff3a93d9f44ca92344ff73d4388237265b9` |
| `superfast-Node-0.2.0-preview.11-Portable-x64.exe` | `b48e63e5b30d743490cc96ac2df6cf545b3a4b9f5e6b9c1da9e94a748f5d8e57` |

Windows 包内核心 SHA-256：`dd2caa8cc1ef7688e7333d83d6fe3e846c4c7e3c6f41d5f068fad8ad1037d874`。手机 Linux arm64 核心：`91ce7e40249472187fa6d8762ebeed109cbde52d7eddcdc9c00b0c1d7f450ef8`。

两包 PE 文件版本及产品版本均为 `0.2.0-preview.11`；Authenticode 状态为 `NotSigned`。包不预置公共网络，打开面板不会自动创建链或启动节点。完整清单另见交付目录 `SHA256SUMS.txt`。

## 用户安装、启动与数据说明

1. 这是未签名预览版。安装/升级前，通过托盘「退出并安全停止节点」结束旧版。Setup 选择当前用户可写的程序目录；首次安装完成后使用桌面或开始菜单「superfast Node」快捷方式。实际快捷方式及重复启动体验仍待隔离 Windows 验收。
2. 升级选择原安装位置，复用 `<程序目录>/data/`。安装器拒绝在程序仍运行时继续；更换位置先卸载旧版并保留数据。Portable 放在可写目录，使用外层 EXE 旁的 `data/`；同一目录里的 Portable 版本共用这个数据根。不可写时会报错，不回退 AppData。
3. 打开面板后，已有节点在卡片「开始」「停止」「重启」。启动就绪只表示进程及 RPC 就绪，共识和最终确认需查看详情真实数据。默认关闭窗口进入托盘；关闭此偏好或选择托盘退出，会先安全停节点。
4. 新建本机网络：钱包页创建并备份普通钱包 →「创建与加入」逐个创建四节点，每次选择独立账本目录 → 导入公开连接信息 → 同一钱包分别签署四份初始登记 → 核心冻结创世并启动。第四份后中断可「继续完成创世」。已有网络使用可信公开清单导入全节点，再在卡片启动。详细步骤见 [逐个组网指南](sequential-bootstrap-guide.md)。
5. 卸载只按清单处理应用程序文件，保留 `data/`、独立节点目录、账本和用户文件；旧 AppData 不自动载入、迁移或删除。钱包可通过原有助记词/加密备份恢复，不自动搬迁节点身份。**手动删除整个程序目录会删除其中的 data，操作前应自行备份。**

仍待隔离 Windows 实测：首次安装/目录选择/快捷方式、重复启动、中文及空格安装路径、目录拒写/锁文件/磁盘满下安装器体验、实际跨版升级与回滚、卸载保留数据、Windows 会话退出及托盘行为。包内容检查和替身测试不能替代这些项目。本轮未推送、公开发布或部署公网。
