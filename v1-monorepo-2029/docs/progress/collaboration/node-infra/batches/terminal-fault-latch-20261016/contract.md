# 本地终止故障锁存契约

仅补强已观测的boot/clean/HALT持久写错误。先停用共享handle，再在原固定根guard仍可证明安全时，尽可能保存责任，最后才释放DB/lease。普通配置、锁竞争、未开始持久操作的无副作用拒绝不写锁存。未决意图/启用锚/HALT原规则不放宽；原HALT存在仍优先报告。

固定文件 `infra-terminal-fault-v1`；不可覆盖/删除/reset。Linux O_EXCL/NOFOLLOW、0600、当前UID、单链接普通文件，原根lease/身份guard保护。完整481字节：ASCII8 `SFFAIL01`、u16LE1、原211字节初始根身份、211字节失败尝试的boot记录、root dev/ino各u64LE、u8类型(1boot/2clean/3halt)、SHA256(前449字节)。没有错误字符串、凭据或钱包秘密。valid codec用于核对，不用解析成功与否决定启动权限；文件任意存在（包括空/部分/错格式/错绑定/链接）均拒绝。

写锁存先guard→O_EXCL打开→尝试完整Write→尽可能fileSync与目录Sync→Close→guard与完整原字节/inode核对。每一阶段错误均与原错误合并，任何错误不能返回成功ACK。Write/Sync失败仍尽可能同步并关闭，使部分/完整文件按实际保留；未生成文件不假称已持久保存。私有IO seam只用于注入底层返回，不为调用方开放替换存储或清理API。真实进程observer仅用于切点，不作生产标志。

启动在原HALT检查之后、任何新boot/checkpoint/clean逻辑写之前检查锁存；无法判断路径存在性也拒绝。普通R03崩溃没有已观测错误且无锁存，仍按原完整映像规则恢复；已返回错误但完整clean落盘不再自动当成功。

故障介质无法保存marker、观测错误后尚未来得及锁存即SIGKILL、guard无法证明原根安全、恶意删除/全组回滚/克隆及外部freshness仍未解决。不能向可能被替换的根写锁存。早期身份初始化/完成文件、意图/启用锚自身错误及底层Close错误是否接入分别按实际源码记录，不用本批泛称所有IO已处理。无独立/具名专业批准，不进入P2P或生产资金。
