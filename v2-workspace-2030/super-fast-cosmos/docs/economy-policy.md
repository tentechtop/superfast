# superfast Cosmos：18 位固定经济规则

适用 `0.3.0-dev` 的 `--fixed-economy` 新网络。既有 policy_version=0 网络沿用 100 亿初始供应、八用途预算、受限发行与原创世授权；preview.16 的新创世可明确选择 policy_version=1、初始发行量和八类预算。本实现使用 Cosmos SDK 状态与签名，不接管相邻旧链。`1 SFAST = 10^18 asfast`；所有金额为精确整数。新创世的默认收款账户只是治理拨付预填项，不能绕过治理；团队/创始人仍须受益人绑定和时间锁。

## 创世分配

| 用途 ID | 比例 | 预算 SFAST | 支出条件 |
| --- | ---: | ---: | --- |
| community | 29.99% | 2,999,000,000 | M-of-N |
| airdrop | 0.01% | 1,000,000 | M-of-N，尚未安排正式空投 |
| ecosystem | 20% | 2,000,000,000 | M-of-N |
| network | 20% | 2,000,000,000 | 创世验证者引导；其余 M-of-N |
| team | 8% | 800,000,000 | 指定受益人及时间锁 |
| founder | 2% | 200,000,000 | 指定受益人及时间锁 |
| operations | 15% | 1,500,000,000 | 原创世启动 gas；其余 M-of-N |
| liquidity | 5% | 500,000,000 | M-of-N |

八个真实 bank 模块账户名为 `superfast_treasury_<用途 ID>`，初始余额是 allocation 减 spent。总额严格等于 10,000,000,000 SFAST。Cosmos 没有旧链的账户租金，因此不额外创建 rent reserve。原创世账户的 10 SFAST 启动费用从 operations 扣除；每个引导验证者的质押及 0.01 SFAST gas 从 network 扣除，不在总额之外追加。

policy_version=1 的初始发行量可以改变，但必须是正的精确整数且八类 allocation 合计相等。`genesis_grants` 逐笔写明来源预算、收款账户和金额，只允许社区、空投、生态、网络、运营、流动性预算；每笔分配同时增加对应 fund 的 spent、减少 treasury escrow，并与 bank/auth genesis 余额逐项守恒。团队和创始人初始 grant 会被拒绝。已有 policy_version=0 状态不接受这些字段，避免把配置变更伪装成现网升级。

固定 raw Ed25519 公钥仍为 `9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP`。按 Cosmos Ed25519 公钥地址算法映射为 `superfast1nh0an4aqquj3cs8hrfjnj8y7hk6pu5j4r8vl32`；此地址与 Ethereum 钱包派生不同。这里只使用公开公钥，没有读取或生成替代私钥。

`init --fixed-economy` 写入初始状态。`genesis fund-validator <账户> <asfast 整数>` 从 network 分配指定质押和 gas，并记录引导明细。每个明细必须有其账户签署的等额 `MsgCreateValidator` gentx，才能启动网络；禁止重复账户、任意多发及遗漏注册。创建工具要求至少 1 SFAST 以获得正整数共识权重，这不是额外制定的正式准入金额。

无 local/testnet 前缀的 `superfast-<ID>` 强制固定经济政策。local/testnet 可选择启用固定政策，或使用无新增发行的纯功能测试分配。新创世的发行时钟必须等于共识 genesis_time，初始高度为 1；导出状态必须保持 last_height + 1，不能归零重开额度。

## 新增发行与奖励

第一年 490 bps（4.9%）；每个自创世起算的 365 天年度乘 85% 向下取整，最低 150 bps（1.5%）。年度内用固定年度基数，不对当年新增复利。按已认证的 Cosmos 区块时间毫秒计算累计额度，每块结算；这是旧 HotStuff-2 纪元结算在 Cosmos 中的实现映射，不声称两个协议逐字节一致。

保持独立滚动 365 天上限，保守保留 366 个日桶。当前供应 C、窗口历史新增 M、本次新增 m 满足：

```text
10000 * m <= 490 * C - 10490 * M
```

下取整余量、没有合格签名者、滚动上限限制掉的额度全部作废。停机跨年不补发过去整年的额度；加快出块或先销毁不能绕过上限。发行时钟、年度基数、已释放额度、日桶与连续高度进入 Cosmos KV 状态并参与 app hash。

新增池只分给上一块已认证 commit 中的有效 bonded、未 jailed 签名者，按共识权重分配，再通过 SDK distribution 计算验证者佣金及自质押/委托份额。委托奖励没有第二份新增预算。该预算不是固定用户 APR。

