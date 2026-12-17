# Chrome / Edge 扩展 Origin 精确准入

日期：2026-10-27。范围：`cmd/superfastd/cmd/rpc_policy.go` 与相应单元测试。SDK、EVM、经济规则、签名与 RPC 方法没有修改。

此前 `validOrigin` 仅接受 HTTP(S)，浏览器扩展即使在 `--json-rpc.cors` 中显式配置也会被拒绝。现在额外接受 `chrome-extension://` 后正好 32 位小写 a–p 字符，并保持逐字精确匹配。Chrome 与 Edge 的 Chromium 扩展使用同一 Origin 形式。

实际部署时从当前浏览器扩展管理页获取安装 ID，分别配置所需服务，例如构造要加入节点启动命令的参数数组：

```powershell
$extensionID = '<当前安装的32位小写扩展ID>'
$rpcCorsArguments = @('--json-rpc.cors', "chrome-extension://$extensionID")
$restCorsArguments = @('--api.cors', "chrome-extension://$extensionID")
```

上述是参数说明，不是启动节点脚本。没有默认钱包 ID；不使用 Rabby 官方 ID 冒充自有产品。不自动允许所有扩展，也不因为 RPC 监听 localhost 就放行扩展。私有模式原有的 HTTP(S) 回环页面规则保留。

拒绝长度不符、范围以外字符、大小写变体、端口、路径或尾部 `/`、空或非空 query/fragment、userinfo、百分号编码、空白、IP/localhost、通配符和其他扩展 scheme。允许来源的 POST/OPTIONS 返回同一个精确 Origin；拒绝来源不转交 RPC，也不返回允许跨域头。

## 验证

- 新增 `TestChromeExtensionOriginValidation`，覆盖明确合法 ID 与畸形配置。
- 新增 `TestChromeExtensionAdmissionRequiresExactOptIn`，交叉覆盖公开/私有模式、已配置/未配置、回环/普通 Host、批准 ID/其他 ID/非法 Origin 及 POST/OPTIONS。
- 完整 `tools/quality.ps1` 退出 0：格式、`go mod verify`、全量 `go test -mod=readonly ./...`、`go vet -mod=readonly ./...` 和 Windows amd64 / CGO=0 构建全部通过。Go 固定 1.25.12，命令包测试耗时 0.346 秒。
- 新构建 `bin/superfastd.exe` SHA-256：`D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`。此哈希是本次代码检查产物，不冒用 2026-10-26 的实际节点 smoke 结论。
- 本次不启动节点，不读取钱包或节点密钥，不执行扩展 GUI。单元准入通过不能替代浏览器钱包实际连接、签名、确认与取消验收。历史 smoke 报告仍属于各自原二进制，不修改其哈希或结果。
