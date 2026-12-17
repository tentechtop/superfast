# 原生账户转账与关闭纯计划 · 2026-10-13

批次 `F3-ACCOUNT-PLAN-20261013`，M0.04，新 F3 draft 前置。起点根 AGENTS/AI_HANDOFF、handoff status/check actual 0、current/NEXT，candidate0.27/214 产物；410 源/`5893e03e027d2878de13dc02eefad84fa03edba7214b7cf5837078a3296d6cfd`，HEAD `b700eac9ef5d79be8cd49340fe6ef2711cebe108`。未知 dirty 保留，Windows 交付和安装继续取消。

## 实际代码与边界

[accountplan](../../../superfas-node/internal/protocol/accountplan/plan.go) 在调用者给定的普通账户、网络/高度/规则和 M/费用/工作量上独立解码完整 unsigned raw、校验 scope/nonce/代际/期限/资源与费用上限，再计算完整前后状态。余额和费用使用宽整数，不回绕；转账正余额必须保留 M，归零要求专门关闭路径；关闭将扣费后可释放普通余额转给完整指定地址，推进并保留 nonce/代际/墓碑，接收墓碑重新收款不复位序列。

任何拒绝返回零候选、不改变输入。opaque CandidatePlan 只返回独立候选快照，完整 before/after/参数/raw/费用及分类可核对；`Applied=false`、`SignatureVerified=false`、`Trust=unverified_given_state`。pair 总数可超过256位，中间运算及守恒比较不丢高位。没有 Apply/Commit/Sign、RPC、数据库、网络或生产入口引用，不提供可信模拟/最终成功。

仅沿用现有测试载体 LE256/u64，不选定正式账本位宽、Core/EVM 序列、经济参数/费用受益人。普通 self/zero transfer、合约/系统/EVM、失败收费、退款/关联权益和零关闭信用新建目标仍在本候选覆盖范围外，未据此缩减产品或新增正式禁令。完整账户/全链/资金验收仍未完成。

## 独立资料与实际 Linux

[独立生成](account-plan-2026-10-13/generation-command.json) 只有一次 actual exit 0；stdlib Python 作者不读取新 Go 实现/测试，依据书面合同和手写公开状态/直接 raw offsets：75 个计划事实（16 正/59 拒）及 16 个分类事实（6 正/10 拒），8 个同时无效的拒绝顺序案例、9 个手工数值断言。generation 原始 stdout/stderr、完整语料/参考源码快照和实际解释器/加载文件绑定均保留。

[固定重放](account-plan-2026-10-13/final-python.json) 核对同一已保存语料，没有再次生成；全部91事实及输入不变检查通过。[实际验证](account-plan-2026-10-13/final-native.json) **13 个命令 actual exit 0**：限定格式/gofmt、Python固定重放、Go版本/目标环境、gofmt/vet、实际依赖、ELF编译/构建信息、WSL uname、Linux新包运行。**4 个顶层/111 PASS，无 FAIL/SKIP**：75计划、16分类、16复制隔离子项和4顶层；32 个并发消费者各8次，输入各自独立并读取共享 immutable 候选，不是 race/性能证明。

模型直接依赖仅 stdlib；解释器启动时另加载现有 setuptools 的 `_distutils_hack` hook，67 份实际 Python 加载文件均已记录哈希，没有将它们称为全部 stdlib。129 个 Go package / 849 个加载文件和现有工具 executable 另行绑定；WSL 产生的 NAT 模式提示保留在 stderr，不改变实际 Linux 运行结果。

Go1.24.6，GOOS=linux/amd64、CGO=0、local toolchain、readonly/offline，生产 node/go.mod 仍无新依赖。ELF 5,112,562 bytes，SHA256 `e5f36a3cd28afa9ff8316accda968fc5455a9c1bd5b1c3c2b3021e8a6b067498`；实际 Ubuntu-22.04 WSL 执行。Windows 仅作为现有交叉编译宿主，没有构建 Windows 产品。11 个当前源码/旧依赖绑定稳定；旧 decoder/crypto/model suite 没有重跑。

## 审查、参考与未完成

静态审查在运行前关闭 JSON 根 metadata 四/七字段接线、测试默认路径多一层及 README 导航路径问题，没有放宽业务规则；[source-review](account-plan-2026-10-13/source-review.json) 11 个精确绑定及两份书面合同绑定、未解决问题为空，专业批准 false。独立实际证据工程审查另见 engineering-review，不代替专业、安全或真实账本批准。

[起点记录](account-plan-2026-10-13/start.json) 保留 sol/solana_golang 的两份参考源码及 Apache2 LICENSE 原字节哈希。只参考 clone→校验→发布的工程结构，源码重新实现；没有复制租金、布局、共识、隐私或旧网络资产。sol self-transfer 同键覆盖风险没有进入本候选。初 helper 错把相对模块路径当 sol 根，actual1；它只保存 active/current/旧manifest 后在 start 报告写入前失败，修正 solana_golang 前缀读取并接续，没有覆盖快照或重做已完成动作。

Android/iOS 新计划器运行、真实存储/原子提交与恢复、可信历史/账户证明、逐笔资金签名、完整协议和具名专业审查均 not_run/未完成。本批没有操作模拟器、手机或上批诊断包。通用 Go CI 会包含新包，但远程 CI 没有执行，新的 Python CI 步骤未添加。

六份新候选另行登记，旧214 metadata/version/LF不变；候选规范版本不是软件发行。M0.04仍in_progress、完整freeze:ready继续拒绝，不打未完成里程碑的完成tag。实际收尾/source/raw/审查/旧214/handoff记录见 final-closing.json；下一步集中补齐可信状态/账户原子提交与签名/序列/费用规则，复用本候选，不重复此版本已通过的测试。
