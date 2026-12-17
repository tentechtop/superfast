# Cosmos 0.3.0-preview.14：节点端口与 REST

## 使用

在「节点管理」的目标节点卡片点击「端口与 REST」，直接进入该节点的端口设置。页面显示 Ethereum RPC、CometBFT RPC、gRPC 和 P2P 的各自端口，节点运行期间可以查看。要改变端口或 REST，先停止目标节点；开启「启用 Cosmos REST」，按需设置端口并保存，然后由用户再次启动该节点。地址示例为 `http://127.0.0.1:1317`，可访问 `/cosmos/base/tendermint/v1beta1/node_info` 验证链 ID。

REST 默认关闭，原有节点的设置在读取时不写入、不自动启动或更改节点目录。启用时默认端口为 1317，每个节点可独立设置；已启用的 REST 端口与所有节点的其余端口参与冲突校验，启动前也检查本机占用。只监听 127.0.0.1，手机或其他服务器无法直接使用电脑的回环地址；本版未提供公网或局域网开放功能。外部运行节点的实际端口与 REST 由原启动程序控制。

设置保存在安装位置 `data/cosmos/cosmos-profile.json`，不修改节点的 `app.toml`、身份或账本。创世验证者 P2P 端口仍不可在此单独修改。面板不会为启用 REST 自动停止或重启节点。

## 验证

- 管理端 `npm run check`、`npm test`（111 项 Node、41 项 Vitest）及 `npm run build` 通过。专项测试覆盖旧记录默认关闭、各节点独立保存与重开、启用状态和端口传给监督器、节点运行时禁止修改、REST 与其他节点端口冲突。
- 在新隔离目录 `../../superfast-node/tmp/superfast-stage-cosmos-rest-k02LqA/` 创建临时四验证者网络：实际查询节点 REST 并确认链 ID，使用原生 HTTP 确认不允许的 Host 被拒绝；安全重启后 REST 仍可访问，关闭 REST 并再次启动后接口端口可用，结束后全部测试节点正常停止并释放端口。该测试未使用用户节点或密钥。
- 在 `../../superfast-node/tmp/superfast-stage-cosmos-ui-EMEEsN/` 以模拟公开节点状态渲染真实页面，验证从卡片进入正确节点和端口页、运行中只读、REST 开关、冲突提示、保存及重新进入；同时检查不同窗口宽度和缩放。它不是真实用户或实际安装器的人工交互验收。
- 中间一次真实节点脚本用 Fetch 设置 Host 测试策略，但 Fetch 把 Host 重写为 URL 主机而错误得到 200；改用原生 HTTP 后实际取得 403，最终结果通过。一次模拟 UI 脚本使用不支持的顶层 `await` 导致语法错误，改为 Promise 后重跑通过。
- 中间 preview.13 的窄视口检查发现 506px 设置标签横向溢出，preview.14 改为按宽度换行并重跑通过；最终交付使用新的版本和输出目录。
- Cosmos Go 核心未修改；本轮不声称新的公网访问、手机网络、真实升级/卸载或安全审计已经完成。

## 安装包

`release/cosmos/0.3.0-preview.14/windows-x64/superfast-Cosmos-Node-0.3.0-preview.14-Setup-x64.exe`，195,759,076 字节，SHA-256 `dc2fa07411a27afb0c0461ee0ca9142346e8c403d5e146cfe853004d6fd4fd39`。包内 145 个载荷文件、版本、资源、Windows/Linux 节点核心、钱包与 SSH 运行库、程序文件清单和 ASAR 源码均通过提取核对；Windows 核心 SHA-256 `3f3d98bdac355e20c03196e1214872d67daf44cfd8227154d6eee91dfa393781`。安装器为未签名预览，未执行实际安装、升级或卸载；清单上的数据保留机制不能替代实际安装流程验收。
