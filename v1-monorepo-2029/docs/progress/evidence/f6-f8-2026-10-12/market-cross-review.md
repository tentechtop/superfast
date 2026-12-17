# F6 报价算术与 F6/F8 衔接工程交叉审查

版本 0.1.0，2026-10-12。审查者 `/root/f6_market_rules`。结果：**限定工程范围通过，当前未解决 finding 为 0**。机器可核对记录为 [market-cross-review.json](market-cross-review.json)。

审查者没有编写 Go 算法、外部 Go 测试、独立 Python oracle、EVM/F8 规则、新材料 gate 或 root 衔接文档，也没有运行或重复任何 Go/Python 测试。本人编写的市场文档与 inventory 只作为上下文绑定，不作为独立自审；它们由其他 owner 交叉检查。19 项最终来源摘要与本地当前字节逐一相符，其中 11 项为独立静态审查来源、8 项为上下文/配置绑定。

## 静态规则与代码

`quotemedian.Calculate` 检查全部 supplied positionID 唯一（包含零额/不合格条目），按验证者精确合并合格正本金，一验证者至多一报告。不同委托 position 可以合并，标识唯一不证明现实本金不同。输出 supplied eligible 与 reporting 两个总量，不把少量报告天然看作充分覆盖。

价格按 unsigned big-endian 升序，同价合并。lower 为 `2*cumulative >= reportingTotal` 首价，upper 为 `2*cumulative > reportingTotal` 首价；半数分界保留区间，不暗选下价、上价或平均。精确大整数允许累计超 256 位；错误零结果、输出规范顺序和新分配载体不共享状态。预算先检查且只是工具限制，不成为协议人数上限。

F8 原始待签字节、观察与展示、易失确认、设备秘密、已签耐久和未知完成边界同 F6/F3 一致；模拟、管理登录、旧任务和云资料不产生新签名权。EVM raw 额外上下文、永久 nonce/M/失败费用、Core/EVM 唯一资产位置、系统顺序与跨层同步/异步范围继续显式 blocking。新资料 gate 固定三组与规范路径、严格字段/引用、全部 not_run/blocking，并始终 `ready=false / businessImplementationAllowed=false`。

发现一个**预运行**测试资料问题：Go fixture loader 最初解析 Status/Definition 但未比较值，与其严格身份声明不一致。外部测试 owner 在唯一正式 Go 构建/运行前加入 Status 和五项 Definition 的精确比较。最终测试源码 LF SHA 为 `3363127aed91f13c5833082ec08e4ec98c2dfd026a4d9930280e042329f6b6d7`。该项已解决，不描述成运行失败。

## 真实运行关联

[revised-native.json](revised-native.json) 的 10 个命令实际 exit 均为 0，20 份 stdout/stderr 的字节数/原始 SHA 全匹配。实际 Go 1.24.6 Windows 编译宿主明确使用 `GOOS=linux / GOARCH=amd64 / CGO_ENABLED=0 / -mod=readonly`；读取实际二进制确认 ELF64、little-endian、machine 62，并匹配 4,930,601 字节及 SHA `30d8e054fe5187c5eeb0989742e40aa099aaefa4eb64ef41f5b0b39bc967d0c1`。

WSL Ubuntu-22.04 执行记录有 7 个顶层功能测试、32 个实际 PASS 名称（含 25 个子例），没有 FAIL/SKIP。原始 stderr 含 WSL 环境警告，已保留且 hash 匹配；它不是 Go 失败。此次事实只覆盖孤立算术，未验证行情接收器、签名、存储或钱包宿主。

[final-python.json](final-python.json) 的 19 个固定例为 9 正例/10 负例、8 个手工锚点。独立 Python 作者 `/root/f6_evm_rules` 在正式 Go 运行前生成预期值；生成命令 actual exit 0、before/after 源码一致，原 fixture 与原报告完整快照均匹配。最终 replay 未导入/运行 Go，源码与 fixture 原始 SHA 相符。

[final-python-runtime.json](final-python-runtime.json) 在同一 replay 进程执行后记录 CPython 3.12.14、实际 executable SHA 与 provider 文件位置/摘要。现有 executable 及所有有文件的 provider 摘要均匹配；`_json` 没有单独文件绑定，未伪造其摘要。这是来源关联，不是完整供应链或平台安全审查。

## 保留失败与未完成项

原 [final-native.json](final-native.json) 是格式范围准备错误：一个 format 命令 exit 1，因误包含未修改的 AGENTS.md；没有执行 Go。原 raw 保留，最终 helper 只把范围改为本批新材料/配置，未改 AGENTS、未删除或放宽新负例。市场材料 helper 最初遇到不存在的 evidence 目录、两个猜测 EVM 文件路径读取失败，以及本审查 helper 首次 patch header 拼写被拒绝，均为准备/工具失败；随后安全补齐或找到实际路径，不作为业务失败。

27 项业务验收和 26 项集中材料阻断继续存在。完整 wire、模型、可信历史、报告签名/来源证明、覆盖/半数/时效政策、原生行情集成、Android/iOS 资金业务、完整链与钱包、race、远程 CI、真实资金及具名专业审查全部 `not_run`。Windows 交付仍取消。旧 141 项登记与源码精确保留尚由 root 最终 closure assert 核对，本审查不冒充完成该步骤。
