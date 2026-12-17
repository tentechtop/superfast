# 2026-11-07 Cosmos 0.3.0-preview.8 交付与证据

本轮修改管理端，不改变 Go 链规则、用户已运行网络或账本。使用步骤见 [操作说明](cosmos-remote-and-logs.md)。

## 实现范围

- 卡片新增复制和配置文件。复制公开 genesis/peers 和日志策略，新建独立普通节点身份、目录、端口；不复制账户、账本、验证者资格或任意手工 TOML 参数。配置仅允许 config.toml/app.toml/client.toml，通过固定记事本打开，拒绝链接转向其他路径。
- `logs.mjs` 持久化本机运行输出，按 UTF-8 字节滚动，默认每文件 10 MB / 保留 7 天 / 每节点合计 100 MB。运行中保存立即应用；每分钟、保存及启动清理过期文件，超过总空间先清理旧文件。只在面板 node-logs 专属目录非递归删除自有文件，不裁剪账本。输出流在写盘期间施加背压，磁盘错误显示在卡片/设置，不隐式停止共识。初始化密钥命令不进入日志。
- 添加 Linux/Windows SSH 主机、选择准备好的独立 Docker 容器部署普通节点；SSH 命令固定，参数分别转义/PowerShell 编码，输出与时间有界。首次主机指纹确认并固定，可选 safeStorage 密文保存密码；不向页面返回密码。容器操作核对 ID、标签和卷，部署失败保留数据。退出面板不停止远程容器，停止操作不自动强杀。
- 当前远程要求 Linux x64 Docker 引擎；Windows 仅为 SSH 主机加 Linux 容器模式。其他应用容器只读。需真实可达的 P2P 引导地址，本机回环网络不会自动变成公网网络。无 Kubernetes 调度、原生 Windows 容器、远程验证者或跨服务器创世结论。日志新设置只管理本机面板保存的输出，不控制 Docker 日志或宿主机系统日志。

## 实际验证

1. `npm run check`、`npm test`（81 项 Node、41 项 DOM）、`npm run build` 全部通过。日志真实文件覆盖滚动/UTF-8/过期/总量/重新打开/目录链接拒绝；表单覆盖每节点草稿和运行中保存；配置打开通过固定 spawn 替身验证，不是实际记事本交互验收。
2. Windows 原生六节点：`superfast-node/tmp/superfast-stage-cosmos-clone-Gcf3Pf/verification.json`。四验证者加两个复制普通节点，6 个独立公开 P2P 身份、24 个独立端口、相同 genesis、无复制 keyring，全部实际同步至高度 ≥ 2。6 份运行日志写盘，运行中更改策略后重载配置确认持久化。全部测试进程安全停止，24 端口可重绑定。此前 `superfast-stage-cosmos-clone-iCOnz9/` 为仅复制的验收。
3. 真实临时回环 SSH server/client 验证指纹确认、认证、指纹变化在认证前拒绝、命令边界及超时。Docker 回应与 SFTP 操作为替身，验证指定目标、新卷初始化、公开配置传输、禁止重复部署、身份变更拒绝及失败保留数据。未提供实际服务器凭据，本机 Docker daemon 未启动；未做真实 Linux/Windows 服务器、Docker 容器和远程出块验收。
4. 独立无头 Edge 加模拟桥接渲染节点、复制、日志设置、服务器、新增服务器和部署弹窗；1240px/760px 无横向溢出。最终图片 `.local/cosmos-preview8-layout-9tbOWF/`。首轮 fixture 缺少 genesis 哈希导致渲染错误，补齐 fixture 重跑，失败图片不计入通过证据。
5. Go 源码未改，Windows 核心重建保持 SHA-256 `d9aee927e98ff4039950f1e6d4869571fc0f41a65c5b992b891610f969e5398b`。同源 Linux amd64 / CGO=0 交叉构建通过并检查 ELF 头，SHA-256 `7cd118fe41e2407df74b0dc1e0223e84550c569d922e968c73e7524f4e2adba8`；未实际运行 Linux 核心，未重跑 Go 全量质量入口。
6. 新依赖 ssh2 固定 1.17.0，更新锁文件并执行 npm ci --ignore-scripts。安装包只放纯 JS SSH 运行库及必需依赖/许可证，无 optional native addon、测试密钥或用户 SSH 文件。解包后实际 require Client 通过。

## 安装包

`release/cosmos/0.3.0-preview.8/windows-x64/superfast-Cosmos-Node-0.3.0-preview.8-Setup-x64.exe`

- 大小：195,482,955 字节。
- SHA-256：`9ffd523be1f1959a88fb05f0d5c158319f4ec77630c413af33ee551d57e7ddb3`。
- ASAR SHA-256：`67410a32e9825196cf49f47c164a8016a1f90b0addfa521b58466041c6971bf0`。
- 133 个载荷文件、ASAR 白名单/源码哈希、双平台核心、SSH 运行库、版本、NSIS 程序文件清单核对成功。[验包结果](../release/cosmos/0.3.0-preview.8/windows-x64/verification.json)。
- 首次提取因 npm ignore-scripts 后 vendor 中缺少名为 7z.dll 的副本失败。验包器改为在独立 inspection 目录放置固定 x64 EXE/DLL，再对同一产物重新验包通过；交付 EXE 未改。
- 解包程序在新 `superfast-node/tmp/superfast-stage-cosmos-installed-3c5da6b8c9/application/` 实际启动，出现主窗口和 renderer；单次到主窗口 2053 ms，重复启动退出码 0，正常关闭退出码 0，数据跟随测试程序位置，ASAR/核心哈希匹配。证据为 stage 下 `installed-payload-startup.json`。未启动节点。

仅为本机解包启动样本，不是冷启动性能保证。Setup 向导、干净系统安装、实际升级/卸载未执行；当前未签名预览。旧产物和用户原安装保持原状。
