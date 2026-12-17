# MANAGER-NODE-017 交接

状态：ready_for_review；只读源码质量审阅完成，有一个P3 JNI失败路径顺序问题，未作执行性验证。

- 固定007 closure：`e62868129e81364f9cb08baadc48e36049a0f472040f0f50b931c4ca710e35c1`。
- 锁定新9源＋49历史依赖快照；12 binary＋31 Java class＋55 raw 共98既有产物／记录。开场及收尾58源、98产物与node62合计218条哈希均匹配。公开fixture和closure另核一致。
- Q1：observation_jni.c 行8–10，先检查GetObjectClass失败／异常再分配下一对象。精确hash、修复建议见review。没有实测Android故障、资金影响或新权限缺陷。
- 177严格校验在C；Java对232外框严格核对，内部177仅为opaque副本。观察复用load时同步已有guard，不是绝对零写。BUSY两类、取消后ACK／late fact及destroy前workers join边界已明确记录。
- 作者23组／279主进程检查和8 SIGKILL仅作源码与原记录对应，不标成独立执行通过。产品writer入口／重启fencing、Android/JNI/AppUID/真实Keystore／认证／掉电／具名专业审查仍未完成。

详见 [review.md](review.md)、[review-result.json](review-result.json)、[source-manifest.json](source-manifest.json)。017没有新程序、测试、编译、动态绑定、设备／服务／网络；原015平台中断仅引用，不重试、不研究或关闭F001。4个013在改复用文件只看007历史快照，不覆盖013或全局文件。

本批没有共享文件变更请求，Q1交由源码所有者在后续授权批次处理。016源码及证据保留，根CI选择器接入已由管理者交钱包收尾。完整冻结、节点／钱包信任、资金和里程碑状态不提升；无版本／提交／标签。
