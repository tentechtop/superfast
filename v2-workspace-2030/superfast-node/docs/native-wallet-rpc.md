# 原生钱包只读接口

2026-10-25，对应管理端 preview.14。新增 `getNativeWalletState([rawAddress])` 和 `estimateNativeTransfer([fromRaw,toRaw,amountLamportsString])`；默认、本链公开及网关转发路由均接入。只接受精确参数个数、非零 32 字节 raw Base58 公钥和规范正整数金额字符串，拒绝自转账、浮点/指数/溢出。没有新增签名、私钥、任意程序或未签名交易模拟接口。

余额返回 exists、balance_lamports、rent_reserve_lamports、spendable_lamports、transferable。金额全部是十进制字符串，非普通 System 钱包不可转账。可花值保守保留默认租金，尚未扣除本次手续费；不提供清空账户最大转账的特殊入口。不存在的账户明确 exists=false，网络/存储错误仍返回错误。

估算固定一签名、一条 System 转账指令，调用现有 EstimateTransactionComputeBudgetWithProgramResolver / DefaultFeeCalculator.Calculate；在临时的两个普通账户副本上复用 DebitLamports 和 runtime.TransferLamports，检查费用、租金、余额和接收溢出，不提交状态、不进入交易池。计算预算使用非零结构占位哈希，不能用作签名或广播；实际近期哈希由客户端另行获取，完整有效签名模拟及正常准入继续执行。

返回 fee_lamports、recipient_minimum_lamports、source、allowed 及不可执行原因。报价不是预留余额；客户端必须绑定链身份与账户、设置过期并在签名前重新查询，在广播前执行 simulateTransaction。既有区块哈希队列可能先于 UI 时间过期，必须重新报价。

两次账户读取间可能有已确认新区块，估算不承诺账户的原子快照或未来成功。完整签名模拟和提交准入才执行当前核心状态检查；没有降低租金、权限、费用或 quorum。发行、账户派生、链身份和协议 wire 均保持原样。

`tools/walletvectors` 仅生成固定合成测试向量的公开公钥、消息、签名和 wire；不接收或输出用户秘密。输出被相邻管理端的跨语言编码回归使用。专项 Go 覆盖新账户租金、费用不足、1 lamport、2^53 以上、uint64 溢出、非钱包账户和只读性；真实节点测试对比完整签名模拟费用。完整门禁、真实链和钱包范围见 verification.md 及 [管理端指南](../../superfast-admin/docs/native-wallet-guide.md)。
