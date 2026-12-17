# 钱包封装候选到 Linux Go 的实际工程复核

状态：passed_for_candidate_interop；专业批准：false。原源码审查保留。

root实际13命令中9次退出0、4次按预期输入拒绝退出1。当前15源码绑定、36 raw流、ELF 5285412B/SHA 844a2d12973da9e97da34f61005617b2a410de112afe95014e707fc249fa978b、全部非标准加载包/源码及buildInfo已独立关联，没有重跑套件/Go或设备操作。新checker与Linux workflow另绑定2个源码。

实际TS→Linux stdin为60个packet：22个真正由客户端重新编码，38个保持客户端拒绝的公开原资料。5个完整公开密码学结果匹配、55个拒绝；22个语法通过中17个仍恢复/主体匹配失败。所有GoCode及成功的public key/address/digest/candidateID逐字段匹配；把expectedGoCode全改OK也不能改变真实输出。四个非法carrier真实固定拒绝且stdout为空。详见 [engineering-review.json](engineering-review.json)。

新独立checker只读旧facts作为oracle，Linux CI已接 producer→真实Go stdin→checker，远程尚未运行。首checker将not_attempted误当not_run，原snapshot/actual1观察保留；字节证明修订只改该词。修订后的actual0/60/22/5/55为root工具报告，未伪造缺失durable raw，也未重跑原Go/Node/producer。

Node122只保留root工具观察、缺durable TAP的限制继续适用。未执行Android/Hermes/iOS或设备签名；生产suite/密钥派生、逐笔确认、可信账户/模拟、耐久提交/资金RPC/回执、完整冻结和完整链均未由本批完成。Go Match只提供公开候选密码学事实，不授予资金或已应用状态。
