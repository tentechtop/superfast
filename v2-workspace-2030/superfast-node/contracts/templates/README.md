# 固定 Solidity 模板

`SuperfastTemplates.sol` 是当前模板源码。`manifest.json` 是 Go RPC、钱包与开发者工具共同使用的注册表，包含完整 ABI、构造参数、creation bytecode、SHA-256、runtime bytecode 和编译器给出的 immutable 字节范围。`artifacts.json` 保留编译器输出。固定编译器为 solc 0.8.37，Cancun，optimizer runs=200，viaIR=true；重建使用 `node contracts/templates/build.mjs`。离线 Go 测试直接运行已固定字节码，不下载编译器。

旧 OVM 模板不再可部署或执行。新模板的账户、ABI、单位和授权方式有明确变化，旧状态不会自动成为 Solidity 状态。原生币的共识发行政策与这里的应用代币 cap 相互独立。

## 原生账户与 Factory

一个原生 EVM 程序账户保存带部署者公钥、校验和的 EVM1 creation bytecode；另一个随机创建、由程序拥有的状态账户保存 realm。部署 Factory 后，业务模板作为 realm 内子合约创建，使用 `(program,state,contract_address)` 唯一定位。市场与资产必须位于同一 realm，不能跨域 CALL。

原生签名公钥 `K` 对应 EVM 地址为 `last20(keccak256(UTF8("superfast.evm.caller.v1") || K))`。Factory 的 immutable owner 是其初始原生部署者映射地址，仅 owner 可创建子合约；其他用户可以正常调用资产、市场与领取合约。直接 native CREATE 也要求原生程序指定的部署者。

建议客户端明确展示分阶段进度：创建并冻结 EVM1 程序与分配状态账户 → 初始化 Factory → Factory 创建业务合约 → 必需的初始 mint。NFT/RWA 构造函数不初铸；不能把创建账户成功显示成发行成功。钱包签名仍是本链 Ed25519 native shortvec wire，不是 Ethereum 交易。

Factory 接口：

```solidity
owner() returns (address)
deploymentCount() returns (uint256)
deploymentAt(uint256) returns (Deployment) // deployed, creator, kind, codeHash
deployTemplate(bytes32 kind, bytes creationCode) payable returns (address)
deployTemplateAt(bytes32 kind, bytes creationCode, address expected) payable returns (address)
```

`kind` 是注册表 id 的 UTF-8 字节右补零至 bytes32。`codeHash` 为完整 creation code（包含 ABI 构造参数）的 Keccak256，`creator` 是调用者。初始 native CREATE 的 returnData 是 20 字节；Factory 的创建结果是 ABI 编码的 32 字节地址。交易最终确认后应重新读取 deploymentAt，按 creator、完整 initcode hash 与真实 runtime code 识别合约。kind 本身不证明代码身份。

runtime 校验必须先比较长度，然后仅屏蔽本地可信注册表记录的 immutableReferences 范围，其他字节逐一相同。未知合约不能自行声明需要屏蔽的范围。RPC `getEVMCode` 返回实际代码；`callEVM` 只做零 value 静态读取，`getEVMRealm` 给出真实 state、域 chainId、root 和已确认 timestamp。

## 构造参数与业务入口

表内 `owner/beneficiary/authority` 都是 20 字节 EVM 地址；整数为原始单位。完整方法、返回类型和事件以注册表 ABI 为准。

| id | 构造参数（按顺序） | 最小业务流程 |
| --- | --- | --- |
| factory | 无 | 创建同域子合约、枚举已创建合约 |
| token | name, symbol, uint8 decimals, uint256 cap, uint256 initial, owner | transfer / approve / transferFrom；owner mint；持有人 burn |
| nft | name, symbol, uint256 cap, owner | owner mint(to,id,uri)；approve / transferFrom / safeTransferFrom / burn；id 永不复用，cap 约束累计铸造数量 |
| fundraiser | name, beneficiary, uint256 goalWei, uint64 deadlineUnixSeconds, bool donation, owner | contribute 附 native value；捐赠立即转给受益人；众筹截止后成功 withdraw，失败/取消 refund |
| stablecoin | name, symbol, uint8 decimals, uint256 cap, owner | setDeclaredReserve → issue(to,amount,referenceId)；requestRedemption → owner settleRedemption(id,approved) 或本人 cancelRedemption |
| rwa_share | name, symbol, uint256 cap, bytes32 documentHash, owner | setAccount(account,approved,frozen,identityHash) → mint / transfer / burn；owner forceTransfer |
| rwa_nft | name, symbol, uint256 cap, bytes32 documentHash, owner | setAccount → mint(to,id,uri) / transferFrom / burn；owner forceTransfer |
| reward | name, symbol, uint8 decimals, uint256 cap, uint256 signinAmount, uint256 videoAmount, authority, owner | authority/owner grant(recipient,UTCday,action,expires) → 本人 claim(day,action)；action=1签到/2视频 |
| market | owner | 同域 token.approve → createOrder(token,amount,totalWei) → 买方 buy(id) 附足额 native value；整单成交或 cancel |
| native_airdrop | bytes32 root, bytes32 campaignId, uint256 budgetWei, uint64 expiryUnixSeconds, owner | 必须附精确 budget；本人 claim(index,recipient,amountWei,proof)；到期 owner recoverExpired |
| native_vesting | beneficiary, uint64 startUnixSeconds, uint64 cliffSeconds, uint64 durationSeconds | 附实际 allocation；任何人 release，资金只给固定 beneficiary |

