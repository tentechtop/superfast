# 钱包功能隔离测试链

此工具只准备一个新的本地测试链创世文件，**不会启动节点**、不会修改现有链、不会导入或读取手机钱包密钥。它使用一次性验证者和 SDK `test` 密钥库，只适合无真实价值的测试资产。不要把测试密钥或已经公开助记词的手机钱包用于真实资产。

该链用于 SFAST 余额、普通转账及 staking 模块的功能测试；它不启用当前固定经济政策，**不包含创始者预算和经济治理**。不能将它当成当前链、正式网络或治理验收结果。手机预览包当前仍关闭交易签名与广播，只能先进行只读连接验证。

## 已准备的创世配置

本次根据用户提供的公开收款地址准备，并在用户明确同意后启动：

| 项目 | 值 |
| --- | --- |
| Cosmos Chain ID | `superfast-local-179407573186410` |
| EVM Chain ID | `179407573186410` |
| 接收测试币的公开账户 | `superfast173vsvvkh3dhncltqh70rlrvylq04awtg2n82tk` |
| 创世分配 | `100000000 SFAST`（`100000000000000000000000000 asfast`） |
| 节点目录 | `mobile/.local/isolated-testnets/superfast-local-179407573186410/node1` |
| 创世文件 SHA-256 | `2ec3e564ea87cd8c0075b5f4efa18eed996fed66ae9f61df338251a9d9859ea9` |

配置已通过 `genesis validate-genesis`。启动后，本机 Cosmos bank 和 EVM 查询均返回上述账户的 1 亿 SFAST，手机经 USB 查询也返回相同链 ID 与余额；手机切换至对应的 `Account 2` 后，首页显示 `100000000 SFAST` 和“节点身份一致”，截图为 `mobile/evidence/android-home-isolated-test-100m.png`。该节点由本会话启动，进程 ID 及输出记录在新节点目录的上一级；PID 可能复用，操作前须再次核对进程身份。上述结果是只读余额验证，没有手机签名或转账。

## 用户明确决定启动时

当前测试节点已经运行，不要重复启动。以下命令是在用户决定重新启动时用于运行本次测试节点的前台命令，不会打开公网监听。启动前仍须检查端口没有被其他服务占用，确认手机与电脑的 USB 授权及其已有转发；前台运行时可按 Ctrl+C 停止。未获明确指示不得自动启动。

```powershell
& 'F:\workSpace2030\superfast\super-fast-cosmos\bin\superfastd.exe' start `
  --home 'I:\workspace2026\superfast-wallet-ai\mobile\.local\isolated-testnets\superfast-local-179407573186410\node1' `
  --api.enable=true --api.address=tcp://127.0.0.1:13117 `
  --grpc.address=127.0.0.1:14159 --json-rpc.address=127.0.0.1:14160 `
  --rpc.laddr=tcp://127.0.0.1:14157 --p2p.laddr=tcp://127.0.0.1:14158
```

手机接入需要仅对测试设备建立独立转发，不覆盖已有映射：

```powershell
adb -s 11785d69 reverse --no-rebind tcp:13117 tcp:13117
adb -s 11785d69 reverse --no-rebind tcp:14160 tcp:14160
adb -s 11785d69 reverse --no-rebind tcp:14157 tcp:14157
```

钱包网络参数是 EVM `http://127.0.0.1:14160`、Cosmos REST `http://127.0.0.1:13117`、CometBFT `http://127.0.0.1:14157`，代币 `SFAST`，浏览器地址留空。必须分别核对三接口的链身份、genesis 摘要和手机实际显示，才能报告只读连接与余额；本配置不证明节点诚实或交易已最终确认。

## 重新准备

使用 `tools/prepare-isolated-testnet.ps1 -Recipient <公开的superfast地址> -RecipientSfast 100000000` 在新目录生成新的随机链 ID、一次性验证者与创世分配。金额以整数字符串计算；该脚本验证地址校验和与创世文件，不覆盖旧目录，不启动节点。生成结果只适用于新的测试链，不能替换现有网络数据。
