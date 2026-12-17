# Windows 桌面安装包交付经验

2026-10-26 preview.18 已分别生成 Windows/Linux 新包并提取验包；保留旧包和稳定性进程。本版 Linux 为交叉构建，未重做原生运行/GUI，Windows 实际安装升级卸载未验收。当前包哈希及日志范围见 [稳定候选交付](delivery-preview18-stability-20261026.md)。下文各旧版内容保持历史范围。

2026-10-25 preview.16：普通 MetaMask npm 候选仍未发布/允许列表，统一 Windows/Linux 构建和分发验包保持，见 [发布前记录](metamask-stable-preflight-20261025.md)。

2026-10-25 接续 preview.15：实际 Flask 扩展验收和缺失交易时间显示修复见 [本轮记录](metamask-extension-acceptance-20261025.md)。当前统一入口保持 package:windows/package:linux，历史包不覆盖，安装器交互仍未验收。

2026-10-25 当前入口：`npm run package:windows`（兼容 `desktop:dist`）和 `npm run package:linux`。它们统一执行检查、测试、构建与提取验包，拒绝已有输出目录并互斥构建。当前 preview.13 路径、全部 SHA-256 和实际/未执行矩阵见 [本轮交付](delivery-preview13-20261025.md)；参数及 Linux 权限归档见 [Linux 与打包指南](linux-and-build-guide.md)。下文 preview.10/11 经验保留原历史范围，不能替代 preview.13 证据。

整理日期：2026-10-17。依据 superfast Node 实际实现及 0.2.0-preview.10 交付记录；下面区分已完成的做法和尚未验证的发布环节。

## 1. 先理解我们交付的是什么

目标是让用户下载、选择安装位置、通过快捷方式打开面板，并在面板中运行节点。为此，需要同时解决桌面窗口、运行环境、节点程序、安装器和数据保存位置。

| 部分               | 本项目做法                                              | 对应文件                                    |
| ------------------ | ------------------------------------------------------- | ------------------------------------------- |
| 操作面板           | React + TypeScript，经 Vite 构建成静态资源              | `src/`、`dist/`                             |
| 桌面窗口与系统功能 | Electron 主进程管理窗口、托盘、文件选择器、单实例及退出 | `desktop/main.mjs`                          |
| 页面与主进程通信   | preload 暴露有限的专用方法，主进程验证调用来源          | `desktop/preload.cjs`、`desktop/policy.mjs` |
| 本机管理服务       | 主进程启动回环 HTTP 服务，提供页面与受保护的管理 API    | `server/app.mjs`                            |
| 区块链节点         | 将相邻 superfast-node 工程编译为 Windows x64 程序       | `tools/build-desktop.mjs`                   |
| 安装与分发         | electron-builder 生成 NSIS 安装版及 Portable 免安装版   | `electron-builder.json`                     |

用户双击快捷方式后，Electron 主进程启动本机服务、打开面板，再按用户操作启动包内节点。Electron 提供页面显示和 Node.js 运行能力，包内另有已编译的 Go 节点，所以用户电脑不需要安装 Go、Node.js、npm 或开发环境。当前两个分发包约 131 MB，包含桌面运行环境，不能只按前端资源大小估算安装包体积。

职责继续分开：节点工程只提供协议和 API，前端资源保留在独立面板工程；不为了打包把 HTML、JS、CSS 塞回链核心。

## 2. 打包链条要明确且可重复执行

当前 `npm run desktop:dist` 的执行链是：

```text
React/TypeScript 源码
  → 类型检查与 Vite 构建 → dist/

Go 节点源码
  → Windows x64 编译 → .local/desktop/bin/superfast-node.exe
  → 记录提交、工作区是否有修改及二进制 SHA-256

桌面代码 + 前端资源 + 运行时依赖 + Electron + Go 节点
  → electron-builder
  → Setup-x64.exe + Portable-x64.exe
```

