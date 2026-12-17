# Windows 交付停止与恢复范围

批次：WINDOWS-DELIVERY-STOPPED-20261012，工作包 M0.03。用户最新明确“算了 别打包winwos了”，覆盖此前 heartbeat 的 Windows 优先指令。

## 已落实的范围调整

- 停止 Windows 构建、打包、预取及相关工具链安装；保留原有工程、源码、缓存、便携节点预览和历史失败证据。未经新的明确指示不恢复 Windows 交付。
- 更新根/admin AGENTS、开发计划、构建说明和 current.json；M0.03 仍为 in_progress，后续优先 Android 钱包/管理端的真实连接、故障恢复、工作区及可访问性验证。安全和完整协议冻结前置保留。
- 原有 superfast heartbeat 保持 ACTIVE、同一对话和 30 分钟周期，提示已改为上述新范围；没有另建任务。
- native-preview workflow 的 node-windows job 设置 `if: ${{ false }}`，防止后续推送自动生成 Windows 产物。Android job 保留；其 Windows runner 构建的是 APK。
- Windows 构建代理已中断并报告无活跃自有子进程；本批没有执行安装器、提权或系统配置变更。既有只读节点和手机 USB 转发保留，历史 PID/连接证据不冒充本批重新验收。

## 取消前已取得的证据

[工具链只读查证](windows-toolchain-2026-10-12/README.md)记录官方稳定 18.10.3、当前非提升权限及缺 C++/DesktopBridge。通用 bootstrapper 的官方大小/SHA256/Microsoft 签名核对通过，文件保存在忽略的 `.build/native-downloads`，**未执行**。catalog 两次下载与 channel 的大小/SHA256 不符，原因未明，失败保留且未作为安装输入。

[原生源码审查](windows-toolchain-2026-10-12/windows-native-build-review.md)核对 Release bundle、Solution 上下文、CLI 和运行时边界；取消前实际执行锁定 Windows Hermes，exit0/HBC99。源码审查与 Hermes 版本不证明 C++ 编译、部署、安装或运行通过。

## 保留的未完成源码

- `scripts/build-admin-windows-preview.ps1` 为未验收初稿，未接入 npm/CI，未执行。代理尚未完成启动失败收尾、receipt 散列异常处理、postcheck 和目录 reparse 检查；未进行路径负例或原生前置/构建验收。仅保留并标注草稿，不继续修补取消的功能。
- `scripts/windows-toolchain-artifacts.json` 为官方 bootstrapper 和组件清单候选；没有准备/安装入口，未用于执行。
- `scripts/check-windows-prerequisites.ps1` 取消前加入 BuildTools 的 UWP.BuildTools 组件区分；运行验收未执行，desktop-bridge 结果展示字段和恢复文案仍待复核。历史前置失败继续保留。

## 本批核对边界

本批仅核对取消范围、自动接续/CI 停用、保留源码语法和交接一致性。检查实际结果保存到 [closing-checks.json](windows-toolchain-2026-10-12/closing-checks.json)。初始 handoff:check 因本批已改 current.json、尚未生成视图而返回非零；追加日志并 sync 后再检查。没有重跑 Windows 编译、还原、安装、启动或手机输入。Android 新 APK 的首屏/状态栏为前批证据，新包节点连接仍 not_run。
