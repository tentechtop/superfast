# 报价声明测试与独立参考交叉审查

2026-10-12，审查者 `/root/quote_wire_owner`。本审查只读另一作者的 Go 测试、Python 独立参考及固定 JSON 资料，不审查自己编写的 `quotewire/wire.go`，不执行 Go、Python、编译、测试或重放。`testsRunByReviewer=false`。机器记录及三份受审文件的当前 LF 摘要见同目录 `cross-review.json`。

结论：这三份材料的控制流、字段范围、固定布局和完整语料消费相符，静态审查没有未关闭问题。本结论不是运行测试通过、价格报告认证、完整 F6 冻结或专业安全批准。

## 固定资料是否完整消费

语料共 73 份固定事实：8 份完整 bytes/ID 向量、53 份 decode 案例、12 份 encode 案例。测试首先核对精确 format/version/scope/layout 与 8/53/12 数量，并分别在三个 family 内检查非空且唯一 ID；family 间重用测试名称不造成案例跳过。

- 8 份向量均由 `TestFixedIndependentReportFacts` 逐项调用 Encode、Decode 和 ReportID，分别与独立完整 raw bytes、全部宿主字段和 SHA256 固定值比较，不将自身往返当作格式期望。
- `TestFixedIndependentRejectFacts` 遍历全部 53 decode 案例。51 个错误分支检查稳定错误 code 和结构零值；2 个 `error=null` 分支明确作为接受事实，按相同 raw wire 找到固定合法向量并核对全部解码字段。
- 同一测试遍历全部 12 encode 案例。10 个错误分支同时检查编码 nil bytes、ReportID 零值及错误 code；2 个 `error=null` 分支按完整 fields 找到固定合法向量，核对独立 bytes 和 ID。

Go JSON 的 null error 在 string 字段落为 `""`，该值有明确合法分支，不错误地送入拒绝断言。当前合法案例均能对应唯一完整向量。受审 JSON 每个向量/encode 案例均有 27 个固定测试字段，hex 数组均为 32 字节，字段适配器读取每项且拒绝遗漏/额外字段；合法固定 SHA256 均是完整 64 个 hex 字符。

## 边界与独立性

独立 Python 从已协调的书面字段顺序和标准库 `int.to_bytes(..., little)`、`hashlib.sha256` 构造事实，不导入或执行 Go；正常重放重建完整预期 JSON 并比较语料，不把 Go 输出当作期望。脚本仅导入标准库，使用独占文件创建保存生成/运行证据，不覆盖过去结果。此审查核对源控制流；实际 Python 执行结果由作者/集成者证据负责。

固定合法资料区分 None、Some(0)、Some(max u64)，覆盖 distinct 字段、全部 u64 最大值、最高 chainID/price 位、zero price、255 decimals 和倒序声明有效高度。后面这些是未认证语法 bit 模式，没有被语料转成已接受价格、资格、时效或账本状态。最高位资料采用完整 32 字节 little-endian，避免只检查低 64 位的错误实现。

固定 decode 反例覆盖短 header/字段/尾部、534–540 非候选长度、域/版本/用途、未知 Option、长度与 tag 不匹配、预算与组合错误优先序。固定 encode 反例覆盖配置、完整输出预算、未知版本、None 隐藏非零值及组合优先序。

Go 另有 26 个声明叶字段绑定子测试：三个网络字段、所有 payload 字段以及 SourcePublishTime presence/value 都分别修改并检查 bytes、ID 和解码。Version 没有计入这 26 项，因为它通过独立反例验证只接受当前版本；purpose 是固定域常量，非法输入也由独立反例覆盖。所有严格前缀由两份受控对象生成并逐个拒绝：533 + 541 = 1074 个 prefix；Some 截到 533 为 TRUNCATED，534–540 为 LENGTH。额外测试核对 None/Some(0) ID 区别、原语位宽语法、预算相互独立和结果不共享输入存储。

这里的 73/26/1074 是静态材料与循环范围核对，不是审查者实际运行后产生的 PASS 数量。没有新增自定义 oracle 来重复执行来源判断，也没有放宽原有反例或删掉案例。

## 保留的范围

完整签名套件/envelope、资格与历史密钥、反重放 nonce、认证快照/唯一本金、coverage/tie/freshness、source 证明与数据可用性、真实通信/链确认/风险应用以及钱包资金授权均未覆盖。运行 Go/Python、源码与 ELF/提供方关联、Android/iOS/race、远程 CI 和具名专业审查仍由各自实际证据明确记录；本次只读交叉审查不能替代它们。Windows 工作保持取消，未完成 M0 不创建完成标签。
