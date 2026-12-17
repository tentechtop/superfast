# F2 三命题身份候选 0.1.0

日期：2026-10-12，状态 `draft`。本候选补上 [固定上下文/preimage](encoding-layouts-v1.md) 的 ID 计算，以及 COMMIT 对规范 PREPARE 的精确关联。它不是已批准的共识安全改动、完整 F2 或签名协议；不修改旧 [F1 C_H/P1/P2](consensus-state-machine.md#3-上下文内容和证书)。独立工程及具名专业审查仍为 `not_run`，完整冻结前不接入运行链、钱包签名或网络认证。

## 1. 要求和精确计算

CI-01/02/06/11 的要求是明确网络/用途/版本域、唯一命题身份、证明与命题分离、两阶段关联及错误拒绝。本批仅实现以下可独立核对的候选子集。

| 对象                    | 输入                                      | 输出                        |
| ----------------------- | ----------------------------------------- | --------------------------- |
| prepareID（候选 qc1ID） | contextwire 0.1.0 的完整 251 字节 PREPARE | SHA256(input)，恰好 32 字节 |
| commitID                | 完整 283 字节 COMMIT，包含 prepareID      | SHA256(input)，恰好 32 字节 |
| exitID                  | 完整 219 字节 EXIT                        | SHA256(input)，恰好 32 字节 |

单次 SHA256，直接哈希规范二进制字节；不哈希 hex/JSON，不增加隐式前后缀、长度、NUL、换行或双重哈希。输入中的 `SFCPRE01`、u16 version=1、u8 purpose 和全部上下文构成此候选命名空间；不是 BLS hash-to-curve 的 suite/DST。输出为原始摘要字节，不反转、不按整数重编码、不截断。hex 只用于离线资料展示。

算法依据为 [NIST FIPS 180-4](https://csrc.nist.gov/pubs/fips/180-4/upd1/final)，实现使用已有 Go 标准库 [crypto/sha256 的 Sum256，固定 go1.24.6 源码](https://raw.githubusercontent.com/golang/go/go1.24.6/src/crypto/sha256/sha256.go)。选择 SHA256 是开发者提出的命题 ID 候选；它不自动决定 blockHash、networkID、genesisHash、rulesDigest、setDigest、状态/交易/回执承诺，更不改变 EVM 交易 hash 或选择 BLS 签名 prehash。生产代码不允许任意算法切换或未知 version 回退；未来若修订算法/域，须一起修订规范、版本、向量与全部验证路径，完成跨域审查。

Signer 集合、权重、公钥、PoP、签名和其他证明附件不在命题 preimage 内；同一规范 PREPARE 的不同证明因而应使用同一 prepareID。此处不提供任何证明输入/API，也不据此声称验证了任意证书。摘要相等不是无条件数学唯一性：碰撞抗性是安全假设，字段完整绑定和明确编码还须由协议审查。

## 2. COMMIT 关联

[contextid](../../superfas-node/internal/protocol/contextid/id.go) 提供三个强类型 ID 函数、`LinkedCommit(Prepare)` 和 `MatchCommit(Commit, Prepare)`。构造函数复制相同 Context/view/block，计算 prepareID；匹配函数拒绝不同上下文、view、块或 prepareID。该检查不能只比较 prepareID 后忽略 COMMIT 自己携带的字段。比较使用全部固定数组/整数值，涉及 chainID 的所有 256 位与 height/view 的所有 64 位。

失败顺序：先检查 PREPARE 编码/version，再检查 COMMIT 编码/version；然后依次 CONTEXT、VIEW、BLOCK、PREPARE_ID。编码错误保留 contextwire 错误类型与 VERSION 码；关联错误是 contextid.Error。ID 或构造失败返回类型零值和 error；调用者须处理 error，零值不能作为回退成功。没有隐式默认版本或接受另一阶段 hash 的路径。

独立 `CommitID` 仅计算合法语法的 COMMIT 摘要，**不会**主动验证它引用的 PREPARE；调用者未提供该对象，不能凭摘要函数宣称关联有效。`MatchCommit` 返回 nil 也只代表语法和字段/ID 匹配，不代表有效网络、成员、签名、quorum、块执行、Safe1/锁、持久化签名意图或最终确认。全部零上下文/高度/块在此离线子集可编码及关联，不成为合法链或投票。实际 QC2 仍须分别验证 QC1/QC2 证明、同一有效质押集合与严格大于 2/3；本包没有这些能力。

## 3. 验证和剩余项

[新固定资料](../../tests/vectors/encoding/context-ids-v0.1.json) 绑定旧 10 份 preimage fixture，包含 10 个单次 SHA256 期望和 4 个合法关联 COMMIT 的完整字节/ID。它们由 Python 标准库在 Go 实现执行前产生；[Python 事实核对器](../../tests/vectors/encoding/context_ids_reference.py) 复用旧独立 Python 字节参考与 hashlib，不导入或执行 Go。

Go 直接读取固定期望，对每种命题检查 ID；包含手写零 PREPARE hash、全部 251 字节单 bit 扰动、全部上下文字段/view/block 改变、chainID 最高 bit、最大 u64、错 ID/错阶段/两版本/多错优先序、复制与并发只读调用。位扰动样本只证明实际样本不同，不是碰撞抗性证明。测试使用已有 Windows 宿主 Go 仅构建 Linux ELF，在既有 WSL 实际执行；不恢复 Windows 目标或工具链安装。

完整消息和证书布局、P2P 真实收发/成员重组、BLS suite/DST/PoP、注册身份/nonce、旧 F1 C_H 协调迁移和全部 F3–F8、原生 Linux compiler/race、RN/Hermes/Android/iOS、独立工程/专业审查继续未完成。实际范围、命令、字节/源码/ELF 摘要与失败见 [本批证据](../progress/evidence/f2-ids-2026-10-12.md)。