已采用的固定项包括 package-lock 依赖锁、Go 1.25.12、`CGO_ENABLED=0`、`GOOS=windows`、`GOARCH=amd64` 和 Go 的 `-trimpath`。这些用于明确本次构建条件；没有据此声称不同机器生成的完整安装器必定逐字节相同。

构建机器需要 Node.js/npm 和 Go。新接手时先读 package.json、锁文件、构建脚本及安装器配置，确认实际使用的版本，不靠系统中另一个同名工具推断。

在 `superfast-admin` 中进行后续打包，可按以下顺序操作。先同步更新 package.json 和 package-lock.json 中的应用版本；下例按完整版本创建新的输出目录：

```powershell
$ErrorActionPreference = 'Stop'
$releaseVersion = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
$releaseOutput = "release/$releaseVersion"
if (Test-Path -LiteralPath $releaseOutput) {
    throw '该版本输出目录已存在，请核对版本并使用新的输出目录。'
}

npm ci
if ($LASTEXITCODE -ne 0) { throw '依赖安装失败' }
npm run check
if ($LASTEXITCODE -ne 0) { throw '类型检查失败' }
npm test
if ($LASTEXITCODE -ne 0) { throw '测试失败' }
npm run desktop:dist -- "--config.directories.output=$releaseOutput"
if ($LASTEXITCODE -ne 0) { throw '桌面构建失败' }
```

`desktop:dist` 已包含 `npm run build`，随后编译节点并打包。此前实际交付目录使用 `release/preview.7`、`release/preview.8`；目录名称可以调整，关键是每版使用新目录，交付文件名中的版本与应用版本保持一致。

Go 行为有修改时，先在 superfast-node 执行 `tools/quality.ps1`，再做对应的隔离节点验收。只有界面改动且核心二进制哈希不变时，可引用上一版核心验收，但必须明确写成历史结果。功能回归、真实节点验收和性能测量分别记录；性能测量在编译及重测试结束后单独进行。

## 3. 安装器配置如何兑现用户体验

NSIS 采用向导安装，而非全自动单击安装。关键配置与结果如下：

| 配置                                       | 作用                                 |
| ------------------------------------------ | ------------------------------------ |
| `oneClick: false`                          | 使用安装向导                         |
| `allowToChangeInstallationDirectory: true` | 用户选择程序安装位置                 |
| `perMachine: false`                        | 当前按用户安装                       |
| `createDesktopShortcut: true`              | 创建桌面快捷方式                     |
| `createStartMenuShortcut: true`            | 创建开始菜单入口                     |
| `runAfterFinish: true`                     | 安装完成后提供启动程序的选项         |
| `deleteAppDataOnUninstall: false`          | 卸载不自动删除应用数据               |
| `afterSign` 与 `nsis.include`              | 生成程序文件清单，卸载仅清理随包文件 |
| 独立 `artifactName`                        | 清楚区分版本、Setup、Portable 与 x64 |

前端、桌面代码及运行时依赖打入 `app.asar`。Go 可执行文件通过 `extraResources` 放到 `resources/runtime/`，主进程通过 `process.resourcesPath` 定位它。需要由操作系统执行的程序不能只当作普通 JS 文件塞进 ASAR，再假设可以按文件路径启动。

主进程运行时导入的依赖必须属于生产依赖，不能只在开发环境中存在。免安装包同样需要核对运行时依赖，不能仅验证 Setup。

## 4. 管理端数据跟随安装位置，账本逐节点选择

用户在 preview.10 明确要求管理端数据跟随安装位置。旧版固定 AppData 记录在卸载后仍会被重新读取，外部节点文件已经删除时仍显示失效卡片。新版本不自动读取旧 AppData，按程序位置确定独立的数据根，原文件保留供用户恢复。

