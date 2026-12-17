# 钱包恢复候选独立源码审查

范围内通过（passed），专业批准 false；15 个源码/只读依赖绑定在审查结束时一致。仅文件读取与静态审查，没有执行 Go、Python、派生、测试、构建或设备操作。

新 API 只返回 profile/version/path、65byte 公钥和20byte 地址值。原始与 NFKD 后预算、Unicode15.0.0、严格助记词格式和 BIP39 校验、PBKDF2 参数、BIP32 主子键有效性与五层 exact 路径均与书面候选一致；child IL=0 合法，无效 index/child 不隐式跳过。独立 Python 使用标准哈希及自行写的曲线数学，Go 消费固定公开预期，未用自身输出生成预期。101 个固定资料中 66 个公开身份、35 个拒绝，24 个官方公开锚点及 13 个关系已做文件数据关联；这些不是审查者重新派生的结果。

Go 测试源码涵盖低概率 master/child 拒绝、各阶段调用次数、IL=0、leading-zero 宽度、exact path、whole-zero 失败与副本边界。实际功能结果另见生产者证据和后续工程复核，此记录不推定通过。

来源成功记录实际为5条：两条 commit API、词表、vectors 和 LICENSE。词表原13116byte/2048词以及 NOTICE 末尾原1084byte许可证已重算哈希。API 完整 body 和原152400byte全语言 vectors 流未保留，只能关联根协调者下载观察及保存的24行英语子集，未假装重新验证原 full body。首次直接下载失败保持原记录。

Go 临时内存仅尽力清零，GC/库内部副本没有彻底擦除证明；上游公钥生成使用 ScalarBaseMultNonConst，本公开资料候选不宣称恒时或设备秘密宿主。Coin60属于 Ethereum 测试兼容；生产 profile、Android/iOS秘密流程、自托管签名、真实资金与完整协议/专业批准均未完成。

无未解决的本范围源码阻断。完整逐文件 SHA256/LF、来源限制及参考链接在 [JSON](source-review.json)。
