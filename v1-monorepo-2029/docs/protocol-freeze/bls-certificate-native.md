# BLS 验证与完整证书字节实现候选

版本 0.1.0，draft，M0.04 / F2，2026-10-12。遵循 [套件](bls-suite-v1.md)、[证书布局](complete-certificates.md)、[点解析](bls-native-validation.md) 和根 AGENTS §7.1。本批实际实现密码学和完整 QC1/QC2/TC 字节组件，并在隔离测试模块组合验证；生产节点仍无链运行入口，完整冻结与专业审批未通过。

## 实现与接受边界

`tests/protocol/bls-point-candidate/verify/` 复用旧严格点解析与锁定的 gnark-crypto v0.19.2。`Verifier.VerifyPoP` 以规范 48 字节公钥为完整消息，采用标准 PoP DST 和实际 pairing 校验；只有成功时创建私有、不可由外部布尔值/零值构造的 `VerifiedKey`，公钥输出为复制值。它证明的是该套件公钥的持有证明，不证明账户所有权、网络注册、生效历史或质押。

`FastAggregateVerify` 接受非空、规范公钥不重复、经过 PoP 的实际 key 集合与同一完整 raw message。签名采用独立的标准 signature DST；不使用 proposition ID/SHA256 代替消息，不拼接本地网络标识。严格载体、曲线、子群、非 identity 均在 pairing 边界保证；聚合公钥 identity 拒绝。没有签名、KeyGen 或秘密存储 API。不同内容的 STATUS 不适用此同消息入口。

局部资源硬预算为 16384 个 signer、65536 字节 message，均可收紧；先限长，再分配/哈希/点运算。预算不足是该组件资源失败，不是验证者人数协议上限，不能缩小有效集合或共识分母。输入切片不得被调用者并发修改；Verifier 和 PoP key 的内部状态只读可共用。该库仅用于隔离候选，不加入节点 go.mod，也未选择为生产跨平台密码学提供方。

`superfas-node/internal/protocol/certwire/` 实现既有 `SFCCER01 / version=1 / suite=1` 完整对象，无 JSON：QC1 总长 `364+B`、QC2 `760+2B`、TC `332+B`。B 来自完整调用方 Snapshot，非法前缀/长度/padding/tag/域、截断及尾随拒绝。QC2 只能 inline 精确 QC1，并复用 contextid 检查完整 Context/view/block/prepareID；没有任意递归嵌套或动态 envelope。对象/bitmap 硬预算 33528/16388 字节，只可收紧。

签名字段在此字节包中只是 96 字节载体，故所有结果命名 `UnverifiedQC1 / UnverifiedQC2 / UnverifiedTC`；不把语法或 Tally 条件作为密码学/历史/最终性批准。该组件明确允许语法合法但密码学无效的载体，由后续验证边界拒绝。

## 组合验证与独立资料

`tests/protocol/certificate-interop/` 通过本地 replace 连接节点字节组件和隔离 BLS 模块，生产节点依赖不变。其测试 helper 顺序为：精确解码 → 完整集合严格 `3Y>2W` → 规范成员 ID 顺序映射选中公钥 → 每个选中 key 的实际 PoP → 对实际解码命题的完整原始字节验签；QC2 两阶段各自执行，不跳过第一阶段。成员输入反转也必须得到同一结果。恰好 `60/90` 拒绝，未选中的成员仍计入分母。

[verify-v0.1.json](../../tests/vectors/cryptography/bls/verify-v0.1.json) 固定五个公开测试 key/PoP 与 32 正负 crypto 案例；[certificate-v0.1.json](../../tests/vectors/cryptography/bls/certificate-v0.1.json) 固定 15 字节/权重/两阶段 crypto 案例。Python 用隔离锁定的 py_ecc 8.0.0 独立构造字节、签名与持有证明，采用公开数学测试标量，不使用 KeyGen、真实私钥或 Go 生成期望；标准 generator 另用既有字面值绑定。参考库原文说明 [PoP 与 FastAggregateVerify 的前置及 DST](https://raw.githubusercontent.com/ethereum/py_ecc/v8.0.0/py_ecc/bls/ciphersuites.py)。py_ecc 不是生产依赖，其 API 不代替本项目去重、身份点、权益与历史条件。

实际 Go Linux ELF/WSL：crypto 6 顶层/58 PASS，certwire 6/21，interop 4/34，无 FAIL/SKIP；Python 固定 32/15 案例通过。原始命令、源码绑定、依赖/许可证和独立工程审查见 [批次证据](../progress/evidence/f2-core-2026-10-12.md)。同版本已通过检查不重复执行；首次生成报告保留，格式/来源检查修订后的最终绑定独立保存。

## 尚未闭合

测试 Snapshot 的成员 ID/keyID/映射/权重/Context 是显式输入假设，不能从这些测试推出真实注册、公钥轮换、生效集合或唯一权益已认证。没有导出 `ValidQC`、钱包签名权限或最终确认 API，没有网络/历史/状态提交/真实持久化连接。本批不能批准完整 48 案例契约；新局部资料与旧契约的全域未执行状态分别记录。

独立 AI 工程审查只针对这些组件；具名专业密码学/协议审查、依赖全面漏洞审计、race、Android/iOS 原生、真实 P2P/分片/完整 DECIDE、FinalProof 与 F1–F8 组合仍未完成。根 check 的 Linux 分支新增全候选和集成模块，Ubuntu CI 仅配置，尚无远程执行结果。Windows 交付取消继续适用，不以这批通过恢复 Windows 打包或工具链安装。