| 内容                          | 当前保存方式                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| 程序与自带运行时              | 用户选择的程序安装目录                                             |
| 应用偏好与节点/网络索引       | `<程序位置>/data/`                                                 |
| 加密钱包文件                  | `<程序位置>/data/wallets/`                                         |
| Chromium 缓存、日志、崩溃文件 | `<程序位置>/data/session/`、`logs/`、`crashes/`                    |
| 普通导入节点                  | 本次选定目录下的 `superfast-node-ledgers/<节点ID>/`                |
| 逐个创世节点                  | 各次选定目录下的 `superfast-bootstrap-networks/<网络ID>/<节点ID>/` |

每个节点可以选择不同目录或磁盘。配置、独立节点身份、日志和账本随该节点保存在选定位置；最终账本还按链身份隔离。页面显示每个节点的实际路径，更改新节点的默认位置不会移动已有节点。

管理端使用 `desktop/data-paths.mjs` 在 Electron ready 前创建并探测 data，再设置 userData/sessionData/logs/crashDumps；不可写时明确报错，不静默回退 AppData。账本选择仍先解析真实目录、检查可写，再保存位置；取消或磁盘不可用就停止创建。不把旧账本、身份或 AppData 钱包自动搬到新位置；已有钱包通过助记词或加密文件恢复。

Portable 的 data 和登录启动都使用外层 EXE 位置，来自 `PORTABLE_EXECUTABLE_FILE`；不能使用临时解压后的内部程序位置，也不能依赖当前工作目录。安装在不同位置时，管理端记录互相独立；升级同一位置复用原 data。

仅设置 `deleteAppDataOnUninstall: false` 不足以保护安装目录里的 data：electron-builder 默认会递归移除安装目录。`tools/nsis-program-files.mjs` 的 afterSign 从干净包目录生成 `build/program-files.nsh`，`build/installer.nsh` 用它替换 customRemoveFiles。仅移走实际随包文件，占用失败时恢复；只非递归删除已空的程序目录，保留 data、账本和用户自行保存的文件。构建发现顶层 data 或链接时拒绝；生成清单不是源文件，不能手动沿用旧版本清单。实际安装升级卸载仍需另做验收。手动删除整个程序目录会连同 data 删除，因此须先备份钱包。

electron-builder 会在 afterSign 之后添加 `resources/elevate.exe`。当前固定 `packElevateHelper: true`，生成器把这一已知程序文件一并登记；最终验收再次枚举实际 payload，要求与清单完全一致，不能只检查打包早期的目录。

## 5. 桌面封装还要管理节点生命周期

关闭窗口、进入托盘、退出面板和停止节点是不同操作，需要各自明确行为。本项目默认关闭窗口进入托盘，用户从托盘退出时，先安全停止由本面板启动的节点，再结束面板。打开面板本身不会自动启动链节点。

Windows 中向进程发送终止信号，不能直接等同于 Go 完成数据库关闭。当前桌面路径使用 `-managed` 和私有 stdin 管道：主进程关闭管道，节点收到取消请求，退出监听并关闭账本。桌面监督器等待退出，超时报告仍在安全关闭，不直接强制杀掉托管节点。只管理本面板启动的子进程，不接管外部节点。

启动前做 `-check-config` 和本机端口检查；创建或创世切换期间阻止冲突的启停请求。重复点击、启动失败、关闭过程中再次操作都应有明确状态，不能只调用一次 spawn 就宣称“节点运行成功”。是否形成共识、最终确认到哪里，还要查询真实节点结果。

## 6. 本机应用也需要清楚的访问边界

Electron 页面关闭 Node 集成，开启上下文隔离和沙箱，通过 preload 暴露有限的方法。主进程验证主窗口、主 frame 和本机来源；页面不能提交任意程序路径或任意待签名内容。

管理 HTTP 服务只绑定回环地址，使用随机会话令牌、Host/Origin 校验及 RPC 白名单。安装器不打包验证者秘密、用户钱包、账本、运行日志或会话凭据。桌面文件夹选择、钱包操作等走已定义的专用入口。