NFT/RWANFT 名称最多 31 个 UTF-8 字节；其他名称上限与 symbol 上限见注册表 constraints。NFT URI 最多 512 字节。RWA 文档摘要必须非零；登记为 approved 的身份摘要也必须非零。owner 初始获准；钱包显式登记身份摘要后再初铸。原有 RWA 投票、分红等治理 ABI 尚未迁移，不能当作当前模板功能。stablecoin 的 declaredReserve 只是发行人链上声明，不证明真实法币储备，也不执行线下付款。奖励使用链上 grant，不兼容旧离线 Ed25519 voucher。

普通 Token cap 限制当前供应，burn 后 owner 可重新 mint 到 cap；Reward 的 rewarded 还限制累计奖励，burn 不重开额度。owner 可以暂停模板的正常资产流转/领取；RWA forceTransfer 与稳定币待处理赎回的退款是明确的管理/解锁例外。市场整笔检查支付与资产交付，外部付款失败将全部回滚。

## 原生空投与锁仓

这些合约只能支出注入 realm 的真实原生币。1 lamport = 10^9 EVM wei，1 SFAST = 10^18 wei；调用 value-lamports 从签名人的原生账户转入 backing。它们没有原生 mint 权限，预发行分配和解锁不增加总供应。领取后 wei 位于本人映射地址，native withdraw 只能提取本人余额，且 lamport 取款须为整数单位。

空投叶子固定为下面双哈希，所有 abi.encode 字段均为 32 字节标准 ABI word；expiry 与合约固定值相同：

```text
keccak256(keccak256(abi.encode(
  keccak256("superfast.native.airdrop.leaf.v1"),
  block.chainid, contractAddress, campaignId, index, recipient, amountWei, expiry
)))
```

每层内部节点是两个 bytes32 按字节升序拼接后的 Keccak256。索引使用 claimed bitmap；领取人必须本人签名。额度、接收者、链、合约、活动和截止时间任何变化都会使证明失效。预算固定，累计领取不能超过预算；到期前含 expiry 秒可领取，到期后才能回收。

叶子包含合约地址，客户端先按 `CREATE(factory,deploymentCount()+1)` 计算 expected，生成根后必须调用 `deployTemplateAt`，不要用普通 deployTemplate 部署空投。同一 owner 多设备并发导致 nonce 改变时，expected 不匹配会回滚 CREATE、value 与注册记录；刷新 count 后重新生成根和签名。Factory 没有其他 CREATE 路径。使用 CREATE2 时 initcode 内的 root 又包含合约地址会产生循环依赖，因此这里使用受保护的 CREATE。

Vesting 在 start+cliff 前为零，之后 `allocation * elapsed / duration` 向下取整，期满等于 allocation，released 防止重复释放。12 个月等待后 36 个月线性释放，应填写 cliff=12个月、duration=36个月，总期限48个月。月份到秒的政策定义应由活动发布方事先固定；合约仅使用链上时间秒。

## 已运行的离线验证

`go test ./contracts/templates ./vm ./runtime ./cmd/evm-template` 运行固定产物、真实 geth EVM 和 native 交易验证，不启动节点。回归覆盖各模板实际部署/调用、cap、NFT唯一性、授权/暂停、赎回重复结算、身份冻结、奖励重放与累计上限、众筹退款、市场整单原子交付及收款失败回滚、回调重入、空投跨链/跨合约/金额与收款人篡改/重复/过期/位图跨字边界、固定预算与锁仓时点。

`runtime/evm_wallet_wire_test.go` 原样执行钱包导出的公开合成 Ed25519 wire：bootstrap、Factory 初始化、RWANFT部署、身份登记与初铸。128KiB realm 夹具的 RWANFT 实际消耗 1,380,039 CU，低于 1,400,000 上限；预算余量有限。较大 realm 与参数会增加成本，客户端必须预执行，空间或 gas 不足会整笔回滚。本结果不证明任意业务负载、任意域大小或公网延迟。
