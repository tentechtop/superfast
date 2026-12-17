# 钱包完整签名封装候选独立源码审查

状态：passed（静态工程范围）；专业批准：false。

完整398/366 wire、严格host/预算/拒绝顺序、BE标量与low-s、固定旧raw错误及独立复制已核对。新客户端只处理候选语法，无签名、恢复、确认、广播或资金能力。隔离Go恢复器仍位于旧测试候选工程。

共 15 精确raw/LF源码绑定，digest bde6cb6a1f31af237640bed9469e5b65804bd35e44ebd896eb64d83077a7eeb2，详见 [source-review.json](source-review.json)。root正式5项独立命令实际0，10 raw流逐hash核对；实际packet60项中22由客户端重新编码，38保留为语法拒绝的公开原件，Go期望5 OK/1 RECOVERY/16 SIGNER_MISMATCH没有混作客户端验签。

Node122仅有root工具观察及相同源/编译物绑定，未留durable TAP；原先合并调用没有独立compiler exit，后续正式types/build已各自保留raw/exit。没有重跑旧suite，也不编造缺失raw。Linux Go互操作的实际进程/provider/ELF与结果另待关联。

本批未完成生产suite/密钥派生、钱包创建导入/设备签名、可信账户模拟、耐久提交/资金RPC/回执、所有原生平台、完整冻结或整链验收；不打里程碑完成结论。
