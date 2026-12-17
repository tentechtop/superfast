# 钱包恢复地址实际决定 · 2026-10-13

批次 `F8-WALLET-KEY-PROFILE-DECISION-20261013`，M0.04。用户直接回答已发送的 `D-WALLET-KEY-PROFILE` 问题，选择 **A**。这解除恢复地址方向等待；产品创建/导入、原生秘密保管、设备认证和转账回执仍未完成。

原话：“A：兼容 Ethereum 常见恢复路径（推荐）。使用同一助记词、附加口令和索引恢复常见路径的地址；本链交易仍需单独签名确认。”[user-decision.json](wallet-key-profile-decision-2026-10-13/user-decision.json)记录直接用户回复、问题标识和观察时间，时间不是用户点击时间。此前问题工具接受、推荐项和等待时间没有被当作同意。

[ADR 0006](../../architecture-decisions/0006-wallet-key-profile-and-native-custody.md)、[比较材料与当前决定](../../protocol-freeze/wallet-key-profile-choices.md)、inventory、[保管候选](../../protocol-freeze/wallet-native-custody-candidate.md)、C 模块 README 与根 AGENTS 已同步。采用英文 BIP39、BIP32/secp256k1、`m/44'/60'/0'/0/index`，精确索引小于2^31；65字节公钥的 XY 用 legacy Keccak 取最后20字节地址。B 未选，不再等待其专用 coin type。原待答版本保存为本批六份 before 快照，原问题发送和历史原生结果保留当时版本。

共同账户序列 A 和恢复地址方案 A 是两个独立决定。本次未给予裸 Ethereum raw、本地计算、管理登录或模型回复资金授权，也未确认生产签名套件、profileDigest 注册、原生秘密宿主、专业批准或完整协议冻结。

实际命令和 raw 见 [start.json](wallet-key-profile-decision-2026-10-13/start.json)、[material-format.json](wallet-key-profile-decision-2026-10-13/material-format.json)和 `closing.json`：接续 handoff status/check 各0，五份受影响材料格式 write/check 各0。根 AGENTS 仅插入实际决定段，未顺带格式化全文件。本批没有算法、设备、APK、API/用户数据或资金操作，也未重跑同版本已过的编码、恢复、签名、容器或账本检查。

独立 [source-review.json](wallet-key-profile-decision-2026-10-13/source-review.json)核对六份当前来源、实际原话、状态一致性和旧算法/公开资料保持；专业批准为 false。登记仅更新五份已有 draft artifact 的版本及 LF 哈希，另292份对象/摘要保持；candidate0.39.0仍297份。M0/M0.04继续 in_progress，软件0.0.1，未达到完整里程碑验收，不创建完成标签或推送。

下一步实现固定 A 路径下的原生创建/导入与系统包装、设备认证和逐笔完整签入，并继续可信账户/模拟、耐久提交和最终回执的必要前置。已有公开 provider、恢复算法、codec/计算及内存账本可复用；实际秘密、链状态和本笔用户确认须分别验收。