助记词是用户后来明确要求的专用例外：只在用户主动生成、确认、显示或恢复时通过受保护 IPC 处理，短时显示，不进入 HTTP、日志、诊断或浏览器持久存储。不能把这个例外扩展成向页面返回任意私钥的接口。

网络未预配置时，安装体验仍可完成，页面明确显示等待网络配置并禁用不适用的运行按钮。不为了让界面看起来正常而偷偷生成演示链、显示模拟高度，或恢复历史电脑/手机节点。

## 7. 踩过的坑与有效处理

| 实际问题                                                 | 处理经验                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 新构建覆盖正在使用的 `win-unpacked` 目录，文件可能被占用 | 使用新版本输出目录，保留旧产物；不要为打包结束用户当前运行的程序                               |
| 误以为用户选择安装目录后，账本自然会跟随                 | 把账本选择独立实现，并展示每节点实际路径                                                       |
| Portable 登录启动指向临时解压目录                        | 使用外层 Portable 程序路径                                                                     |
| 打包机上有依赖，安装包运行环境却未必齐全                 | 主进程依赖归入生产依赖，并分别检查 Setup/Portable 内容                                         |
| 页面显示 `Error invoking remote method...` 等技术包装    | preload 清理 IPC 错误包装，保留可理解的业务错误信息                                            |
| 只看到构建日志成功，就以为新功能已交付                   | 提取安装包，检查实际前端、主进程、版本及核心哈希                                               |
| Windows 下读取深层 ASAR 路径不匹配                       | 使用平台路径拼接，例如 `join('node_modules', '@scure', 'bip39', 'package.json')`               |
| 四个返回值字段写错，结果都是 `undefined`，比较却通过     | 先断言关键字段存在，再比较区块哈希与状态根；不能只比较集合长度                                 |
| 切换节点后保留上一节点的指标                             | 按节点 ID 隔离快照；同节点短暂失败可保留采样，跨节点必须清理                                   |
| 金额或配置被普通 JSON 数字解析、重写                     | 含链金额的配置使用精确整数/无损 JSON；配置变更保留 extensions 原始字节并拒绝未知或重复正式字段 |
| 有未提交修改，却只记录 Git 提交                          | 同时记录工作区是否有修改、实际源码/资源与最终核心哈希；提交号不足以唯一描述产物                |

## 8. 验收要对最终交付物负责

验证分成四层，结果分别记录：

1. **源码行为**：类型检查、服务测试、React DOM 测试与构建。涉及链核心时，通过核心质量入口。
2. **真实节点流程**：使用新隔离 stage、临时身份和回环端口，运行最终核心；检查真实 P2P、验签、最终确认、重启、目录实际写盘及退出后的端口释放。不得读取实际用户秘密或恢复历史节点。
3. **安装包内容**：分别提取 Setup 和 Portable，不执行安装器；核对包内版本、前端资源、桌面/服务代码、运行依赖、Go 核心及默认网络，确认没有混入运行身份或钱包，输出安装包 SHA-256。
4. **实际安装体验**：干净 Windows 的安装、升级、快捷方式、托盘、卸载及数据保留。这一层目前未完成，前三层通过不能替代它。

提取时先用 7-Zip 解出安装器中的 `app-64.7z`，再解出 `resources/app.asar` 和 `resources/runtime/superfast-node.exe`。ASAR 使用 `@electron/asar` 读取，不用执行内部程序来“看看版本”。历史具体提取路径保存在本机 `.local/` 的记录脚本中，正式证据放到 docs；不要把这些临时脚本视为所有未来版本都通用的发布工具。

