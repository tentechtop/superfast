# 硬链接探针：独立源码补审

状态 `passed`，仅限两新探针来源与四个未改核心／合同引用，专业批准为 `false`。

检查了即时 errno、实际 UID/模式/regular/nlink/dev/inode 前置条件，以及三种输出：真实 guard 通过、真实 guard 失败、无法构造而 blocked/not_run。未构造的路径不会调用 load/CAS 伪报通过；没有发现源码阻断。

原 126 case 中 120 成功、6 失败保留，原 errno／精确原因未知。新 PID／新目录的探针结果不能倒填原原因。core、旧 consumer、16 数学事实和旧 archive 不重编或重跑。后续实际构建／设备仍由根协调者执行。

本补审未执行 C、设备或任何旧套件；不批准 APP 私有目录、秘密保管、资金或生产接线。精确六来源 raw/LF 绑定见 `probe-source-review.json`。
