# 离线公开空投名单工具

`cmd/airdrop-manifest` 读取公开的透明钱包地址和 lamports 额度，输出与固定 Solidity `SuperfastNativeAirdrop`、钱包 `airdropLeaf` 一致的 Merkle 根、逐人证明和扫码 JSON。它不联网、不签名、不启动节点，不检查资格、不批准用途预算，也不创建合约或发送资金。

工具当前固定执行首轮最多 **1,000,000 SFAST = 1,000,000,000,000,000 lamports** 的政策上限，不提供绕过此上限的选项。正式空投名单与 escrow 拨款尚未执行；仓库测试向量都是公开的合成地址和测试额度，不能当成已发布活动。

## 输入和命令

输入文件必须是一个完整 UTF-8 JSON 数组。每项仅允许 `owner` 和 `amountLamports`，字段名大小写固定，不能重复。额度可用十进制字符串或无小数、指数、符号的 JSON 整数，必须为正 uint64；输出全部使用精确十进制字符串。数组原始顺序确定 index，生成证明后不能排序、补项或合并名单而继续使用旧根。

```json
[
  {"owner":"<REAL_PUBLIC_T_ADDRESS>","amountLamports":"50000000000"},
  {"owner":"<ANOTHER_REAL_RAW_PUBLIC_KEY>","amountLamports":"50000000000"}
]
```

owner 支持钱包 `T + raw base58` 展示地址或 raw 32 字节公钥。只有 `T` 后正文能完整解码成 32 字节时才移除展示前缀；真实 raw 公钥碰巧以 T 开头仍完整保留。无效格式、零地址、协议保留地址、与 program/state 相同的地址均拒绝。raw 和 T 表示的同一 owner 会作为重复项拒绝，不自动合并。总额同时检查 uint64 溢出及首轮上限。输入最多 32MiB、100,000 项。

在工程根目录执行，替换所有占位符为目标活动已核实的公开值：

```powershell
go run ./cmd/airdrop-manifest -input public-owners.json -out campaign-manifest.json -chain-id '<NATIVE_CHAIN_ID>' -program '<NATIVE_PROGRAM>' -state '<REALM_STATE>' -expected-contract '0x<40_HEX_DIGITS>' -campaign '0x<64_HEX_DIGITS>' -expiry '<UNIX_SECONDS>'
```

`-chain-id` 必须为原生网络的完整字符串，不能传 EVM 十六进制 chainId 或给未知网络编造名称。工具通过 `vm.EVMChainID(nativeChainID,program,state)` 派生 EVM chainId；各 owner 通过 `vm.EVMCallerAddress` 映射。program/state 要使用实际初始化成功的 native 账户。campaign 是非零 bytes32，expected-contract 是非零 EVM 地址，expiry 是精确 uint64 秒。工具不读本机时间作为链时间，运营者应将 expiry 与已确认链时间核对。

`-out` 必须是新文件：使用 O_CREATE|O_EXCL，已有文件、同路径输入文件或已有符号链接都不会覆盖。校验失败不创建输出；IO 写入失败可能留下一份不完整的新文件，重试前应核实并另选新路径。

## 从准备到账上确认的顺序

1. 用钱包已有本地签名账户完成 `prepareAirdropInfrastructure`，经过真实交易最终确认，得到 **ready realm** 的 program、随机 state、Factory root 与 EVM chain_id；从实际网络配置获取相同原生 chain ID。读 `getEVMRealm` 核对状态、已确认链时间和 root。这个工具不能离线证明一个手填账户已经存在。
2. 从该 Factory 读取 deploymentCount。按 `CREATE(factory,deploymentCount()+1)` 计算 expectedContract。Factory 仅 owner 可创建子合约；同 owner 多设备仍可能并发，必须保留 expected 地址保护。
3. 根据既定资格规则准备真实用户公开名单，运行本工具生成 manifest。外层保存 native_chain_id、派生 chain_id、program/state/contract、campaign、expiry、merkle_root、budgetLamports/budgetWei、allocations 和 claimPayloads。核对预算、名单、根、时间与治理批准内容；生成文件本身不赋予领取资格。
4. 将同一 manifest 的 root、campaign、budgetWei、expiry 和固定 owner 交给钱包 `prepareAirdropCampaign`，以精确 budgetLamports 的真实原生 value 调用 **Factory.deployTemplateAt(kind,creationCode,expectedContract)**。若 nonce 已变更，整笔回滚；刷新真实 count 后重新生成根和证明，不能改用无 expected 保护的普通 deployTemplate。
5. 等待创建交易最终确认。通过 Factory.deploymentAt 的 creator、完整 initcode hash 及可信注册表 runtime 校验找到真实合约，再读 root、campaignId、budget、expiry 核对 manifest。只有确认实际合约正确后才公开领取材料；模拟预测地址不能代替真实确认。
6. 每个 `claimPayloads[i]` 都是可单独 JSON.stringify 后转为二维码/分享文本的**公开扫码载荷**。仅含 type/version/program/state/contract/index/owner/amountLamports/proof，符合钱包严格白名单；不要把外层 metadata、RPC、私钥、助记词或预签交易塞入二维码。工具不上传、发送或生成公开活动链接。
7. 用户扫码使用自己已解锁的钱包和当前节点。钱包从链上核对代码、根、campaign、expiry、本人额度、bitmap 与预算，模拟实际费用，用户确认后签署领取和本人 native withdraw。没有免费手续费代付，原生费用需要另行准备。

空投资金应先依据 TreasuryBudget 多签治理释放到合规的原生资金钱包，再正常注入 EVM backing；本工具没有用途 escrow 提款或原生 mint 接口。活动合约收取的是已有 SFAST，领取和解锁不增加总供应。

## 编码规则

1 lamport = 10^9 EVM wei。每条 index 是输入数组从零开始的位置，recipient 是 owner 的原生映射 EVM 地址；叶子严格为：

```text
keccak256(keccak256(abi.encode(
  keccak256("superfast.native.airdrop.leaf.v1"),
  derivedEVMChainId, expectedContract, campaign,
  index, mappedRecipient, amountLamports * 1000000000, expiry
)))
```

叶子保持输入顺序；相邻两节点按 bytes32 字节升序拼接后 Keccak256；某层末尾为奇数单节点时原样提升到下一层，不复制自身。证明不带左右方向，由每层排序决定。单叶根等于该叶子，proof 是空数组。链、程序、state、目标合约、campaign、索引、owner、数量或 expiry 改变都会影响绑定，不能把别处名单复制进新活动继续使用。

## 可重复的离线验证

```powershell
go test ./contracts/airdrop ./cmd/airdrop-manifest -count=1
go vet ./contracts/airdrop ./cmd/airdrop-manifest
```

Go 回归使用固定的真实钱包函数向量，同时在实际固定 EVM 内部署空投并验证单叶、三叶（包含奇数提升）所有 proof 的领取、篡改拒绝、重复拒绝和原生 withdraw，总原生余额守恒。Go 测试不依赖 Node、钱包安装或网络。

钱包源码和本地 Node 依赖可用时，以下开发辅助命令重新调用**真实**钱包 `airdropLeaf` / `verifyAirdropProof` / 扫码解析器生成合成向量，或核验任意 Go 输出。它们不签名、不联系节点：

```powershell
node tools/export_wallet_airdrop_vectors.mjs
node tools/export_wallet_airdrop_vectors.mjs campaign-manifest.json
```

第一条会更新 `testdata/wallet-merkle-vectors.json`；第二条只读取并核验公开 manifest。更新模板/钱包编码后应重新交叉验证，不能只重写期望根掩盖差异。
