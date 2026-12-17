# Rabby keyring 离线验收

脚本 `tools/keyring-smoke.cjs` 直接调用本项目锁定并安装的
`@rabby-wallet/eth-simple-keyring`，不是使用 `ethers.Wallet` 替代签名。
交易构造与解码使用 `@ethereumjs/tx`，保险库使用
`@metamask/browser-passworder`。这些也是扩展的实际依赖。

在 extension 目录执行：

```powershell
node tools/keyring-smoke.cjs
```

不传参数时每次随机分配仅供离线测试的 chain ID，不会把该 ID 保存为钱包网络。
也可以检查某个正整数 ID（最多 15 位）：

```powershell
node tools/keyring-smoke.cjs --chain-id 999999999999999
```

这只是测试参数示例，不是 superfast 主网配置。脚本不连接节点、不监听端口、不广播交易。

脚本实际验证：

- Rabby SimpleKeyring 随机生成两个新账户。
- 使用随机密码和库默认 PBKDF2 / AES-GCM 参数加密 keyring 序列化数据；重复加密生成不同密文。
- 通过 `decryptWithDetail` 恢复，再向新的 SimpleKeyring 实例导入，确认公开账户地址一致。
- 错误密码和篡改密文均被拒绝。
- 恢复的 Rabby keyring 签署 EIP-155 legacy 和 EIP-1559 type-2 交易。
- 从签名序列化结果恢复发送者，并核对类型、chain ID、收款地址、nonce 和精确整数 value。
- legacy 的 `v` 包含 EIP-155 链 ID；type-2 显式携带相同链 ID；使用错误链上下文解码失败。
- 未导入的账户不能签名。

金额分别包含 `1000000000000000001 asfast`（1.000000000000000001 SFAST）
和 `1 asfast`。全程以 bigint 处理，不经过浮点数。

所有身份、密码和保险库只在本次进程内存中生成，不读取用户配置、钱包、账户或密钥，
不写测试密钥文件。输出仅包含通过状态、测试 chain ID、检查名称和数量。
即使失败也不打印依赖异常对象、私钥、密码、密文或原始签名交易。
结束时尽可能清零 keyring 内的私钥字节；JavaScript 不保证可清零所有临时字符串及库内部副本。

## 验收边界

这证明安装的 Rabby 私钥 keyring 与密码保险库原语能完成离线加解密和两类交易签名。
它没有运行扩展页面、后台 KeyringService、解锁/锁定流程、审批队列、浏览器存储、
助记词恢复、DApp 连接或硬件钱包，也没有验证链上广播、余额变化或交易回执。
上述项目必须在隔离钱包和测试网络中另行验收，不能用本脚本通过代替。

## 实际运行记录

2026-10-27，Windows PowerShell 7.6 / Node.js 24.16.0：

| 命令                                                      | 实际结果                                      |
| --------------------------------------------------------- | --------------------------------------------- |
| `node tools/keyring-smoke.cjs`                            | 12 项通过；本次随机测试 ID 为 `9000000538516` |
| `node tools/keyring-smoke.cjs --chain-id 999999999999999` | 12 项通过，覆盖允许的 15 位 ID 上界           |

本次实际依赖版本：SimpleKeyring `5.1.2`、EthereumJS TX `5.4.0`、
browser-passworder `6.0.0`。上述离线命令没有启动节点、进行真实浏览器操作或生成持久化私密测试身份。

## Windows 节点集成脚本

`tools/keyring-chain-smoke.cjs` 使用同一真实 Rabby SimpleKeyring 签名，配合本工作区
`super-fast-cosmos/bin/superfastd.exe` 进行隔离节点验收。必须先构建支持精确
`chrome-extension://` CORS 白名单的新版本节点，然后从 extension 目录执行：

```powershell
node tools/keyring-chain-smoke.cjs
```

脚本只在 `superfast-node/tmp/superfast-stage-cosmos-wallet-keyring-*` 新建目录，
为节点生成本次时间 chain ID、五个独立回环端口与临时验证者。Rabby 钱包账户随机生成，
使用内存保险库恢复后签名，测试资金只写入新开发链的 genesis。

流程包含 legacy 的 `1 asfast` 转账、type-2 的 `1000000000000000001 asfast` 转账，
核对链上回执、发送者、nonce、手续费和两侧精确余额，以及 Cosmos bank / EVM 余额一致、
重放与错误 chain ID 拒绝、停机重启后余额及回执保留。还会直接调用 Windows 工程实际使用的
`windows/src/rpc.mjs` 只读模块，核对该模块取得相同余额，并拒绝不匹配的预期 chain ID。

Ethereum RPC 与 Cosmos REST 均以测试专用扩展 Origin 验证允许/拒绝策略。
这是通过 HTTP 请求执行的协议测试，不是实际 Chrome、Edge 或 Electron 页面测试。

每次节点使用 `--managed` 和私有 stdin，通过 `shutdown` 优雅停机，再检查全部端口释放。
如果超时，脚本只终止本次创建的子进程并将验收标为失败，不把强制终止算作成功停机。
停止后删除本次节点的临时 test keyring、共识私钥和 P2P 私钥文件；因此该 fixture 不用于后续续跑。
只将公开交易、余额、二进制哈希、链 ID 与清理结果写入该目录的 `verification.json`，
不保存 Rabby 私钥、保险库密文、原始签名交易或节点原始输出。

2026-10-27 已在 Windows / Node.js 24.16.0 执行此命令，结果 **PASS**。
节点 EXE SHA256：
`D9AEE927E98FF4039950F1E6D4869571FC0F41A65C5B992B891610F969E5398B`。

公开证据位于
`superfast-node/tmp/superfast-stage-cosmos-wallet-keyring-1793112486941-62cf6b59/verification.json`，
测试链为 `superfast-local-1793112486941`。该节点已停止，测试身份已清理，不能用于钱包连接。

| 交易                   | 实际链上结果                                                                |
| ---------------------- | --------------------------------------------------------------------------- |
| Rabby legacy / nonce 0 | 高度 4，成功转入 `1 asfast`，费用 `42000000000000 asfast`                   |
| Rabby type-2 / nonce 1 | 高度 5，成功转入 `1000000000000000001 asfast`，费用 `42000000000000 asfast` |
| 最终收款余额           | `1000000000000000002 asfast`，即 `1.000000000000000002 SFAST`               |

交易哈希：

- legacy：`0x7a09e932f9a31fee2e46cebdd16128f5a862c3e5ae4f69b83d8a6819b075bae5`
- type-2：`0xe619c54ffc3c511a8b1c534007cd834ea8a57f70a577fc661e7622e7e1d892f3`

已核对发送余额按 value 与回执实际费用精确扣减，Cosmos bank / EVM 余额一致；
重放与错误链交易被拒绝；重启后余额、nonce 与两笔成功回执保留。
Windows `inspectNetwork` 实测返回 `1.000000000000000002 SFAST` 并拒绝错误预期链 ID。
Ethereum RPC / Cosmos REST 的测试扩展 Origin 允许、未知扩展 Origin 拒绝均通过；
节点仍不提供签名、解锁或托管账户。

两次节点启动均通过私有 stdin 优雅停止，退出码均为 0，没有强制终止；五个回环端口全部释放。
测试节点 keyring、共识私钥及 P2P 私钥文件已删除。没有读取真实用户身份，没有对外部署。
这次增加了真实节点交易验收，仍不等于浏览器扩展或 Windows 桌面 GUI 验收。
