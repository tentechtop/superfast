> 这是源工程的历史记录副本。其二进制、账本和测试结果不属于 superfast-node 本轮验收；本项目实际结果见 [新工程验证记录](../docs/verification.md)。

# superfast 节点控制面板验收（2026-10-16）

本记录区分三次实际采样：普通部署钱包签名登录及节点生命周期、加入安全加固后的完整 TOTP 流程、最终发布包的 HTTP 冒烟。**启动/重启后恢复 1,136 块及相同状态根、停止、钱包签名与动态验证码登录、启用/关闭 MFA 后撤销旧会话，均有实际进程或 HTTP 结果。** 三次所用 EXE 摘要分别列出，不将早期采样包标成最终版本。

测试全程使用后台命令行和 HTTP，没有启动浏览器、桌面镜像或鼠标键盘自动化。没有读取真实创世钱包私钥、修改原钱包账户、恢复手机节点/FRP，或向公网部署。

## 1. 实际普通钱包登录与生命周期

原始数据来自本轮已经停止的隔离同步 stage：

```text
tmp/superfast-stage-sync-fixed-20261016-211149-0a63ac/
```

仅将其 `data/node1` 复制到新的 `tmp/panel-owned-stage-20261016-213546-04afdab3`，不覆盖源账本或源配置。配置通过保留整数精度的 JSON 读写更新独立 data path、回环 P2P/RPC 空闲端口，清空 bootstrap peers。保留原有链身份以恢复该测试历史；没有将旧正式链重新接入。

使用 `superfast-wallet new-key` 生成全新的临时部署钱包，实际运行：

1. `-prepare-owner` 生成公开部署声明。
2. `sign-node-ownership` 由临时钱包本地签署。
3. `-bind-owner` 验证并写入克隆配置的所有者记录。
4. `-import-node` 通过可信本机 CLI 登记；此过程未启动节点。
5. 后台隐藏启动独立面板进程，`-no-browser -listen 127.0.0.1:0`，使用独立 panel state。
6. 通过真实 HTTP 下载 challenge，实际调用 `sign-node-login`，再提交公开签名验证并获得会话。
7. 通过面板 API 启动、读取状态和日志、重启、停止，最后退出登录。

这里调用的是实际 Windows EXE、实际 Pebble 账本和真实 HTTP 服务，不是 mock manager，也不是仅静态检查 HTML。

| 已通过的检查 | 实际结果 |
| --- | --- |
| 创世整数保持 | 初始供应 `10000000000000000000` lamports 未经过浮点转换 |
| 部署证明 | 临时钱包 prepare/sign/bind/import 全链路成功 |
| 默认进程行为 | 导入节点不会自动启动 |
| 匿名访问 | 只得到登录页；带公开 CSRF 上下文但无会话的管理请求返回 401 |
| CSRF/来源 | 缺 CSRF 上下文返回 403；已有会话的跨来源请求仍返回 403 |
| 钱包登录 | 下载挑战→本地钱包命令签名→HTTP verify 成功 |
| 会话 cookie | `HttpOnly` 与 `SameSite=Strict` 生效，值不写入报告 |
| 挑战重放 | 已使用签名再次提交返回 401 |
| 私有面板 | 有效会话显示控制面板；退出后回到登录页 |
| 启动 | 当前面板拥有的子进程恢复 head/finalized height 1,136 |
| 日志 | 有实际日志，尾部有界；该次返回 15 行 |
| 重启 | 替换为新的子进程，重新恢复相同 1,136 块、最终确认 hash 和状态根 |
| 停止 | 当前面板停止自己创建的子进程，P2P/RPC 端口关闭；状态为未拥有、未运行、不可达 |
| 退出登录 | 旧会话不能继续读取私有 API，返回 401 |

启动与重启对照：

```text
finalized height: 1136
finalized slot:   1140
finalized hash:   CenMBVk7DwWp8wK91VnX8HLB75914sV92bgVfRSQYqVf
chain identity:   CYxRwgqBkhrS3B35nsnJ5tCwAUh9X4F8w5dJjhnpkb7p
state root:       BCSRkuPssMgRSofb4i2oRZcLjMy3fpsuRikWvxtPP6D7
```

启动后的不同 PID 和停止后的空 PID 已保存在公开报告。Windows 当前停止方式是结束确切拥有的子进程；本次重启实际检查了强制停止后持久化状态可恢复，未将其描述为优雅停机。

