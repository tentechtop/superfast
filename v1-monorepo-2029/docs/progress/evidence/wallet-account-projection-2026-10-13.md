# 钱包账户精确计算候选

2026-10-13，F8-WALLET-ACCOUNT-PROJECTION-20261013，M0.04。新增共享 TypeScript 计算器，在给定、未认证的账户状态上计算转账和关闭，供独立钱包与管理端的钱包模块共用。没有为产品首页填入固定余额或成功状态，没有接生产RPC、签名或资金。

## 要求与代码

[accountProjection.ts](../../../packages/wallet-ui/src/accountProjection.ts)复用严格unsigned codec，校验完整scope、账户元数据、永久nonce/代际、有效高度、资源及费用预算，独立计算借记、最低余额M、接收激活/溢出、关闭墓碑和宽整数守恒。返回完整冻结的plain值副本；输入异常固定code，未知解码器异常不拼接外来文本。[accountAmounts.ts](../../../packages/wallet-ui/src/accountAmounts.ts)用有界字节与规范十进制辅助，保留进借位，费用乘法中间值可超过256位，禁止大额浮点/模回绕。内部辅助不从共享index导出。

规范为[wallet-account-projection-candidate](../../protocol-freeze/wallet-account-projection-candidate.md)，已有节点Plan/独立Python固定资料保持原字节：75计划包含16成功59拒绝，另16账户分类。结果固定meaning=candidate_plan、trust=unverified_given_state、applied=false、signatureVerified=false。没有Apply/Commit/confirm/Sign、真实余额证明或资金授权。普通self/zero、EVM、关联权益和正式失败结算不在本计算器范围，已确认产品总范围未缩减。

## 实际验证

[初版](wallet-account-projection-2026-10-13/final-validation.json)六条命令exit0、173/173；[修订版](wallet-account-projection-2026-10-13/revised-validation.json)六条命令exit0、202/202，0失败/取消/跳过/todo。实际RN Babel、共享/产品/独立native runner类型及格式检查通过；新TS消费者对固定资料逐字段核对，并检查严格宿主、副本冻结、独立宽整数oracle和拒绝顺序。旧Go、codec、密码学及生命周期套件没有重跑。15个当前source/config绑定与旧235artifact保持。

[原生构建](wallet-account-projection-2026-10-13/native-build.json)六条命令exit0，独立APK17403549字节/SHA256580fa40e28dab5e3031dd81ee3700c59e082c6e9c98fc10dd4f76c7388e6ca13，实际HBC98/1179896字节/SHA25656a5e9aa8ded020edc1276ea16f35759e38a1283a43c96ad41ae961b29882d2c。五份实际packager sourcesContent匹配当前源码，compiler/composed map精确；x86_64原生libs、v2公开debug签名、无INTERNET权限，产品配置不变。现有Android工具链离线构建，未安装Windows工具链或恢复Windows交付。

[实际模拟器](wallet-account-projection-2026-10-13/native-run.json)使用已授权emulator-5554/superfast-m0-preview、Android16/API36/x86_64。AppId com.superfastwallet.projectiondiagnostic首次不存在，pm path退出1为预期观察；其余14条ADB命令exit0，整次passed/0。安装后pull的base.apk匹配构建字节；PID6190实际Hermes Release日志100/100、10529断言、75计划/16分类、16成功投影/59拒绝、0错误。为Android单条日志长度限制明确省略成功case名字，所有100项仍实际执行，失败名字保留。原始日志/结果及[截屏](wallet-account-projection-2026-10-13/diagnostic-screen.png)留存，协调者实际查看画面确认100通过和未认证状态说明；实体手机仅设备清单，未操作。未覆盖ARM/iOS。

[独立源码审查](wallet-account-projection-2026-10-13/source-review.json)与[独立证据审查](wallet-account-projection-2026-10-13/engineering-review.json)分别检查算术/拒绝/alias和实际source/raw/APK/HBC/maps/安装字节/PID关联。AI工程审查不等于具名专业批准。

## 纠正与失败保留

最初审查者及协调者错误推断非multiline的JS结束锚会接受末尾换行，随后改为显式字符检查并增加边界用例。实际原始编译模块对新增29项全部通过，退出0，证明该漏洞判断不成立；探针原预期exit1导致helper断言0!==1，没有生成预期失败报告。[纠正观察](wallet-account-projection-2026-10-13/canonical-input-observation.json)保存原模块摘要、29/29原始流、helper错误和Node原语观察。官方[ECMAScript CompileAssertion](https://tc39.es/ecma262/multipage/text-processing.html#sec-compileassertion)也要求无multiline时匹配完整输入末尾。已在用户说明和独立审查中撤回漏洞说法；保留的改写属于显式格式校验与覆盖增强，不声称修复真实缺陷。

[初版源码观察](wallet-account-projection-2026-10-13/first-source-observations.json)保留原Babel sourcesContent及匹配摘要的实际源码；原测试与runner字节已无法恢复，明确标记unavailable，不能把当前修订源当初版字节。该历史文件中的“discovered correction”表述受以上纠正约束。另两次ignored helper生成/启动SyntaxError见[记录](wallet-account-projection-2026-10-13/host-helper-failures.json)，没有导致产品构建/运行失败，未抹除历史。

## 接续与未完成

6新F8draft登记candidate0.32/241；旧235元数据及LF摘要不变，全部41pending/readyfalse。M0.04仍in_progress，软件版本不变，无里程碑完成commit/tag；节点对话的accountledger专属源码/交付保留。可信账户/模拟上下文、完整A封装规则、持久提交恢复、设备内安全存储逐笔签名及真实链/三端资金依赖仍未闭合。下一批集中将完整raw、计算值与现有核对失效边界关联并完成可信上下文设计；同版本已通过套件直接引用，仅新变化/失败路径补验。收尾实际格式/source/freeze拒绝/handoffsync/check见[final-closing](wallet-account-projection-2026-10-13/final-closing.json)。
