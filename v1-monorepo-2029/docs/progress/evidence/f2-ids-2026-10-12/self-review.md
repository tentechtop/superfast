# F2-IDS 作者核对（不是独立批准）

日期 2026-10-12；执行者 root。独立工程审查、具名专业协议/密码学审查均 `not_run`。没有授权派遣新子代理，本批只保存作者核对与实际事实，不能代替 required review、接受候选或关闭冻结。

- ID 入口强类型、FormatVersion 必须 1；复用固定 contextwire/Borsh，无额外 hash/encode 算法分支或 JSON 协议回退。Prepare/Commit/Exit 输出由 crypto/sha256.Sum256 直接复制 32 字节，error 先返回，失败 ID 为零而不形成假成功。
- LinkedCommit 复制 Context/view/block 和计算的 prepareID，错误返回整个对象零值。MatchCommit 先检查两端语法/version，再完整比较 Context/view/block/prepareID。height/view/chainID 没有 Number、浮点、窄化或本地时间来源。
- CommitID 自身无法知道真实 PREPARE，所以 API/规范/测试明确“语法摘要不证明关联”；MatchCommit(nil error) 也不证明 QC/签名/权益/finality。安全调用路径与实际通信仍未实现，未将函数名写为 VerifyQC 或最终确认。
- 全零对象/任意输入 opaque digests 是语法，不成为合法网络或投票。候选 SHA256 仅用于这三种命题身份；EVM hash/BLS suite/DST/其他承诺仍未选择，旧 C_H 和 52 固定产物不暗改。
- 10 固定 ID/4 完整关联 byte/hash 由 Python 标准库与旧字节参考提前产生，Go 直接用期望；手写零 header、240 bit 样本、最高 chain bit、最大 u64、关联错误及512并发只读轮另验。实际 Go Linux ELF、Python、变体原输出/源码/ELF 绑定保留；不把样本不同当 hash 碰撞安全证明。
- 两个真实错误变体都经 Linux 编译/WSL 执行，删 context/view 比较与丢最高 chain 字节均得到预期 FAIL/exit1；这是作者对测试敏感性的检查，非独立探针或专业安全审查。没有用被变体修改的输出重新生成固定期望。
- 新 Python 入口/Ubuntu CI 步骤已配置，现有 go test ./... 纳入新包；远程 CI 与 race 未运行。没有依赖变更、真实密钥/外部 AI API、Windows 目标/安装/打包或旧网启动。

源码/raw/report/旧固定产物一致性由 [最终核对](final-closing.json) 实际记录，行为结果见 [本批证据](../f2-ids-2026-10-12.md)。完整 F1–F8、实际收发/平台/逐笔授权与独立专业门槛仍不通过。