本次没有设置 reference RPC，因此同步状态保持 `unknown`，没有因为节点已经恢复本地 1,136 块就显示“已追平网络”。停止后状态为 `offline`。

最后面板及其测试节点均停止，相关端口关闭，没有使用额外 PID 清理兜底。源配置与源 `data/node1` 的 **13 个文件 SHA-256** 清单前后不变；这里的 13 个文件是成功同步重测目录，不与更早同步 baseline 的 17 文件清单混为一谈。密钥保留在被忽略的临时目录供后续同钱包验收，不进入仓库或报告。

公开原始报告：

```text
tmp/panel-owned-stage-20261016-213546-04afdab3/lifecycle-report.json
```

## 2. 此次所测包摘要与边界

三份程序从当时已经构建完成的 `dist/superfast-node-deployer` 复制到本次独立 `tmp/bin` 后执行，没有占用 dist 程序供后续重构建。

| 当时实际运行的文件 | SHA-256 |
| --- | --- |
| `superfast-node.exe` | `881fb131960d46756f7f58efef8d064c6522e4c9e9b9abe8bc56cd4fab270afc` |
| `superfast-node-deployer.exe` | `68e7b7c5d0b68886154e1cee66885f8fd03b1bc67e011a0a427c459daa86758d` |
| `superfast-wallet.exe` | `12ec451d891638d2bac393f0b606ae014bf47fff4f5f075c901190e5613ece38` |

以上是**普通钱包生命周期采样包**，不是之后包含全部弱公钥、junction 和 TOTP 加固的最终包摘要。本轮没有对节点性能计时：同期编译/测试会争用资源，而且此项验证目标是身份授权、进程归属和持久化恢复。

HTTP 模板可见性、授权和后台 API 已验收；没有执行浏览器渲染、页面交互或截图验收。

## 3. 已保留的失败与修正

较早一次使用 `superfast-core` 兼容 junction 路径，CLI 导入被拒绝，节点尚未启动。失败报告保留于：

```text
tmp/panel-owned-stage-20261016-213227-a0791f4e/lifecycle-report.json
```

实际诊断发现：本机 Go 1.25.12 对此 Windows junction 的 `Lstat` 返回 `ModeIrregular`，`Readlink` 能得到真实 `solana_golang` 目录，但 `filepath.EvalSymlinks(junction/子文件)` 返回找不到路径。不能据此将本地兼容入口误判为一个不存在的节点程序。

源代码已增加逐级 `Lstat` / `Readlink` 解析和真实 Windows junction 单测，最多 32 次展开，每次展开前继续拒绝 UNC 等非本机目标。没有通过放开任意网络路径解决问题。上述成功生命周期使用实际 `solana_golang` 本地路径；该成功结果本身不等于旧 EXE 已含 junction 修复。

包含此修复的定向回归 `go test ./cmd/node-deployer -run '^TestLocalNode' -count=1 -timeout 2m` 已通过（2.793 秒），包括实际创建临时 Windows junction 后读取子文件的测试。最终包 HTTP 验收仍须独立记录。

## 4. 后续最终包回归

弱/低阶 owner 公钥拒绝、junction 与 TOTP 加固之后，已重新构建并完成真实 HTTP MFA 验收。使用上一轮新生成的临时部署钱包，未读取真实创世钱包密钥。独立 panel state 登记了 A 与 B 两个配置：A 使用原临时钱包已签配置；B 从未绑定的隔离 stage 源配置复制，生成独立 peer 身份，再由同一临时钱包签署新的所有权声明。没有删除或替换已有所有权证明。

公开报告与脚本：

```text
tmp/panel-mfa-final-20261016-214118-7ff03c6a/mfa-report.json
tmp/panel-validation-20261016/owned_mfa_accept.py
```

报告的 16 项检查全部通过，涵盖以下行为：

| 实际操作 | 结果 |
| --- | --- |
| 使用 `superfast-core` junction 路径导入配置及程序 | 最终路径解析修复生效 |
| 登记同钱包所有、实际 peer 不同的两个节点 | 独立签名验证成功，没有自动启动节点 |
| 匿名管理和 MFA setup | 返回 401 |
| 第二个面板使用相同 state | 拒绝启动，未出现并发因子存储写入 |
| 钱包 CLI 签署新 challenge | 登录成功 |
| setup 返回本地二维码、URI 和待确认密钥 | PNG 与 URI 有效；确认前未持久化因子 |
| 正确动态码确认 setup | 成功；因子以 Windows 当前用户 DPAPI 封装保存，文件不含明文 secret/OTP |
| 启用后原 cookie 再访问私有 API | 立即返回 401 |
| 节点 A、节点 B 分别仅提交正确钱包签名 | 都返回 401；新 challenge 都声明 `totp_required=true` |
| 等待下一时间档，签名加正确 OTP 登录 B | 成功，可管理同一钱包的 A/B 两个节点 |
| 等待再下一时间档，正确未用过的 OTP 关闭 MFA | 成功；原 MFA 会话立即返回 401 |
| 关闭后重新取得 challenge 并由钱包签名 | 无 OTP 登录成功，状态确认为关闭 |
| 最后退出登录 | 私有 API 再次返回 401 |