当前快照：preview.10 通过 34 项服务/桌面测试和 23 项 React DOM 测试，两个分发包分别提取检查通过。新测试使用隔离 stage 真实文件和替身 Electron 路径接口，覆盖安装/Portable 保存位置、加密钱包和偏好重开、安装隔离及不可写目录；NSIS 生成清单与编译检查通过，没有实际执行安装器。真实四节点管理 API 验收为核心相同的 preview.9 结果；46 包/1777 项 Go 测试为 preview.7 历史结果。本轮未重跑节点或 Go/race/性能。当前包未做发布证书签名，也未完成干净 Windows 安装升级卸载验收，仍是预览版。

可追溯入口：

- [当前桌面验证记录](verification.md)
- [preview.10 管理端保存位置与安装包证据](install-data-20261017.json)
- [preview.9 操作重构、真实管理 API 与安装包证据](panel-refactor-20261017.json)
- [preview.8 节点列表与安装包证据](node-card-list-20261017.json)
- [preview.7 逐个组网与真实节点证据](sequential-bootstrap-20261017.json)
- [用户组网操作指南](sequential-bootstrap-guide.md)
- [Windows 既有记录与历史边界](windows-desktop.md)

可复用的交付顺序是：先把用户从安装到运行的流程做通，固定构建输入，再验证最终包中的真实文件，并把尚未完成的安装与生产验证单独列清楚。

## 9. 操作入口按用户任务集中

卡片化只解决展示形式，仍需让用户在卡片上完成日常操作。preview.8 同时在首页和配置页列节点，再要求选中节点到另一处启停，用户仍需寻找入口。preview.9 把日常控制集中在「节点管理」：各卡片直接开始、停止，详情只观察，创建与加入只负责组网和初始登记。同一网络资料按组展示，技术参数折叠。

控制状态和错误必须跟随实际节点 ID，不能只用全局选中项或全局忙碌标记。点击后立即阻止该节点重复请求；允许其他节点独立操作；切换页面后仍保留进度，失败在原卡片重试。验收既要覆盖这些 DOM 行为，也要用真实管理 API 检查目标进程、端口失败和账本恢复；仅验证按钮存在不足以说明流程好用。

## 10. 2026-10-25 稳定性交付补充

preview.11 升级不再先调用旧卸载器。先在安装目录所在盘的新临时目录解压、核对 payload 哈希，再逐文件备份并替换；可捕获失败恢复旧文件，恢复受阻则保留明确路径。卸载同样只处理构建清单，备份也在安装盘，不依赖跨盘 Rename 或默认递归 restoreFiles。data、独立账本和未列入清单的文件不参与清理。程序文件被目录替代时直接拒绝操作。不同目录安装须先卸载旧版，保留数据后另行安装；不自动迁移。

使用 afterSign 生成最终文件哈希，不能在 afterPack 对尚未写入 ASAR integrity/版本资源的 EXE 计算最终哈希。固定 electron-builder 26.15.3 的 signApp 在 signExecutable=false 时仍返回已完成资源阶段，触发 afterSign；elevate.exe 稍后加入，单独登记。最终必须运行 tools/verify-desktop-packages.mjs 分别提取 Setup/Portable，并与生成清单、当前源码和全部 unpacked 文件比较，防止把生成时机错误的清单交付出去。构建重试使用新目录；本轮只交付 preview.11-release，其他目录为调试产物。

安装/卸载检查不再使用默认强杀；要求用户从托盘安全退出。应用共用退出状态机，等待配置操作和托管子进程排空；Windows query-session-end 会请求同一路径。此处只有接口替身测试，真实关机/注销和快捷方式仍须隔离 Windows 验收。系统强制结束、断电及权限/杀毒阻止恢复的行为不能由源码推断为通过。

本轮实际测试、手机 USB 全节点范围、包路径与哈希、未执行清单见 [稳定性交付记录](windows-delivery-20261025.md)。当前核心行为未改，因此未跑完整 quality/race/性能；重新完成了真实节点功能流程。没有可用的隔离 Windows VM，未在日常系统执行 Setup、Portable 或卸载器。
