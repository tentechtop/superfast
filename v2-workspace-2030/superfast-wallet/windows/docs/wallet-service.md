# WalletService API · preview.3

生产模块 `src/WalletService.mjs`，打包后为 `dist/WalletService.mjs`。Electron 主进程与 Node 验收使用相同实现。默认实际 fetch；构造函数的 fetchFn/clock 仅由主进程或测试直接注入，渲染 IPC 不暴露它们。

```js
import { WalletService } from './src/WalletService.mjs';
const service = new WalletService({ dataDirectory: absoluteOwnedDirectory });
await service.initialize();
```

每实例只能 initialize 一次；重新打开用新实例。数据目录需绝对路径，文件名固定 `wallet.vault.json`；Electron 先验证宿主归属标记。只有加密文件落盘，助记词/私钥不作为返回状态的一部分。

| 方法 | 输入与结果 |
| --- | --- |
| getStatus() | 同步公开状态：hasWallet、locked、accounts、currentAccountId、network、idleTimeoutMs、approvalLifetimeMs、sessionVersion、pendingCreation |
| createWallet({password}) | 返回 creationId、mnemonic、challengeIndices（0 起始）、address、derivationPath；仅保留内存草稿，5 分钟过期 |
| confirmCreate({creationId,answers}) | answers 按 challengeIndices 的顺序填写三个单词；确认后独占写入并解锁 |
| cancelCreate() | 丢弃草稿并使授权失效 |
| importWallet({password,mnemonic}) 或 ({password,privateKey}) | 两种秘密必须且只能一种；成功返回公开状态；已有钱包拒绝覆盖 |
| unlock({password}) | 读取认证加密文件并解锁；错误密码不返回输入内容 |
| lock() / enforceIdleLock() | lock 同步锁定并使会话失效；enforceIdleLock 返回是否本次发生锁定 |
| changePassword({oldPassword,newPassword}) | 须已解锁并核验旧密码；加密文件原子替换，成功后锁定 |
| exportBackup({password}) | 须已解锁且再次核验密码；返回 kind、address、derivationPath 及 mnemonic 或 privateKey；仅用于可信主窗口瞬时展示 |
| selectAccount({accountId}) | 当前单账户 ID 为小写 EVM 地址；仍使已有审批失效，其他 ID 拒绝 |
| setNetwork({rpcUrl,expectedChainId}) | 明确核验 eth_chainId；ID 为正整数字符串（十进制或 0x 十六进制），数值上限 999999999999999，成功返回公开状态；失败清除当前网络 |
| prepareTransfer({recipient,amount}) | 只接受这两个字段；返回不可由渲染修改的服务端快照副本及 approvalId |
| confirmTransfer({approvalId}) | 只接受 ID；消费一次授权，重验后签名并广播，返回 txHash、chainId、sender、recipient、amount、status:'submitted' |
| cancelTransfer() | 使待确认审批和会话版本失效 |

账户列表只含 `{id,address}`。network 为 null 或 `{rpcUrl,expectedChainId}`；secret 不写状态、诊断或日志。密码至少 12 字符且最多 1024 UTF-8 字节；导入助记词使用固定 Ethereum `m/44'/60'/0'/0/0`，当前不提供 BIP39 passphrase 字段。

prepareTransfer 返回 `approvalId,epoch,accountId,sender,recipient,chainId,rpcUrl,value,amount,nonce,gasPrice,gasLimit,maxFee,maxFeeSfast,maxTotalSfast,expiresAt`。value/maxFee 为十进制最小单位字符串；gasLimit 为估算值向上增加 20%，最高 3000 万；amount/maxFeeSfast/maxTotalSfast 为 18 位精确格式字符串。快照有效 90 秒，绑定服务端会话，不接受客户端回传修改后的金额、fee 或链。

交易为 EIP-155 legacy type 0，data 固定 `0x`，仅原生 SFAST；收款低位地址 <= 0xffff 拒绝，准备和确认都要求 eth_getCode === '0x'，当前不支持合约或 EIP-7702 委托账户收款。RPC 白名单为 eth_chainId、eth_getCode、eth_getTransactionCount、eth_gasPrice、eth_estimateGas、eth_getBalance、eth_sendRawTransaction；请求具有超时、响应大小和严格数量解析。金额不允许负数、零、指数记法、超过 18 位小数或越界 uint256；nonce 不能超过 ethers number 精确范围。RPC 只能 http/https，按既有规则拒绝凭据、片段、不安全公网 HTTP、重定向等。

confirmTransfer 在入口消费审批；重验 chainId/nonce/余额及每个异步阶段的会话和时限，签名后广播前再验。并发确认只有一次能消费；锁定/换网络/账户切换/取消/新准备使晚到响应失效。广播请求一旦发出不能撤回；超时或返回哈希异常产生 `code:'BROADCAST_UNKNOWN'` 并携带本地 txHash，必须先核对该哈希，禁止盲目重发。返回 submitted 只证明 RPC 接收了匹配哈希，不是最终性证明。

所有私密操作仅通过专用 IPC，主进程核验 sender、mainFrame 和固定 URL；无任意签名、任意文件或注入 fetch 的渲染 API。单账户是当前明确边界，不能通过重复导入覆盖旧数据。尚未做 GUI/设备/安装或完整安全审计。