本次未发出任何节点启动请求；临时 panel 结束后对应端口已关闭。等待动态码期间每次 sleep 最多 5 秒。报告不记录 TOTP secret、OTP、cookie、CSRF token 或私钥。

该 MFA 采样包摘要：

| 文件 | SHA-256 |
| --- | --- |
| `superfast-node-deployer.exe` | `c12e0698f32a900a14719694f482155fd9a63e423a9ddf057e990ad354b4c13d` |
| `superfast-wallet.exe` | `382c6cfd129779c88c5bd62756c94198e772fc9ad721e01a48d73f8c69d578fd` |
| `superfast-node.exe` | `228dcd620d28c4f195b6114d05d3896b7006e177b9de1371f9b8298ac4d9e16d` |

之后仅远程部署临时 peer 配置的原子 DACL 写入 helper 发生变化，钱包/MFA、会话、路由与页面代码未变。相关权限定向回归通过（`tmp/panel-validation-20261016/final-console-permissions-tests.log`，5.428 秒），再生成发布包。因此完整两档 MFA 操作用上表采样包证明；发布包另外执行下面的真实 HTTP 检查，不声称完整生命周期在新摘要下全部重跑。

发布包报告：

```text
tmp/panel-release-smoke-20261016-214233-595f5927/release-smoke-report.json
tmp/panel-validation-20261016/build-release.log
tmp/panel-validation-20261016/release_http_smoke.py
```

发布包面板 SHA-256 为 `a69920931436818e743820a0ecc1d14ea5653e2a31ef8298d11ea9a4ab02af7d`；钱包与节点 SHA-256 与 MFA 采样包相同。8 项检查通过：完整构建记录、回环服务实际启动、匿名只显示登录页、正常 CSRF 上下文、公开目录仅 `{node_id,name,owner_wallet,identity}`、匿名节点管理 401、匿名 MFA 状态 401、同 state 第二面板拒绝启动。该面板进程也已停止，测试端口已关闭。

补充源码回归日志：

```text
tmp/owner-totp-test-20261016.log
tmp/panel-validation-20261016/final-owner-mfa-tests.log
tmp/panel-validation-20261016/final-ownership-core-tests.log
```

TOTP 专项通过（0.565 秒）；钱包/认证/公钥定向包分别通过（4.460 / 0.288 / 0.659 秒），配置所有权相关核心包通过（1.558 秒）。其中窗口、重放、损坏存储、失败写入、并发与低阶公钥属于源码测试；本记录不会把 HTTP 成功登录次数扩大解释为这些反例全部在 EXE 上重复运行。

审查后仅补强 `owner_totp_test.go`，再次通过专项回归（0.757 秒，`tmp/owner-totp-test-final-20261016.log`）：损坏文件前先确认双因素会话确实有效；登录和关闭的落盘失败场景使用正确新码，验证会话、factor generation、已用时间档和密文均保持，恢复存储后同码可成功。未改生产代码。最后对面板、钱包、utils 与 posnode 执行的 `go vet` 通过；Linux 控制面板与其测试包交叉编译通过，未声称 Linux AES-GCM 分支已运行验收。

脚本准备阶段另有一次 Python 环境兼容错误：本机 `hashlib` 没有 `file_digest`，在任何 panel/节点启动前退出。改成流式 SHA-256 后完成上述 16 项，不涉及节点或认证实现失败；失败记录保留于 `tmp/panel-mfa-final-20261016-214113-43db8019/mfa-report.json`。

本轮只做隔离验收，测试服务均已停止。用户手动启动发布包后，默认通过 `http://127.0.0.1:18880/` 访问；此地址不是当前在线状态的声明。没有验证公网部署、无人值守常驻恢复、跨 Windows 用户 DPAPI 迁移、真实手机验证器扫码或浏览器交互。
