# 声明报价集合与唯一质押算术候选

版本0.1.0，draft，F6 / M0.04，2026-10-12。新隔离 `tests/protocol/quote-set-candidate` 模块连接完整报价 CryptographicMatch 与显式假设表，再复用旧质押加权中位数算术；不生成AcceptedReport/ValidPrice或已认证快照。

## 显式假设与声明关联

调用者必须显式声明 CallerSuppliedUnauthenticatedTables，提供独立Scope、全部给定Position、ValidatorDeclaration、SourceDeclaration及真实CryptographicMatch；Scope不从首条报告推定。Scope精确匹配网络三元组、规则摘要、市场ID/epoch、轮次、快照高度/摘要、价格单位/精度及observationScopeID。每个声明报告还须匹配对应validator的专用报价keyID/version、Qualified假设和显式source三元组允许表。

Position的ID/validatorID/Amount只是声称的有效本金，Amount用旧数学BE256载体；没有第二份Eligible标志，market资格仅由ValidatorDeclaration.Qualified假设提供。所有positionID全输入唯一，包括零额和未声明该市场资格者；validatorID声明表唯一并精确覆盖给定position的不同validator，包括零额，不默默补名单或忽略未关联位置。sourceID/epoch/instrument三元组声明唯一。不同validator可引用同一个keyID，此工具不选择真实注册或代理规则，签名键/身份数不额外增加给定本金。

一validator在本批至多一报告，即使不同价格、nonce或来源也不能重复增权；重复整批失败，不取首末覆盖。每个Match必须有有效private state，未签声明或零对象不能替代。价格LE32显式转换为旧median的BE32，不直接copy、不丢高位。

## 结果只作给定表的分析

给定全部本金之和、Qualified声明下的正本金之和、实际报告对应正本金之和分别精确返回，累计可超过256位；缺席但声明Qualified的本金仍留在第二个总量。未声明该市场资格的本金不因有报告而得到权重。三个总量都依赖未认证输入，不是已证明完整网络/市场分母，不能以实际报告权重替代资格分母。

返回lower/upper中位区间与RequiresTieRule，不选恰好半数取下、上或平均。保留旧数学零价与完整u8精度语法，HasZeroPrice显式报告输入是否有零价；它不选择市场合法价或risk使用规则。source时间、声明采集/有效高度、nonce、observationCommitment仍是完整签入的声明，不作时效、反重放、来源证明或数据可用性判断。

输出为private retained UnverifiedAnalysis，仅getter返回完整值复制的Summary、按validator规范排序的权重与报告ID。全部失败零对象，不保留部分统计。四项条数预算均正且只可收紧16384工具上限，不能截断集合或降低分母，不是协议验证者人数上限。

固定错误顺序与全部结构/API集中列模块README：LIMITS、RESOURCE、ASSUMPTION、全position去重、validator声明覆盖/source去重、无资格权重/无报告、Match/Scope/重复报告/声明key/资格/source及数学。这里只核声明一致性；同一真实本金换ID重复、伪造/删减整表、错误Amount/Qualified、假历史摘要与key所有权均不能由本工具证明或发现。

## 接续门槛

独立Python基于文本契约构造新合成完整签名与整数事实，Go从公开PoP及raw验签构造不可伪造Match后调用分析器；不能由Go自己签名或改getter制造fixture。真实运行/source/raw/ELF/provider与工程审查见 [本批证据](../progress/evidence/quote-set-2026-10-12.md)。旧177artifact和node依赖保留。

权威历史/注册/资格、真实唯一本金/快照完整性、nonce与轮次关闭、coverage/half/时效/来源恢复、proof DA、确认后价格/risk顺序和全F1–F8必须集中闭合；当前不能把此输出直接交风险引擎。真实链/钱包/资金、Android/iOS/race及具名专业审查未完成，Windows取消继续适用。
