# superfast-node 开发约束

2026-10-25 新授权：Linux 核心及完整邻近桌面端、所提供手机 Termux 的新隔离目录测试、归属钱包签名的固定奖励领取（指令 11）。领取只花实际未绑定余额，保留所有本人/委托质押桶与租金，不凭累计计数重发；不开放通用签名，不改经济参数。参见 docs/validator-reward-withdrawal.md、docs/delivery-preview13-20261025.json 和邻近管理端 docs/linux-and-build-guide.md。只管理本轮手机进程和 USB 通道，禁止恢复历史手机节点或 FRP。

继承上级 AGENTS.md。本项目是独立重构工程，源项目为 ../solana_golang，禁止修改源链配置、账本、钱包账户或用户密钥。

- 对外名称 superfast 链，原生币 SFAST，1 SFAST = 10^9 lamports。
- 2026-10-17 用户明确不兼容旧协议：独立节点 QUIC 仅使用 `superfast-p2p/1`，不得恢复历史 ALPN 回退。
- 新运行入口仅允许 HotStuff-2 与 EVM1 / Solidity；历史解码和离线验证代码不构成旧执行入口。
- 2026-10-17 用户决定删除链上隐私交易：不提供隐私池、隐私 Gas、隐私 RPC 或内置零知识证明参数；交易必须使用签名账户支付公开 SFAST 手续费。
- 固定创世 raw 公钥 9kwu18BR43jxaL5GUH7ZwWXXYAoGEAXTv82KJFupEMyP，不生成替代创世钱包，不读取其秘密。
- 桌面新创世流程逐个创建本机普通节点、导入公开连接信息加入；同一个钱包可以为四个节点分别签署初始自质押，节点/验证者/共识/BLS 身份仍须独立。预创世节点不打开账本；四份登记的双重签名、固定经济政策和委员会通过验证后冻结创世清单，再启动共识。每个节点可独立选择新数据目录，不迁移旧账本；本机回环能力不代表公网多机创世已完成。不能将登记或节点归属签名当作原创世账户的治理/资金授权。
- 经济政策遵循 doc/superfast-token-policy-20261016.md；不得靠增大发币速度或降低权益阈值满足延迟指标。
- 仅使用 tmp/superfast-stage-* 的新链 ID、临时身份、回环端口和独立账本；不恢复旧电脑/手机节点、FRP，不向公网部署，不使用桌面自动化。
- 修改配置时保留 extensions 的 RawMessage 精确内容；正式字段未知/重复必须拒绝。不要将元数据当身份授权。
- 质量入口 tools/quality.ps1，性能验收与并行编译/重测试分开。
- docs/refactor-audit.md 和 docs/verification.md 区分已修复、部分处理、未实现与实际测试；迁入或拆文件不等于从零重写。
- 不提交 tmp、data、.work、私钥、seed、凭据、生成的身份配置与运行日志。
