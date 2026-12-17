# 原生任务日志候选：独立源码审查

状态：`passed`，仅限本批十个定版来源的静态工程范围。专业批准、资金授权与生产接线均为 `false`。

检查了独立锁描述符、稳定 lockfile、UID/权限/类型/链接检查、完整读取与 CRC、版本 CAS、输入副本、pending 清理及写入／文件同步／rename／目录同步／锁释放的返回顺序。正常失败清零完整输出，成功 CAS 才返回本地耐久 ACK，读取不重新发放 ACK。未发现本范围源码阻断。

独立 consumer 使用真实 fork 和 ACK 后 SIGKILL 流程，不把继承锁描述符当作竞争。成功路径静态推算 126 个 case，小于 128 容量；本报告没有执行这些 case，实际计数、BUSY 观察与重开结果待原生证据。

关联了已保存的 Python 一次生成／自核对退出 0：16 个完整文件事实，4 成功、12 拒绝、5 字面断言。当前完整 JSON 与原始快照解析相同，统一格式命令退出 0 且改动列表为空。原 Python 命令绑定较早合同；当前 ext2/3/4 共享 magic 的表述澄清单列，不伪称当时执行的是新文档，也没有重跑算法。

锁的 [open-file-description 与 advisory 范围](https://man7.org/linux/man-pages/man2/flock.2.html)、[目录同步要求](https://man7.org/linux/man-pages/man2/fsync.2.html) 与 [open 标志和磁盘 IO 限制](https://man7.org/linux/man-pages/man2/open.2.html) 已与实现核对。`0xef53` 不能独立证明 ext4。

CRC 不证明真实性或新鲜性；payload 尚未接金融 JSON/revision 桥。掉电、全部崩溃切点、IO 注入、foreign UID 负例、APP 私有目录/noBackup、iOS、生产 RPC/最终性和秘密保管仍未完成。审查者未编译、执行 C/Python/Go/旧套件或操作设备。

精确十来源 raw/LF SHA-256、历史证据关联与限制见同目录 `source-review.json`。
