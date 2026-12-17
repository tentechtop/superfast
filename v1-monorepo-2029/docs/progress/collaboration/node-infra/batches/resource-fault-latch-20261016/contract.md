# 资源与意图故障责任接续契约

MANAGER-NODE-006，复用固定锁存/guard/lease/Pebble/durablelog，不改共享引擎。先归档旧45份runtime及两份顶层交接，保留旧批验证版本。

481字节布局不变；原kind1boot/2clean/3halt继续写v1。新kind4intent/5enable/6intentClose/7dbClose用v2（只允许4..7）。启动仍任何present锁存拒绝，不用格式/version解析放行；没有迁移/清除入口。

同一owned core首次已观测持久错误先unknown并仅尝试一次锁存，后续资源清理错误合并原错误，不因第二个失败覆盖/重试marker。startup使用同一责任对象，在DB关闭、意图失败清理以及根lease释放之间保存责任；成功clean记录后DB.Close错误也须锁存，再释放lease。

持久开始由私有tracked工作对象记录：通过所有先验检查与before-enable observer后，准备实际创建原日志时置位；实际Append前置位。已存在锚/log的纯先验拒绝不当本次写入。创建锚过程中任何返回error（含完整映像已Sync但Close报错）仍保留已开始责任，不把完整未ACK映像自动当无故障。before-intent/before-enable无副作用错误、配置/锁/CAS不写marker。

意图Append错误/错误Receipt、checkpoint未知写及开始变更后的guard/observer错误走原stopPersistence；intent.Close/DB.Close失败即使底层已关闭也先停用并在安全guard下锁存。构造器失败中Close错误也同样记录；新私有IO/hooks仅用于准确注入底层返回，公共API不开放。

普通无已观测错误的SIGKILL仍按旧R03/完整anchor/未决intent规则恢复或拒绝。已存marker后两次CLI不得ACK新的boot/checkpoint/clean。marker失败/前窗被杀、原guard无法证明安全、介质不可写、早期身份/完成初始化及全底层syscall/外部freshness仍不泛称解决；不向替换根写文件。
