# 首次开发登记接续

仅接续已明确请求并耐久保存完整绑定的同一次登记。旧49份runtime先归档。固定根lease/身份guard/core mutex与原signedjournal完整签名重放、checkpoint intent/anchor/fault/HALT保持；不直接删除Boot1检查，不改协议/账务/密码或可信级别。

意图文件 `infra-enrollment-intent-v1`，422字节：ASCII8 SFENRL01、u16v1、原211根身份、root dev/ino各u64、namespace/bootstrapID/journalID各32、预期完整imageBytes u64/imageHash32、原先是否存在u8、原log dev/ino各u64（新日志为0）、SHA256前390。bootstrapID调用原canonical helper；journalID仅按原SFASJID1域计算并与原signed verifier实际ID重核，不重写账务/签名。

完整映像文件 `infra-enrollment-image-v1`，496字节：ASCII8 SFENIM01、u16v1、完整422字节意图、journal目录dev/ino及原log dev/ino各u64（32字节）、SHA256前464。必须原根、同一配置和实际完整映像严格匹配，完整签名重放后才写；首个同步ReplayPoint是逻辑完成边界，同run仍须clean。正常已有point沿用原完整重放/prefix，不自动补登记资料给旧根。

顺序：Boot1+显式enroll+无point→探测原始映像（已有完整文件只读取hash/header；不存在目录的新日志预期原138字节header）→意图O_EXCL/Write/Sync/根Sync→journal目录→原signedjournal Open/完整重放→实际完整image严格比较→映像O_EXCL/Sync→首个point CAS。只能初次调用创建journal；重开有意图但缺完整映像凭据、缺日志/部分/不符均严格拒绝，不自动重建。完整但未ACK的意图+完整映像可重新Sync后接续；意图前、仅意图/目录/header、无法区分的早期窗口仍拒绝。

每个Session只发一个opaque owned登记句柄；重复/并发请求和外部checkpoint提交拒绝，不信caller布尔成为原状态。重开同绑定可不再传enroll标志，有point后重复enroll仍拒绝。配置误差先返回配置错误，不HALT；已匹配责任后的真实缺失/重写等按既有HALT。已观测登记IO/Close错误走原单次故障锁存（新本地fault v3 kind8），marker/HALT/未决point优先，不能用resume绕过。

不保证全初始化/全部切点可恢复；不安全根、marker无法保存/前窗被杀、恶意删除/全组回滚克隆、外部freshness及原语内部未暴露IO仍保留。完整冻结/专业/阶段前置不提升，P2P/资金与Windows交付不提前。
