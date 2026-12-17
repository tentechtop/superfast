# 本机 Cosmos 只读接口

这是开发期的备用适配器：在节点原生 Cosmos REST 关闭时，将本机 gRPC 的少量查询转换成钱包需要的 REST 格式。它不会启动、停止或修改节点，不处理密钥、签名和交易广播，也不是完整的 Cosmos REST 服务。本次连接中用户已开启节点原生 REST，钱包改用原生 REST；此前启动的适配器和对应的 USB 转发已停止。

进程只允许绑定数字形式的回环地址，启动前通过 gRPC 检查显式指定的 Cosmos Chain ID；只放行钱包所需的 GET 查询，并拒绝浏览器 Origin、其他 Host 和其他方法。EVM RPC 和 CometBFT RPC 仍需分别核验；三处身份一致不能证明节点诚实或交易已经最终确认。此工具不是公开网关，也不适用于将节点暴露到公网。

## 本次连接参数

以下端口来自本次正在运行的节点 1，仅适用于本次本机和 USB 调试会话；重启或切换节点后应重新核对端口与链身份。节点原生 REST 不是本适配器：它的接口范围和访问控制由节点配置决定。

| 项目 | 值 |
| --- | --- |
| Cosmos Chain ID | `superfast-local-1794023903570` |
| EVM Chain ID | `1794023903570`（`0x1a1b4285152`） |
| 节点本机 gRPC | `127.0.0.1:4159` |
| 手机 EVM JSON-RPC | `http://127.0.0.1:4160` |
| 手机 Cosmos REST | `http://127.0.0.1:1317`（节点原生 REST） |
| 手机 CometBFT RPC | `http://127.0.0.1:4157` |

电脑上的回环地址和手机自己的回环地址并不相同。当前手机通过以下三条 ADB reverse 将手机端口转发到电脑本机；未开放局域网监听：

```powershell
adb -s 11785d69 reverse --no-rebind tcp:4160 tcp:4160
adb -s 11785d69 reverse --no-rebind tcp:1317 tcp:1317
adb -s 11785d69 reverse --no-rebind tcp:4157 tcp:4157
```

如果连接已存在，`--no-rebind` 会拒绝覆盖；可先用 `adb -s 11785d69 reverse --list` 检查。USB 断开、ADB 重启或电脑重启后，连接可能失效，需要核对并重新建立。

## 构建与运行

在本机已存在的 `F:\workSpace2030\superfast\super-fast-cosmos` 仓库目录执行，以使用该链锁定的 Go 模块依赖；不会修改节点配置：

```powershell
$env:GOTOOLCHAIN = 'go1.25.12'
$env:CGO_ENABLED = '0'
go test -mod=readonly 'I:\workspace2026\superfast-wallet-ai\mobile\tools\readonly-cosmos-bridge\main.go' 'I:\workspace2026\superfast-wallet-ai\mobile\tools\readonly-cosmos-bridge\main_test.go'
go build -mod=readonly -trimpath -o 'I:\workspace2026\superfast-wallet-ai\mobile\.local\readonly-cosmos-bridge\readonly-cosmos-bridge.exe' 'I:\workspace2026\superfast-wallet-ai\mobile\tools\readonly-cosmos-bridge\main.go'
```

只有原生 REST 不可用且需要备用方案时，确认节点 gRPC、链 ID 和端口后，可在前台运行下面的命令；它不会启动节点。使用适配器还需要为手机单独配置 `19117` 的 USB 转发和 REST 地址：

```powershell
& 'I:\workspace2026\superfast-wallet-ai\mobile\.local\readonly-cosmos-bridge\readonly-cosmos-bridge.exe' -listen=127.0.0.1:19117 -grpc=127.0.0.1:4159 -chain=superfast-local-1794023903570
```

停止该命令或电脑休眠、重启后，手机将不能通过该临时接口查询 Cosmos 状态。原生 REST 应保持受控的监听范围，不要直接开放到公网。