普通交易费用走 SDK distribution；Cosmos EVM 按所用模块处理以太坊费用。本版不把旧链的手续费销毁实现或租金协议冒充为已完整迁移的 Cosmos 规则。罚没减少质押与供应，发行上限按当时实际供应计算。

## 治理与时间锁

治理初始 members 为空、threshold=0。只有原创世 Ed25519 账户签名可一次性 `configure-governance`；不读取其秘密、不替它签名。M 至少 2、至多 min(N,11)，N 至多 16；拒绝重复、零地址和模块/合约账户。

消息类型 `/superfast.economy.v1.MsgExecute` 定义于 `proto/superfast/economy/v1/tx.proto`。每个 signers 条目都是 SDK 交易签名者，必须在**同一交易**中通过验签；不能用前端批准状态或一个签名冒充 M-of-N。

| action | 要求 |
| --- | --- |
| configure-governance | 原创世账户一次性签名，设置 governors/threshold |
| release-budget | 足够治理成员签名，fund、recipient、正整数 amount、正确 nonce；拒绝 team/founder |
| assign-beneficiary | 足够治理成员签名；team/founder 各只能设置一次受益人 |
| claim-vested | 受益人本人签名并收款；符合时间锁、额度及 nonce |
| activate-governance | 已初始化旧治理由原成员按原门槛签名，显式启用高度提案规则 |
| propose | 现任成员提交固定类型意图，冻结完整参数、成员版本、名单和期限 |
| vote | 现任成员在投票窗口内同意/反对/弃权，一地址一票且不可修改 |
| cancel-proposal | 发起人只能撤回尚无任何票的投票中提案 |
| execute-proposal | 已通过且达到等待高度，同一交易再次取得当前 M-of-N 签名，验证版本、业务状态及余额后执行 |

每个用途有独立递增 nonce。团队与创始人前 365 天不能领取，之后 1095 天线性释放；起算时间固定为创世，不因较晚设置受益人而重置。目标限普通账户；无任意原生增发、任意执行或协议升级消息。

新版 `configure-governance` 可在一次性原创世授权中配置高度治理；已有网络须协调全部验证者升级，再由原成员显式 `activate-governance`。激活后，直接 `release-budget` 和 `assign-beneficiary` 不再允许绕过提案执行；`claim-vested` 仍由既定受益人按原规则领取。兼容空治理扩展字段不等于旧核心能处理新交易，不能混用核心后立即启用。

默认投票 N=120000 块、等待 M=18000 块，可配置为 1–10000000 整数。发布 H 不算投票块，H+1 至 H+N 内有效；同意达到门槛提前通过，剩余未投全部同意也无法通过时提前拒绝，截止后未达门槛为拒绝。通过 P 后最早 P+M 执行，电脑时间和界面估算不参与判定。成员一地址一票，普通钱包只查询。

固定提案意图为意见征集、非锁仓预算拨付、一次性受益人绑定、成员名单/门槛变更、期限变更。成员变更递增版本，使旧版未执行提案失效；期限变更只影响新提案。审批不冻结资金，执行重新校验预算与 nonce；意见征集没有资金副作用。提案与事件以独立 KV 键分页查询，导出 genesis 保留历史与游标状态。

`tx economy execute message.json --generate-only` 可以生成待签名交易。单签初始化/领取可使用对应账户正常签署。M-of-N 是多个账户的 DIRECT 交易：必须先固定所有 signer_infos、公钥、sequence 和费用，再由各账户签署各自 account_number 的 SignDoc。不能直接用 SDK 面向单一 LegacyAmino 多签账户的 `tx multisign` 替代。相邻管理端 preview.11 已接入治理页面、固定交易与跨电脑公开签名包；真实原创世签名工具及生产多方治理尚未验收。

查询：

```powershell
.\bin\superfastd.exe query economy state --home $nodeHome --node tcp://127.0.0.1:26657 --output json
# 启用 REST 后：GET http://127.0.0.1:1317/superfast/economy/v1/state
```

测试分层：纯函数覆盖年度/滚动上限与锁仓边界；真实 SDK 内存 bank/ante 验证两个临时治理成员的有效签名、缺签与伪造签名拒绝；治理初始化成功路径为 keeper 测试。Windows 节点验证初始总额、实际发行/奖励领取、普通账户冒充原创世被拒绝及导出持久化。没有使用原创世私钥完成正式治理初始化。
